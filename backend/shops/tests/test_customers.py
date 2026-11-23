import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from django.core import signing
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from shops import customer_export, customers, history
from shops.customers import Review
from shops.models import Shop, ShopCredentials, ShopOrder, ShopOrderNote, ShopSettings
from shops.platforms.magento import MagentoProvisioner
from shops.platforms.prestashop import PrestaShopProvisioner
from shops.platforms.woocommerce import WooCommerceProvisioner
from shops.provisioning.fake import FakeProvisioner
from shops.remote import NotInShop, ShopUnavailable
from shops.remote.fake import FakeApi
from shops.tests.test_orders import MAGENTO_ORDER, PRESTA_BODIES, WOO_ORDER, Api
from shops.tests.test_products import platform_shop, shop, staff_client_for, with_api  # noqa: F401 (fixtures)

pytestmark = pytest.mark.django_db


def path(shop, suffix=""):
    return f"/api/shops/{shop.pk}/customers/{suffix}"


def order(shop, number, customer="Anna N.", status="completed", total="100.00", **fields):
    placed = timezone.now() - timedelta(days=100 - number % 100)
    return ShopOrder.objects.create(
        shop=shop, external_id=str(number), number=str(number), status=status, total=Decimal(total), currency="PLN",
        items=1, customer=customer, placed_at=placed, changed_at=placed, **fields,
    )


@pytest.fixture
def no_orders(shop):
    """Only the orders a test makes."""
    shop.orders.all().delete()
    return shop


def events(shop):
    return [
        (event.kind, history.detail(event))
        for event in shop.events.filter(kind__startswith="customer_").order_by("pk")
    ]


# --- the list ---


def test_the_accounts_newest_first(auth_client, shop):
    response = auth_client.get(path(shop))

    assert response.status_code == 200
    assert [(row["external_id"], row["name"]) for row in response.data["customers"]] == [
        ("5", "Anna Nowak"), ("4", "Jan Kowalski"), ("3", "Ewa Wiśniewska"), ("2", "Piotr Zieliński"),
        ("1", "Maria Lewandowska"),
    ]
    assert response.data["customers"][0]["email"] == "anna@example.com"
    assert response.data["customers"][0]["guest"] is False
    assert response.data["has_more"] is False


def test_searching_by_words_in_any_order(auth_client, shop):
    found = auth_client.get(path(shop), {"q": "  kowalski   jan "}).data["customers"]
    by_email = auth_client.get(path(shop), {"q": "piotr@"}).data["customers"]

    assert [row["name"] for row in found] == ["Jan Kowalski"]
    assert [row["name"] for row in by_email] == ["Piotr Zieliński"]


def test_a_whole_address_also_finds_a_guest(auth_client, no_orders):
    order(no_orders, 11, "Tomasz B.")
    order(no_orders, 12, "Tomasz B.")
    found = auth_client.get(path(no_orders), {"q": "Tomasz@example.com"}).data["customers"]
    account = auth_client.get(path(no_orders), {"q": "anna@example.com"}).data["customers"]

    assert [(row["external_id"], row["guest"], row["registered_at"]) for row in found] == [("order-12", True, None)]
    assert [row["guest"] for row in account] == [False]
    assert auth_client.get(path(no_orders), {"q": "nikt@example.com"}).data["customers"] == []


@pytest.mark.parametrize("page", ["0", "x", "1001"])
def test_a_wrong_page(auth_client, shop, page):
    assert auth_client.get(path(shop), {"page": page}).status_code == 400


# --- one customer ---


def test_the_account_with_its_orders(auth_client, no_orders):
    order(no_orders, 11)
    order(no_orders, 12, status="cancelled", total="70.00")
    order(no_orders, 13, "Jan K.")
    response = auth_client.get(path(no_orders, "5/"))

    assert response.status_code == 200
    assert (response.data["first_name"], response.data["last_name"]) == ("Anna", "Nowak")
    assert [row["number"] for row in response.data["orders"]] == ["12", "11"]
    assert response.data["orders"][0]["status_display"] == "Anulowane"
    assert (response.data["spent"], response.data["currency"]) == ("100.00", "PLN")
    assert response.data["addresses"][0]["city"] == "Warszawa"
    # WooCommerce keeps no consent.
    assert response.data["newsletter"] is None


