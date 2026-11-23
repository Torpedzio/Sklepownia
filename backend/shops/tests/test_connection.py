from datetime import timedelta

import pytest
from django.utils import timezone

from shops import connection, history
from shops.models import Shop, ShopCredentials, ShopOperation, ShopOrder
from shops.provisioning.fake import FakeProvisioner
from shops.remote import ShopRejected, ShopUnavailable
from shops.remote.fake import FakeApi
from shops.tasks import connect_shops
from shops.tests.test_products import shop, staff_client_for  # noqa: F401 (fixtures)

pytestmark = pytest.mark.django_db

CONNECTING = {"detail": "Łączymy sklep z aplikacją. Spróbuj ponownie za chwilę.", "code": "connecting"}
NOT_CONNECTING = {"detail": "Aplikacja nie może się teraz połączyć ze sklepem. Spróbuj ponownie później."}


def path(shop, suffix="products/"):
    return f"/api/shops/{shop.pk}/{suffix}"


def attempts(shop):
    return list(shop.operations.filter(kind="reconnect"))


def attempt(shop, ago, status="failed"):
    operation = ShopOperation.objects.create(
        shop=shop, kind="reconnect", status=status, finished_at=timezone.now() - ago,
    )
    ShopOperation.objects.filter(pk=operation.pk).update(created_at=timezone.now() - ago)


@pytest.fixture
def keyless(shop):
    ShopCredentials.objects.filter(shop=shop).update(api_key="")
    return shop


@pytest.fixture
def refused(shop, monkeypatch):
    monkeypatch.setattr(FakeApi, "unreachable", {shop.pk: ShopRejected("Sklep nie przyjął klucza aplikacji.")})
    return shop


def test_a_shop_without_a_key_gets_one(auth_client, keyless, django_capture_on_commit_callbacks):
    with django_capture_on_commit_callbacks(execute=True):
        response = auth_client.get(path(keyless))

    assert (response.status_code, response.data) == (503, CONNECTING)
    operation, = attempts(keyless)
    assert (operation.status, operation.requested_by) == ("succeeded", None)
    assert ShopCredentials.objects.get(shop=keyless).api_key
    assert auth_client.get(path(keyless)).status_code == 200
    event = keyless.events.get(operation=operation)
    assert (history.title(event), event.actor) == ("Odnowienie połączenia z aplikacją", None)


def test_a_refused_key_is_replaced(auth_client, refused, monkeypatch, django_capture_on_commit_callbacks):
    before = ShopCredentials.objects.get(shop=refused).api_key
    original = FakeProvisioner.renew_api_key

    def renew(self, shop):
        original(self, shop)
        FakeApi.unreachable.clear()

    monkeypatch.setattr(FakeProvisioner, "renew_api_key", renew)
    with django_capture_on_commit_callbacks(execute=True):
        assert auth_client.patch(path(refused, "products/1/"), {"name": "X"}, format="json").data == CONNECTING

    assert ShopCredentials.objects.get(shop=refused).api_key != before
    assert auth_client.get(path(refused)).status_code == 200


@pytest.mark.parametrize("suffix", [
    "products/", "products/categories/", "customers/", "discounts/", "products/1/",
])
def test_every_part_of_the_shop_asks_for_it(auth_client, refused, suffix):
    assert auth_client.get(path(refused, suffix)).data == CONNECTING
    assert auth_client.get(path(refused, suffix)).data == CONNECTING
    # Still the same one, waiting for the worker.
    assert len(attempts(refused)) == 1


def test_an_order_asks_for_it_too(auth_client, refused):
    ShopOrder.objects.create(
        shop=refused, external_id="31", number="31", status="processing", total="10.00", currency="PLN", items=1,
        customer="Anna N.", placed_at=timezone.now(), changed_at=timezone.now(),
    )
    assert auth_client.get(path(refused, "orders/31/")).data == CONNECTING


def test_the_staff_s_request_does_it_as_well(refused):
    assert staff_client_for(refused).get(path(refused)).data == CONNECTING
    assert attempts(refused)[0].requested_by is None


def test_a_silent_shop_keeps_its_key(auth_client, shop, monkeypatch):
    monkeypatch.setattr(FakeApi, "unreachable", {shop.pk: ShopUnavailable("Sklep nie odpowiedział na czas.")})
    assert auth_client.get(path(shop)).data == {"detail": "Sklep nie odpowiedział na czas."}
    assert attempts(shop) == []


def test_a_failure_is_said_and_not_repeated_at_once(auth_client, refused, django_capture_on_commit_callbacks):
    # The fake shop refuses the new key too.
    with django_capture_on_commit_callbacks(execute=True):
        auth_client.get(path(refused))
    operation, = attempts(refused)
    assert operation.status == "failed"
    assert operation.error == "Nie udało się połączyć sklepu z aplikacją. Za jakiś czas spróbujemy ponownie."

    assert auth_client.get(path(refused)).data == NOT_CONNECTING
    assert len(attempts(refused)) == 1


@pytest.mark.parametrize("earlier, again", [
    ([9], False), ([11], True),
    # Twice as long after each attempt.
    ([15, 30], False), ([21, 40], True),
    ([100, 130, 160, 200], True), ([70, 130, 160, 200], False),
    # Those of the day before don't count.
    ([11, 60 * 25, 60 * 26, 60 * 27], True),
])
def test_the_pause_grows(refused, earlier, again):
    for minutes in earlier:
        attempt(refused, timedelta(minutes=minutes))
    assert connection.renew(refused) is again
    assert len(attempts(refused)) == len(earlier) + again


def test_a_key_refused_again_waits_like_a_failure(refused):
    attempt(refused, timedelta(seconds=10), "succeeded")
    # This answer may be to the old key.
    assert connection.renew(refused) is True
    ShopOperation.objects.update(finished_at=timezone.now() - timedelta(minutes=2),
                                 created_at=timezone.now() - timedelta(minutes=2))
    assert connection.renew(refused) is False
    assert len(attempts(refused)) == 1


def test_it_waits_for_other_work_in_the_shop(refused):
    ShopOperation.objects.create(shop=refused, kind="create_backup", status="running")
    assert connection.renew(refused) is True
    assert attempts(refused) == []


def test_one_lost_by_the_worker_is_tried_again(refused):
    attempt(refused, timedelta(minutes=16), "running")
    assert connection.renew(refused) is True
    assert len(attempts(refused)) == 2


def test_the_hourly_round_connects_only_working_shops_without_a_key(
    keyless, django_capture_on_commit_callbacks,
):
    owner = keyless.owner
    bare = Shop.objects.create(owner=owner, name="Bez danych", slug="bez-danych", status=Shop.Status.ACTIVE)
    off = Shop.objects.create(owner=owner, name="Zawieszony", slug="zawieszony", status=Shop.Status.SUSPENDED)
    fine = Shop.objects.create(owner=owner, name="Dobry", slug="dobry", status=Shop.Status.ACTIVE)
    ShopCredentials.objects.create(shop=fine, api_key="klucz")
    connect_shops()

    assert [len(attempts(shop)) for shop in (keyless, bare, off, fine)] == [1, 1, 0, 0]


def test_a_shop_suspended_meanwhile(refused):
    Shop.objects.filter(pk=refused.pk).update(status=Shop.Status.SUSPENDED)
    assert connection.renew(refused) is False