def test_an_order_leads_to_its_account_or_guest(auth_client, no_orders):
    order(no_orders, 11)
    order(no_orders, 12, "Tomasz B.")
    account = auth_client.get(path(no_orders, "order-11/")).data
    guest = auth_client.get(path(no_orders, "order-12/")).data

    assert (account["external_id"], account["guest"]) == ("5", False)
    assert (guest["external_id"], guest["guest"], guest["name"]) == ("order-12", True, "Tomasz Bąk")
    assert [row["number"] for row in guest["orders"]] == ["12"]


def test_unknown_customers_are_not_found(auth_client, shop):
    for suffix in ("99/", "order-99999/"):
        response = auth_client.get(path(shop, suffix))
        assert response.status_code == 404
        assert response.data["detail"] == "Sklep nie ma już tego klienta."
    assert auth_client.get(path(shop, "anna@example.com/")).status_code == 404


def test_errors_of_the_shop(auth_client, shop, monkeypatch):
    monkeypatch.setattr(FakeApi, "unreachable", {shop.pk: ShopUnavailable("Sklep nie odpowiedział na czas.")})
    assert auth_client.get(path(shop)).status_code == 503

    Shop.objects.filter(pk=shop.pk).update(status=Shop.Status.SUSPENDED)
    response = auth_client.get(path(shop, "5/"))
    assert response.status_code == 409
    assert response.data["detail"] == "Klientów zobaczysz, gdy sklep działa."


def test_someone_else_s_shop_is_not_found(api_client, shop, user):
    user.is_email_verified = True
    user.save()
    api_client.force_authenticate(user)
    assert api_client.get(path(shop)).status_code == 404


# --- rectification ---


def test_the_staff_corrects_the_data_and_the_history_keeps_no_full_name(auth_client, shop):
    staff = staff_client_for(shop)
    response = staff.patch(path(shop, "5/"), {
        "first_name": " Anna ", "last_name": "Nowakowska", "email": "anna.n@example.com",
    }, format="json")

    assert response.status_code == 200
    assert (response.data["name"], response.data["email"]) == ("Anna Nowakowska", "anna.n@example.com")
    assert events(shop) == [("customer_updated", "Anna N.: Nazwisko, E-mail")]


def test_nothing_changed_saves_nothing(auth_client, shop, settings):
    settings.FAKE_PROVISIONER_FAIL_AT_STEP = "update_customer"
    response = auth_client.patch(path(shop, "5/"), {"first_name": "Anna"}, format="json")

    assert response.status_code == 200
    assert events(shop) == []


@pytest.mark.parametrize("body, field", [
    ({"email": "zly"}, "email"), ({"first_name": " "}, "first_name"), ({"last_name": "x" * 101}, "last_name"),
    ({"newsletter": "może"}, "newsletter"), ({"email": "JAN@example.com"}, "email"), ({"newsletter": True}, "newsletter"),
])
def test_refused_changes(auth_client, shop, body, field):
    response = auth_client.patch(path(shop, "5/"), body, format="json")

    assert response.status_code == 400
    assert list(response.data) == [field]
    assert events(shop) == []


def test_the_newsletter_where_the_platform_keeps_it(auth_client, shop):
    Shop.objects.filter(pk=shop.pk).update(platform="prestashop")
    response = auth_client.patch(path(shop, "5/"), {"newsletter": False}, format="json")

    assert response.data["newsletter"] is False
    assert events(shop) == [("customer_updated", "Anna N.: Newsletter")]


def test_a_guest_has_no_account_to_change_or_delete(auth_client, no_orders):
    order(no_orders, 12, "Tomasz B.")
    changed = auth_client.patch(path(no_orders, "order-12/"), {"first_name": "Tom"}, format="json")
    deleted = auth_client.delete(path(no_orders, "order-12/"))

    assert (changed.status_code, deleted.status_code) == (409, 409)
    assert "bez konta" in deleted.data["detail"]


# --- erasure ---


def test_the_owner_deletes_the_account_and_the_orders_stay(auth_client, no_orders):
    order(no_orders, 11)
    assert staff_client_for(no_orders).delete(path(no_orders, "5/")).status_code == 403

    response = auth_client.delete(path(no_orders, "order-11/"))

    assert response.status_code == 204
    assert auth_client.get(path(no_orders, "5/")).status_code == 404
    guest = auth_client.get(path(no_orders, "order-11/")).data
    assert (guest["guest"], guest["email"]) == (True, "anna@example.com")
    assert events(no_orders) == [("customer_deleted", "Anna N.")]


def test_not_while_orders_are_being_served(auth_client, no_orders):
    for number in range(11, 18):
        order(no_orders, number, status="new" if number % 2 else "processing")
    order(no_orders, 18)
    response = auth_client.delete(path(no_orders, "5/"))

    assert response.status_code == 409
    assert "17, 16, 15, 14, 13 i inne" in response.data["detail"]
    assert auth_client.get(path(no_orders, "5/")).status_code == 200
    assert events(no_orders) == []


def test_a_failed_deletion_is_not_recorded(auth_client, no_orders, settings):
    settings.FAKE_PROVISIONER_FAIL_AT_STEP = "delete_customer"
    assert auth_client.delete(path(no_orders, "5/")).status_code == 503
    assert events(no_orders) == []


# --- the copy of the data ---


def export(client, shop, id="5"):
    response = client.post(path(shop, f"{id}/export/"))
    assert response.status_code == 200
    return response.data


def test_the_owner_gets_the_copy_in_both_formats_without_signing_in(auth_client, no_orders):
    order(no_orders, 11)
    author = User.objects.create_user(email="autor@example.com", password="Sekretne-haslo-123")
    ShopOrderNote.objects.create(shop=no_orders, external_id="11", author=author, text="Dzwonić po 16.")
    FakeProvisioner.customer_reviews[no_orders.pk] = [
        Review("1", "Kubek", 5, "Świetny", datetime(2026, 11, 1, 12, tzinfo=UTC)),
    ]
    ShopSettings.objects.update_or_create(shop=no_orders, defaults={"values": {"documents": {
        "seller_name": "Anna Nowak Ceramika", "street": "Polna 1", "postal_code": "00-001", "city": "Warszawa",
        "privacy_url": "https://moj-sklep.localhost/prywatnosc/",
    }}})
    links = export(auth_client, no_orders)
    pdf, data = APIClient().get(links["pdf"]), APIClient().get(links["json"])

    assert (pdf.status_code, pdf["Content-Type"]) == (200, "application/pdf")
    assert pdf.content.startswith(b"%PDF")
    assert pdf["Content-Disposition"] == 'inline; filename="dane-klienta-5.pdf"'
    assert data["Content-Disposition"] == 'attachment; filename="dane-klienta-5.json"'
    for response in (pdf, data):
        assert response["Cache-Control"] == "private, no-store"
        assert response["X-Robots-Tag"] == "noindex"
    copy = json.loads(data.content)
    assert copy["sklep"]["administrator danych"] == "Anna Nowak Ceramika"
    assert copy["sklep"]["adres administratora"] == "Polna 1, 00-001 Warszawa"
    assert copy["klient"]["e-mail"] == "anna@example.com"
    assert copy["klient"]["login"] == "anna"
    assert copy["zapisane adresy"][0]["miejscowość"] == "Warszawa"
    assert [row["numer"] for row in copy["zamówienia"]] == ["11"]
    assert copy["zamówienia"][0]["notatki obsługi"][0]["treść"] == "Dzwonić po 16."
    assert copy["zamówienia"][0]["produkty"]
    assert copy["opinie o produktach"][0]["treść"] == "Świetny"
    # Whose note it was isn't the customer's data.
    assert author.email not in data.content.decode()
    assert events(no_orders) == [("customer_exported", "Anna N.")]


def test_a_guest_s_copy_has_the_orders_only(auth_client, no_orders):
    order(no_orders, 12, "Tomasz B.")
    copy = json.loads(APIClient().get(export(auth_client, no_orders, "order-12")["json"]).content)

    assert copy["klient"]["konto w sklepie"] == "nie"
    assert copy["zapisane adresy"] == []
    assert len(copy["zamówienia"]) == 1
    assert APIClient().get(export(auth_client, no_orders, "order-12")["pdf"]).status_code == 200


def test_the_staff_gets_no_copy(auth_client, shop):
    assert staff_client_for(shop).post(path(shop, "5/export/")).status_code == 403
    assert auth_client.post(path(shop, "99/export/")).status_code == 404


def test_links_expire_and_stop_with_the_account_the_shop_or_the_customer(auth_client, no_orders, monkeypatch):
    link = export(auth_client, no_orders)["json"]
    anyone = APIClient()
    assert anyone.get(link[:-2] + "x/").status_code == 404
    monkeypatch.setattr(customer_export, "LINK_MAX_AGE", -1)
    assert anyone.get(link).status_code == 404
    monkeypatch.undo()

    FakeProvisioner.customer_edits[(no_orders.pk, "5")] = {"deleted": True}
    assert anyone.get(link).content.decode() == "Sklep nie ma już tego klienta."
    FakeProvisioner.customer_edits.clear()
    monkeypatch.setattr(FakeApi, "unreachable", {no_orders.pk: ShopUnavailable("Sklep nie odpowiedział na czas.")})
    assert anyone.get(link).status_code == 503
    monkeypatch.undo()

    Shop.objects.filter(pk=no_orders.pk).update(status=Shop.Status.SUSPENDED)
    assert anyone.get(link).status_code == 404
    Shop.objects.filter(pk=no_orders.pk).update(status=Shop.Status.ACTIVE)
    no_orders.owner.is_active = False
    no_orders.owner.save()
    assert anyone.get(link).status_code == 404


def test_another_signature_isn_t_a_link(no_orders):
    token = signing.dumps({"shop": no_orders.pk, "customer": "5", "user": no_orders.owner_id, "format": "json"})
    assert APIClient().get(f"/api/customer-exports/{token}/").status_code == 404


def test_a_long_copy_breaks_into_pages(auth_client, no_orders):
    for number in range(11, 60):
        order(no_orders, number)
    ShopOrderNote.objects.create(shop=no_orders, external_id="20", author=no_orders.owner, text="Uwaga. " * 600)
    pdf = APIClient().get(export(auth_client, no_orders)["pdf"]).content

    assert pdf.count(b"/Type /Page\n") > 5


def test_only_the_newest_orders(auth_client, no_orders, monkeypatch):
    monkeypatch.setattr(customers, "MAX_ORDERS", 2)
    for number in (11, 12, 13):
        order(no_orders, number)
    data = auth_client.get(path(no_orders, "5/")).data

    assert [row["number"] for row in data["orders"]] == ["13", "12"]
    assert data["more_orders"] is True


# --- the platforms ---

WOO_CUSTOMER = {
    "id": 7, "email": "ewa@example.com", "first_name": "Ewa", "last_name": "Wiśniewska", "role": "customer",
    "username": "ewa", "date_created_gmt": "2026-10-01T08:00:00", "avatar_url": "https://gravatar.example.com/x",
    "billing": WOO_ORDER["billing"], "shipping": {"first_name": "Ewa", "last_name": "Wiśniewska"},
}
WOO_ROW = {**WOO_ORDER, "customer_id": 7}


class Answers(Api):
    """Like Api, with answers that depend on the parameters: {path: function(params)}."""

    def get(self, path, params=None):
        body = super().get(path, params)
        return body(params or {}) if callable(body) else body


def platform(provisioner_class, bodies):
    provisioner, _ = with_api(provisioner_class, {})
    api = Answers(bodies)
    provisioner.api = lambda shop: api
    return provisioner, api


def woo(**bodies):
    return platform(WooCommerceProvisioner, {
        "customers": [WOO_CUSTOMER], "customers/7": WOO_CUSTOMER, "customers/1": {**WOO_CUSTOMER, "role": "administrator"},
        "orders": [WOO_ROW], "orders/12": WOO_ROW, "products/reviews": [], **bodies,
    })


def test_woocommerce_list(platform_shop):
    provisioner, api = woo()
    page = provisioner.read_customers(platform_shop, query="", offset=30, limit=30)
    assert [(row.external_id, row.name, row.registered_at) for row in page.customers] == [
        ("7", "Ewa Wiśniewska", datetime(2026, 10, 1, 8, tzinfo=UTC)),
    ]
    assert api.calls[-1] == ("customers", {
        "orderby": "registered_date", "order": "desc", "role": "customer", "offset": 30, "per_page": 31,
    })

    provisioner.read_customers(platform_shop, query="ewa@", offset=0, limit=30)
    assert api.calls[-1][1]["search"] == "ewa@"
    found = provisioner.read_customers(platform_shop, query="Ewa wiśn", offset=0, limit=30)
    other = provisioner.read_customers(platform_shop, query="Anna wiśn", offset=0, limit=30)
    assert api.calls[-1][1]["search"] == "wiśn"
    assert (len(found.customers), len(other.customers)) == (1, 0)


def test_woocommerce_account(platform_shop):
    guest_order = {**WOO_ROW, "id": 13, "number": "13", "customer_id": 0, "date_created_gmt": "2026-11-19T09:30:00",
                   "billing": {**WOO_ORDER["billing"], "email": "EWA@example.com"}}
    stranger = {**guest_order, "id": 14, "billing": {**WOO_ORDER["billing"], "email": "marewa@example.com"}}
    draft = {**WOO_ROW, "id": 15, "status": "checkout-draft"}
    provisioner, _ = woo(orders=lambda params: (
        [WOO_ROW, guest_order, stranger] if "search" in params else [WOO_ROW, draft]
    ))
    customer = provisioner.read_customer(platform_shop, "7")

    assert [row.external_id for row in customer.orders] == ["13", "12"]
    assert (customer.phone, customer.newsletter, customer.other) == ("600100200", None, (("Login", "ewa"),))
    # The shipping address is only a name.
    assert [address.city for address in customer.addresses] == ["Kraków"]
    assert customer.more_orders is False


def test_woocommerce_shows_and_changes_customers_only(platform_shop):
    provisioner, api = woo()
    with pytest.raises(NotInShop):
        provisioner.read_customer(platform_shop, "1")
    administrator = customers.CustomerDetail("1", "Admin", "admin@example.com")
    with pytest.raises(NotInShop):
        provisioner.update_customer(platform_shop, administrator, {"email": "x@example.com"})
    with pytest.raises(NotInShop):
        provisioner.delete_customer(platform_shop, administrator)
    assert api.writes == []


def test_woocommerce_guests(platform_shop):
    provisioner, _ = woo(customers=[], orders=[{**WOO_ROW, "customer_id": 0}])
    guest = provisioner.find_guest(platform_shop, "Ewa@example.com")
    detail = provisioner.read_customer(platform_shop, "order-12")

    assert (guest.external_id, guest.name, guest.guest) == ("order-12", "Ewa Wiśniewska", True)
    assert (detail.first_name, detail.last_name, detail.email) == ("Ewa", "Wiśniewska", "ewa@example.com")
    assert provisioner.find_guest(platform_shop, "nikt@example.com") is None

    provisioner, _ = woo()
    assert provisioner.read_customer(platform_shop, "order-12").external_id == "7"
    provisioner, _ = woo(**{"orders/12": {**WOO_ROW, "billing": {}}})
    with pytest.raises(NotInShop):
        provisioner.read_customer(platform_shop, "order-12")


def test_woocommerce_changes_the_account_and_its_copy_in_the_billing_data(platform_shop):
    provisioner, api = woo(**{"customers/7": {
        **WOO_CUSTOMER, "billing": {**WOO_ORDER["billing"], "last_name": "Inna"},
    }})
    customer = provisioner.read_customer(platform_shop, "7")
    provisioner.update_customer(platform_shop, customer, {"last_name": "Nowa", "email": "e@example.com"})

    assert api.writes == [("PUT", "customers/7", {
        "last_name": "Nowa", "email": "e@example.com", "billing": {"email": "e@example.com"},
    })]


def test_woocommerce_deletes_the_account_once_its_reviews_are_anonymous(platform_shop):
    review = {"id": 3, "reviewer_email": "ewa@example.com", "product_name": "Kawa &amp; mleko", "rating": 5,
              "review": "<p>Pyszna &amp; tania</p>", "date_created_gmt": "2026-11-02T10:00:00"}
    old = {**review, "id": 4, "reviewer_email": "dawna@example.com"}
    stranger = {**review, "id": 5, "reviewer_email": "marewa@example.com"}
    provisioner, api = woo(**{
        "orders": [WOO_ROW, {**WOO_ROW, "billing": {"email": "Dawna@example.com"}}],
        "products/reviews": lambda params: [review, old, stranger],
    })
    customer = provisioner.read_customer(platform_shop, "7")
    reviews = provisioner.read_customer_reviews(platform_shop, customer)
    provisioner.delete_customer(platform_shop, customer)

    assert {row.id for row in reviews} == {"3", "4"}
    assert (reviews[0].product, reviews[0].text, reviews[0].rating) == ("Kawa & mleko", "Pyszna & tania", 5)
    assert sorted(api.writes[:2], key=lambda write: write[1]) == [
        ("PUT", "products/reviews/3", {"reviewer": "Anonim", "reviewer_email": "anonim@example.invalid"}),
        ("PUT", "products/reviews/4", {"reviewer": "Anonim", "reviewer_email": "anonim@example.invalid"}),
    ]
    assert api.writes[2:] == [("DELETE", "customers/7", None)]


PRESTA_CUSTOMER = {
    "id": 5, "email": "jan@example.com", "firstname": "Jan", "lastname": "Kowalski", "newsletter": "1", "is_guest": "0",
    "deleted": "0", "date_add": "2026-10-01 10:00:00", "birthday": "1990-05-06", "company": None, "website": "",
    "optin": "0", "ip_registration_newsletter": None,
}
PRESTA_ANONYMOUS = {**PRESTA_CUSTOMER, "id": 1, "email": "anonymous@psgdpr.com"}
PRESTA_GUEST = {**PRESTA_CUSTOMER, "id": 9, "is_guest": "1"}
PRESTA_ROW = {"id": 12, "reference": "XKBKNABJK", "current_state": "10", "total_paid_tax_incl": "114.990000",
              "id_currency": "1", "id_customer": "5", "date_add": "2026-11-18 10:30:00"}


def presta(customer_rows=(PRESTA_CUSTOMER, PRESTA_ANONYMOUS), orders=(PRESTA_ROW,), **bodies):
    def find(params):
        rows = list(customer_rows)
        if "filter[id]" in params:
            rows = [row for row in rows if f"[{row['id']}]" == params["filter[id]"]]
        if "filter[is_guest]" in params:
            rows = [row for row in rows if f"[{row['is_guest']}]" == params["filter[is_guest]"]]
        for field in ("email", "firstname", "lastname"):
            wanted = params.get(f"filter[{field}]", "").strip("%[]").lower()
            rows = [row for row in rows if wanted in row[field].lower()]
        return {"customers": rows} if rows else []

    return platform(PrestaShopProvisioner, {
        **PRESTA_BODIES, "customers": find, "orders": {"orders": list(orders)} if orders else [],
        "currencies": {"currencies": [{"id": 1, "iso_code": "PLN"}]}, "customer_threads": [], **bodies,
    })


def test_prestashop_list_without_the_gdpr_module_s_customer(platform_shop):
    provisioner, api = presta()
    page = provisioner.read_customers(platform_shop, query="", offset=0, limit=30)

    assert [(row.external_id, row.name) for row in page.customers] == [("5", "Jan Kowalski")]
    assert page.customers[0].registered_at.isoformat() == "2026-10-01T10:00:00+02:00"
    params = api.calls[0][1]
    assert (params["filter[is_guest]"], params["filter[deleted]"]) == ("[0]", "[0]")
    # Never the password's hash.
    assert all("full" not in call[1].get("display", "") for call in api.calls if call[0] == "customers")


@pytest.mark.parametrize("query, found", [
    ("kowal", 1), ("jan@example", 1), ("Kowalski Jan", 1), ("jan kowalski", 1), ("anna kowalski", 0), ("[%]", 1),
])
def test_prestashop_search(platform_shop, query, found):
    provisioner, _ = presta()
    assert len(provisioner.read_customers(platform_shop, query=query, offset=0, limit=30).customers) == found


def test_prestashop_account(platform_shop):
    provisioner, _ = presta()
    customer = provisioner.read_customer(platform_shop, "5")

    assert (customer.first_name, customer.newsletter, customer.phone) == ("Jan", True, "500600700")
    assert [(row.number, row.status, row.total, row.currency) for row in customer.orders] == [
        ("XKBKNABJK", "new", Decimal("114.99"), "PLN"),
    ]
    assert customer.orders[0].placed_at.isoformat() == "2026-11-18T10:30:00+01:00"
    assert customer.other == (("Data urodzenia", "1990-05-06"), ("Zgoda na oferty partnerów", "nie"))
    assert [address.city for address in customer.addresses] == ["Warszawa", "Warszawa"]


def test_prestashop_hides_guests_and_the_module_s_customer(platform_shop):
    provisioner, _ = presta(customer_rows=(PRESTA_ANONYMOUS, PRESTA_GUEST))
    for id in ("1", "9", "77"):
        with pytest.raises(NotInShop):
            provisioner.read_customer(platform_shop, id)


def test_prestashop_guests(platform_shop):
    guest_order = {**PRESTA_BODIES["orders/12"]["order"], "id_customer": "9"}
    provisioner, _ = presta(
        customer_rows=(PRESTA_GUEST,), orders=({**PRESTA_ROW, "id_customer": "9"},),
        **{"orders/12": {"order": guest_order}},
    )
    found = provisioner.find_guest(platform_shop, "JAN@example.com")
    detail = provisioner.read_customer(platform_shop, "order-12")

    assert (found.external_id, found.name) == ("order-12", "Jan Kowalski")
    assert (detail.guest, detail.email, len(detail.orders)) == (True, "jan@example.com", 1)
    assert provisioner.find_guest(platform_shop, "a|b@example.com") is None
    provisioner, _ = presta()
    assert provisioner.read_customer(platform_shop, "order-12").external_id == "5"


def test_prestashop_changes(platform_shop):
    provisioner, api = presta()
    customer = provisioner.read_customer(platform_shop, "5")
    provisioner.update_customer(platform_shop, customer, {"first_name": "Janusz", "newsletter": False})

    assert api.writes == [("PATCH", "customers/5", {"customer": {"id": 5, "firstname": "Janusz", "newsletter": 0}})]


def test_prestashop_deletes_an_account_without_orders(platform_shop):
    provisioner, api = presta(orders=())
    provisioner.delete_customer(platform_shop, provisioner.read_customer(platform_shop, "5"))

    assert api.writes == [("DELETE", "customers/5", None)]


def test_prestashop_turns_an_account_with_orders_into_a_guest(platform_shop):
    """The order would lose its customer and addresses in the shop along with the row."""
    provisioner, api = presta(customer_threads={"customer_threads": [{"id": 4}]})
    provisioner.delete_customer(platform_shop, provisioner.read_customer(platform_shop, "5"))

    method, where, body = api.writes[0]
    assert (method, where) == ("PATCH", "customers/5")
    fields = body["customer"]
    assert len(fields.pop("passwd")) > 20
    assert fields == {"id": 5, "is_guest": 1, "newsletter": 0, "optin": 0, "birthday": "0000-00-00", "website": "",
                      "note": ""}
    assert api.writes[1:] == [
        ("DELETE", "addresses/8", None), ("DELETE", "addresses/9", None), ("DELETE", "customer_threads/4", None),
    ]
    assert ("customer_threads", {
        "filter[id_customer]": "[5]", "filter[id_order]": "[0]", "display": "[id]",
    }) in api.calls


MAGENTO_CUSTOMER = {
    "id": 3, "email": "maria@example.com", "firstname": "Maria", "lastname": "Lewandowska", "website_id": 1,
    "created_at": "2026-10-01 08:00:00", "dob": "1990-05-06", "extension_attributes": {"is_subscribed": True},
    "addresses": [{"id": 1, "firstname": "Maria", "lastname": "Lewandowska", "street": ["ul. Morska 1"],
                   "city": "Gdynia", "postcode": "81-001", "country_id": "PL", "telephone": "511222333"}],
}


def magento(**bodies):
    return platform(MagentoProvisioner, {
        "customers/search": {"items": [MAGENTO_CUSTOMER], "total_count": 31}, "customers/3": dict(MAGENTO_CUSTOMER),
        "orders": {"items": [MAGENTO_ORDER]}, "orders/12": MAGENTO_ORDER, **bodies,
    })


def test_magento_list_searches_every_word_in_the_names_and_the_address(platform_shop):
    provisioner, api = magento()
    page = provisioner.read_customers(platform_shop, query="Żółta mar", offset=0, limit=30)

    assert ([row.external_id for row in page.customers], page.has_more) == (["3"], True)
    params = api.calls[0][1]
    prefix = "searchCriteria[filterGroups]"
    assert [params[f"{prefix}[0][filters][{index}][field]"] for index in range(3)] == ["firstname", "lastname", "email"]
    assert (params[f"{prefix}[0][filters][0][value]"], params[f"{prefix}[1][filters][2][value]"]) == (
        "%Żółta%", "%mar%")


def test_magento_account(platform_shop):
    provisioner, api = magento()
    customer = provisioner.read_customer(platform_shop, "3")

    assert (customer.newsletter, customer.phone, customer.other) == (
        True, "511222333", (("Data urodzenia", "1990-05-06"),))
    assert [(row.number, row.status) for row in customer.orders] == [("000000012", "processing")]
    params = api.calls[-1][1]
    prefix = "searchCriteria[filterGroups][0][filters]"
    # By the account or its address: one group is an "or".
    assert (params[f"{prefix}[0][field]"], params[f"{prefix}[1][field]"]) == ("customer_id", "customer_email")


def test_magento_guests(platform_shop):
    provisioner, _ = magento(**{"customers/search": {"items": []}})
    found = provisioner.find_guest(platform_shop, "guest@example.com")
    detail = provisioner.read_customer(platform_shop, "order-12")

    assert (found.external_id, found.name) == ("order-12", "Maria Lewandowska")
    assert (detail.guest, detail.email, len(detail.orders), len(detail.addresses)) == (True, "guest@example.com", 1, 2)
    provisioner, _ = magento(orders={"items": []})
    assert provisioner.find_guest(platform_shop, "nikt@example.com") is None


def test_magento_saves_the_customer_whole(platform_shop):
    provisioner, api = magento()
    customer = provisioner.read_customer(platform_shop, "3")
    provisioner.update_customer(platform_shop, customer, {"last_name": "Nowa", "newsletter": False})
    provisioner.delete_customer(platform_shop, customer)

    assert api.writes == [
        ("PUT", "customers/3", {"customer": {
            **MAGENTO_CUSTOMER, "lastname": "Nowa", "extension_attributes": {"is_subscribed": False},
        }}),
        ("DELETE", "customers/3", None),
    ]


def test_the_key_is_needed(auth_client, shop):
    ShopCredentials.objects.filter(shop=shop).update(api_key="")
    assert auth_client.get(path(shop)).status_code == 503
