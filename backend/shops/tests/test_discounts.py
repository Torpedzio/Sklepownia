from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from accounts.models import User
from shops import discounts, history
from shops.discounts import Discount, Kind, State
from shops.models import Shop
from shops.platforms.magento import MagentoProvisioner
from shops.platforms.prestashop import PrestaShopProvisioner
from shops.platforms.woocommerce import WooCommerceProvisioner
from shops.provisioning.fake import FakeProvisioner
from shops.remote import NotInShop, ShopApiError, ShopUnavailable
from shops.remote.fake import FakeApi
from shops.tests.test_orders import Api
from shops.tests.test_products import platform_shop, shop, staff_client_for  # noqa: F401 (fixtures)

pytestmark = pytest.mark.django_db

NEW = {"code": "ZIMA-15", "kind": "percent", "amount": "15"}


def path(shop, suffix=""):
    return f"/api/shops/{shop.pk}/discounts/{suffix}"


def day(days):
    return timezone.localdate() + timedelta(days=days)


def events(shop):
    return [
        (event.kind, history.detail(event))
        for event in shop.events.filter(kind__startswith="discount_").order_by("pk")
    ]


def codes(response):
    return [row["code"] for row in response.data["discounts"]]


# --- reading ---


def test_the_codes_newest_first(auth_client, shop):
    response = auth_client.get(path(shop))

    assert response.status_code == 200
    assert codes(response) == ["DOSTAWA", "STALY20", "LATO10"]
    assert response.data["has_more"] is False
    special, amount, percent = response.data["discounts"]
    assert (special["kind"], special["amount"], special["advanced"]) == ("other", None, True)
    assert (amount["kind"], amount["amount"], amount["minimum"], amount["currency"]) == (
        "amount", "20.00", "150.00", "PLN",
    )
    assert (percent["ends"], percent["limit"], percent["used"], percent["state"]) == (
        "2026-08-31", 100, 37, "expired",
    )


def test_searching(auth_client, shop):
    assert codes(auth_client.get(path(shop), {"q": " lato "})) == ["LATO10"]
    assert codes(auth_client.get(path(shop), {"q": "nie ma"})) == []


def test_pages(auth_client, shop, monkeypatch):
    many = [Discount(str(id), f"KOD{id}", Kind.PERCENT, Decimal("5.00")) for id in range(35, 0, -1)]
    monkeypatch.setattr(FakeProvisioner, "discount_lists", {shop.pk: many})
    first, second = auth_client.get(path(shop)), auth_client.get(path(shop), {"page": 2})

    assert (len(codes(first)), first.data["has_more"]) == (30, True)
    assert (codes(second)[0], second.data["has_more"]) == ("KOD5", False)
    for wrong in ("0", "x", "1001"):
        assert auth_client.get(path(shop), {"page": wrong}).status_code == 400


def test_one_code(auth_client, shop):
    assert auth_client.get(path(shop, "2/")).data["code"] == "STALY20"
    missing = auth_client.get(path(shop, "99/"))
    assert (missing.status_code, missing.data["detail"]) == (404, "Sklep nie ma już tego kodu.")


@pytest.mark.parametrize("fields, state", [
    ({}, State.ON),
    ({"active": False, "ends": day(-1)}, State.OFF),
    ({"ends": day(-1)}, State.EXPIRED),
    ({"ends": day(0)}, State.ON),
    ({"limit": 3, "used": 3}, State.USED_UP),
    ({"limit": 3, "used": 2}, State.ON),
    ({"starts": day(1)}, State.SCHEDULED),
    ({"starts": day(0)}, State.ON),
])
def test_whether_it_works(fields, state):
    assert Discount("1", "KOD", Kind.PERCENT, Decimal(5), **fields).state == state


def test_errors_of_the_shop(auth_client, shop, monkeypatch):
    monkeypatch.setattr(FakeApi, "unreachable", {shop.pk: ShopUnavailable("Sklep nie odpowiedział na czas.")})
    assert auth_client.get(path(shop)).status_code == 503
    assert auth_client.post(path(shop), NEW, format="json").status_code == 503

    Shop.objects.filter(pk=shop.pk).update(status=Shop.Status.SUSPENDED)
    response = auth_client.get(path(shop))
    assert (response.status_code, response.data["detail"]) == (409, "Kody rabatowe zobaczysz, gdy sklep działa.")


# --- adding ---


def test_adding(auth_client, shop):
    response = auth_client.post(path(shop), {
        **NEW, "minimum": "100", "ends": day(0).isoformat(), "limit": 50, "per_customer": 1,
    }, format="json")

    assert response.status_code == 201
    assert response.data["external_id"] == "4"
    assert {name: response.data[name] for name in ("amount", "minimum", "ends", "limit", "per_customer", "state")} == {
        "amount": "15.00", "minimum": "100.00", "ends": day(0).isoformat(), "limit": 50, "per_customer": 1, "state": "on",
    }
    assert codes(auth_client.get(path(shop)))[0] == "ZIMA-15"
    assert events(shop) == [("discount_created", "ZIMA-15")]


def test_adding_the_least(auth_client, shop):
    response = auth_client.post(path(shop), {**NEW, "minimum": "0", "ends": None, "limit": None}, format="json")

    assert response.status_code == 201
    assert [response.data[name] for name in ("minimum", "ends", "limit", "per_customer", "active")] == [
        None, None, None, None, True,
    ]


@pytest.mark.parametrize("fields, field", [
    ({"code": ""}, "code"), ({"code": "AB"}, "code"), ({"code": "X" * 41}, "code"), ({"code": "DWA SŁOWA"}, "code"),
    ({"code": "ŻÓŁĆ"}, "code"), ({"code": "-MINUS"}, "code"), ({"code": "A<b>"}, "code"),
    ({"kind": "other"}, "kind"), ({"kind": None}, "kind"),
    ({"amount": "0"}, "amount"), ({"amount": "100.01"}, "amount"), ({"amount": "x"}, "amount"),
    ({"amount": None}, "amount"), ({"amount": "1.234"}, "amount"),
    ({"kind": "amount", "amount": "1000000"}, "amount"),
    ({"minimum": "-1"}, "minimum"), ({"ends": "jutro"}, "ends"), ({"ends": day(-1).isoformat()}, "ends"),
    ({"limit": 0}, "limit"), ({"limit": 100_000}, "limit"), ({"per_customer": 0}, "per_customer"),
])
def test_wrong_values(auth_client, shop, fields, field):
    response = auth_client.post(path(shop), {**NEW, **fields}, format="json")

    assert response.status_code == 400
    assert list(response.data) == [field]
    assert events(shop) == []


@pytest.mark.parametrize("missing", ["code", "kind", "amount"])
def test_what_is_required(auth_client, shop, missing):
    values = {name: value for name, value in NEW.items() if name != missing}
    assert list(auth_client.post(path(shop), values, format="json").data) == [missing]


def test_an_amount_above_100(auth_client, shop):
    response = auth_client.post(path(shop), {**NEW, "kind": "amount", "amount": "250"}, format="json")
    assert (response.status_code, response.data["amount"]) == (201, "250.00")


def test_a_taken_code(auth_client, shop):
    response = auth_client.post(path(shop), {**NEW, "code": "lato10"}, format="json")
    assert (response.status_code, response.data) == (400, {"code": ["W sklepie jest już taki kod."]})
    # Only a part of another one.
    assert auth_client.post(path(shop), {**NEW, "code": "LATO"}, format="json").status_code == 201


def test_a_failed_one_leaves_no_trace(auth_client, shop, settings):
    settings.FAKE_PROVISIONER_FAIL_AT_STEP = "create_discount"
    assert auth_client.post(path(shop), NEW, format="json").status_code == 503
    assert events(shop) == []


# --- changing ---


def test_changing_only_what_differs(auth_client, shop, monkeypatch):
    saved = []
    original = FakeProvisioner.update_discount

    def update(self, shop, discount, changed, fields):
        saved.append(fields)
        original(self, shop, discount, changed, fields)

    monkeypatch.setattr(FakeProvisioner, "update_discount", update)
    response = auth_client.patch(path(shop, "2/"), {
        "code": "STALY20", "kind": "percent", "amount": "20.00", "minimum": None, "per_customer": 3,
    }, format="json")

    assert response.status_code == 200
    assert saved == [("kind", "minimum", "per_customer")]
    assert (response.data["kind"], response.data["amount"], response.data["minimum"]) == ("percent", "20.00", None)
    assert events(shop) == [
        ("discount_updated", "STALY20: Rodzaj zniżki, Najmniejsza wartość koszyka, Limit na klienta"),
    ]
    assert auth_client.patch(path(shop, "2/"), {"amount": "20"}, format="json").status_code == 200
    assert len(saved) == 1


def test_renaming(auth_client, shop):
    taken = auth_client.patch(path(shop, "2/"), {"code": "lato10"}, format="json")
    assert (taken.status_code, list(taken.data)) == (400, ["code"])
    # Its own code, with other letters.
    assert auth_client.patch(path(shop, "2/"), {"code": "staly20"}, format="json").data["code"] == "staly20"
    assert auth_client.patch(path(shop, "2/"), {"code": "STALI20"}, format="json").data["code"] == "STALI20"
    assert events(shop) == [
        ("discount_updated", "STALY20 → staly20"), ("discount_updated", "staly20 → STALI20"),
    ]


def test_switching(auth_client, shop):
    assert auth_client.patch(path(shop, "2/"), {"active": False}, format="json").data["state"] == "off"
    assert auth_client.patch(path(shop, "2/"), {"active": True}, format="json").data["state"] == "on"
    assert events(shop) == [("discount_updated", "STALY20: wyłączony"), ("discount_updated", "STALY20: włączony")]


def test_an_advanced_one_is_only_switched_and_deleted(auth_client, shop):
    refused = auth_client.patch(path(shop, "3/"), {"limit": 5}, format="json")
    assert refused.status_code == 409
    assert "panelu" in refused.data["detail"]
    assert auth_client.patch(path(shop, "3/"), {"limit": 5, "active": False}, format="json").status_code == 409
    assert auth_client.patch(path(shop, "3/"), {"active": False}, format="json").data["state"] == "off"
    # What's already so isn't a change.
    assert auth_client.patch(path(shop, "3/"), {"limit": None, "active": True}, format="json").status_code == 200
    assert auth_client.delete(path(shop, "3/")).status_code == 204


def test_the_percent_is_checked_with_what_the_shop_has(auth_client, shop):
    auth_client.patch(path(shop, "2/"), {"amount": "150"}, format="json")
    response = auth_client.patch(path(shop, "2/"), {"kind": "percent"}, format="json")
    assert (response.status_code, list(response.data)) == (400, ["amount"])


def test_an_expired_one_keeps_its_date(auth_client, shop):
    sent = {"ends": "2026-08-31", "limit": 200}
    assert auth_client.patch(path(shop, "1/"), sent, format="json").data["limit"] == 200
    assert list(auth_client.patch(path(shop, "1/"), {"ends": "2026-08-30"}, format="json").data) == ["ends"]
    assert auth_client.patch(path(shop, "1/"), {"ends": None}, format="json").data["state"] == "on"


def test_changing_one_that_is_gone(auth_client, shop, settings):
    assert auth_client.patch(path(shop, "99/"), {"active": False}, format="json").status_code == 404
    settings.FAKE_PROVISIONER_FAIL_AT_STEP = "update_discount"
    assert auth_client.patch(path(shop, "2/"), {"active": False}, format="json").status_code == 503
    assert events(shop) == []


# --- deleting and who may ---


def test_deleting(auth_client, shop):
    assert auth_client.delete(path(shop, "1/")).status_code == 204
    assert codes(auth_client.get(path(shop))) == ["DOSTAWA", "STALY20"]
    assert auth_client.delete(path(shop, "1/")).status_code == 404
    assert events(shop) == [("discount_deleted", "LATO10")]


def test_the_staff_do_all_but_delete(shop):
    staff = staff_client_for(shop)

    assert staff.get(path(shop)).status_code == 200
    assert staff.post(path(shop), NEW, format="json").status_code == 201
    assert staff.patch(path(shop, "2/"), {"active": False}, format="json").status_code == 200
    assert staff.get(path(shop, "2/")).status_code == 200
    assert staff.delete(path(shop, "2/")).status_code == 403


def test_others_see_nothing(api_client, shop):
    other = User.objects.create_user(email="obca@example.com", password="Sekretne-haslo-123", is_email_verified=True)
    api_client.force_authenticate(other)
    for response in (api_client.get(path(shop)), api_client.post(path(shop), NEW, format="json"),
                     api_client.delete(path(shop, "1/"))):
        assert response.status_code == 404


# --- per platform, against a stand-in for the shop's API ---


class Answers(Api):
    """Like Api, with answers that depend on the parameters, and `refuses`: {path: error} for a POST."""

    refuses = {}

    def get(self, path, params=None):
        body = super().get(path, params)
        return body(params or {}) if callable(body) else body

    def post(self, path, json=None, params=None):
        answer = super().post(path, json, params)
        if path in self.refuses:
            raise self.refuses[path]
        return answer


def platform(provisioner_class, bodies, answers=None):
    provisioner, api = provisioner_class(), Answers(bodies, answers)
    provisioner.api = lambda shop: api
    return provisioner, api


FULL = Discount(
    "", "ZIMA", Kind.AMOUNT, Decimal("20.50"), minimum=Decimal("100.00"), ends=date(2027, 1, 31), limit=5,
    per_customer=1,
)
BARE = Discount("", "ZIMA", Kind.PERCENT, Decimal("10.00"))

WOO = {
    "id": 22, "code": "zima", "discount_type": "percent", "amount": "10.00", "status": "publish",
    "date_expires": "2027-02-01T00:00:00", "usage_count": 2, "usage_limit": 5, "usage_limit_per_user": None,
    "individual_use": True, "free_shipping": False, "product_ids": [], "excluded_product_ids": [],
    "product_categories": [], "excluded_product_categories": [], "exclude_sale_items": False,
    "minimum_amount": "100.00", "maximum_amount": "0.00", "email_restrictions": [], "limit_usage_to_x_items": None,
}


def test_woocommerce_reading(platform_shop):
    draft = {**WOO, "id": 21, "status": "draft", "minimum_amount": "0.00", "usage_limit": None, "date_expires": None}
    provisioner, api = platform(WooCommerceProvisioner, {"coupons": [WOO, draft], "coupons/22": WOO})

    page = provisioner.read_discounts(platform_shop, query="zi", offset=30, limit=1)
    assert page.has_more is True
    assert page.discounts == (Discount(
        "22", "zima", Kind.PERCENT, Decimal("10.00"), minimum=Decimal("100.00"), ends=date(2027, 1, 31), limit=5, used=2,
    ),)
    assert api.calls[0] == ("coupons", {
        "status": "any", "orderby": "date", "order": "desc", "offset": 30, "per_page": 2, "search": "zi",
    })
    page = provisioner.read_discounts(platform_shop, query="", offset=0, limit=100)
    assert api.calls[1][1]["per_page"] == 100 and "search" not in api.calls[1][1]
    off = page.discounts[1]
    assert (off.active, off.minimum, off.limit, off.ends) == (False, None, None, None)
    assert provisioner.read_discount(platform_shop, "22") == page.discounts[0]


def test_woocommerce_takes_one_in_the_bin_for_gone(platform_shop):
    provisioner, _ = platform(WooCommerceProvisioner, {"coupons/22": {**WOO, "status": "trash"}})
    for id in ("22", "23"):
        with pytest.raises(NotInShop):
            provisioner.read_discount(platform_shop, id)


@pytest.mark.parametrize("fields", [
    {"discount_type": "fixed_product"}, {"free_shipping": True}, {"product_ids": [3]}, {"excluded_product_ids": [3]},
    {"product_categories": [3]}, {"excluded_product_categories": [3]}, {"exclude_sale_items": True},
    {"email_restrictions": ["*@example.com"]}, {"limit_usage_to_x_items": 1}, {"maximum_amount": "500.00"},
    {"amount": "0.00"},
])
def test_woocommerce_advanced(platform_shop, fields):
    provisioner, _ = platform(WooCommerceProvisioner, {"coupons/22": {**WOO, **fields}})
    assert provisioner.read_discount(platform_shop, "22").advanced is True


def test_woocommerce_saving(platform_shop):
    provisioner, api = platform(WooCommerceProvisioner, {}, {"coupons": {"id": 30}})

    assert provisioner.create_discount(platform_shop, FULL) == "30"
    provisioner.create_discount(platform_shop, BARE)
    provisioner.update_discount(platform_shop, Discount("22", "zima", Kind.PERCENT, Decimal(5)),
                                Discount("22", "lato", Kind.PERCENT, Decimal(5), active=False), ("code", "active", "ends"))
    provisioner.delete_discount(platform_shop, Discount("22", "zima", Kind.PERCENT, Decimal(5)))
    assert api.writes == [
        ("POST", "coupons", {
            "code": "ZIMA", "discount_type": "fixed_cart", "amount": "20.50", "minimum_amount": "100.00",
            # The whole of the last day.
            "date_expires": "2027-02-01T00:00:00", "usage_limit": 5, "usage_limit_per_user": 1, "status": "publish",
            "individual_use": True,
        }),
        ("POST", "coupons", {
            "code": "ZIMA", "discount_type": "percent", "amount": "10.00", "minimum_amount": "", "date_expires": "",
            "usage_limit": 0, "usage_limit_per_user": 0, "status": "publish", "individual_use": True,
        }),
        ("PUT", "coupons/22", {"code": "lato", "date_expires": "", "status": "draft"}),
        ("DELETE", "coupons/22", None),
    ]


PRESTA = {
    "id": 9, "id_customer": 0, "date_from": "2026-11-22 00:00:00", "date_to": "2027-01-31 23:59:59", "quantity": 3,
    "total_quantity": None, "quantity_per_user": 1, "partial_use": "0", "code": "ZIMA", "minimum_amount": "100.000000",
    "minimum_amount_tax": "1", "minimum_amount_currency": 1, "minimum_amount_shipping": "0",
    "minimum_product_quantity": 0, "country_restriction": "0", "carrier_restriction": "0", "group_restriction": "0",
    "cart_rule_restriction": "1", "product_restriction": "0", "shop_restriction": "0", "free_shipping": "0",
    "reduction_percent": "0.00", "reduction_amount": "20.500000", "reduction_tax": "1", "reduction_currency": 1,
    "reduction_product": 0, "reduction_exclude_special": "0", "gift_product": 0, "active": "1", "name": "ZIMA",
}
PRESTA_SETTINGS = {"configurations": [
    {"name": "PS_LANG_DEFAULT", "value": "1"}, {"name": "PS_CURRENCY_DEFAULT", "value": "2"},
]}


def presta(*rows, used=()):
    return platform(PrestaShopProvisioner, {
        **{"cart_rules": {"cart_rules": list(rows)} if rows else []},
        "order_cart_rules": {"order_cart_rules": [{"id": id, "id_cart_rule": rule} for id, rule in used]} if used else [],
        "configurations": PRESTA_SETTINGS,
    }, {"cart_rules": {"cart_rule": {"id": "12"}}})


def test_prestashop_reading(platform_shop):
    free = {**PRESTA, "id": 8, "quantity": 999_998, "quantity_per_user": 1_000_000, "date_to": "2099-12-31 23:59:59",
            "minimum_amount": "0.000000", "reduction_amount": "0.000000", "reduction_percent": "10.00", "active": "0"}
    provisioner, api = presta(PRESTA, free, used=[(1, 9), (2, "9"), (3, 8)])

    page = provisioner.read_discounts(platform_shop, query="zi", offset=30, limit=30)
    assert page.discounts[0] == Discount(
        "9", "ZIMA", Kind.AMOUNT, Decimal("20.50"), minimum=Decimal("100.00"), starts=date(2026, 11, 22),
        ends=date(2027, 1, 31), limit=5, per_customer=1, used=2,
    )
    # The shop counts down also from what stands for no limit.
    assert page.discounts[1] == Discount(
        "8", "ZIMA", Kind.PERCENT, Decimal("10.00"), starts=date(2026, 11, 22), used=1, active=False,
    )
    assert api.calls[0] == ("cart_rules", {
        "display": "full", "filter[code]": "%[zi]%", "sort": "[id_DESC]", "limit": "30,31",
    })
    assert api.calls[1][1]["filter[id_cart_rule]"] == "[9|8]"
    provisioner.read_discounts(platform_shop, query="", offset=0, limit=30)
    assert api.calls[2][1]["filter[code]"] == "%[_]%"


def test_prestashop_empty_and_missing(platform_shop):
    provisioner, _ = presta()
    assert provisioner.read_discounts(platform_shop, query="", offset=0, limit=30).discounts == ()
    with pytest.raises(NotInShop):
        provisioner.read_discount(platform_shop, "9")
    # A rule that works by itself.
    with pytest.raises(NotInShop):
        presta({**PRESTA, "code": ""})[0].read_discount(platform_shop, "9")


@pytest.mark.parametrize("fields, ends, limit, per_customer", [
    ({"date_to": "0000-00-00 00:00:00"}, None, 3, 1), ({"date_to": None}, None, 3, 1),
    # Midnight ends the day before.
    ({"date_to": "2027-01-31 00:00:00"}, date(2027, 1, 30), 3, 1),
    ({"quantity": None, "quantity_per_user": None}, date(2027, 1, 31), None, None),
    ({"quantity": 0}, date(2027, 1, 31), 0, 1),
])
def test_prestashop_limits(platform_shop, fields, ends, limit, per_customer):
    discount = presta({**PRESTA, **fields})[0].read_discount(platform_shop, "9")
    assert (discount.ends, discount.limit, discount.per_customer) == (ends, limit, per_customer)
    assert discount.advanced is False


@pytest.mark.parametrize("fields", [
    {"id_customer": 4}, {"country_restriction": "1"}, {"carrier_restriction": "1"}, {"group_restriction": "1"},
    {"product_restriction": "1"}, {"shop_restriction": "1"}, {"free_shipping": "1"}, {"reduction_product": -2},
    {"reduction_exclude_special": "1"}, {"gift_product": 7}, {"minimum_product_quantity": 2}, {"reduction_tax": "0"},
    {"minimum_amount_tax": "0"}, {"minimum_amount_shipping": "1"}, {"reduction_percent": "5.00"},
    {"reduction_amount": "0.000000"},
])
def test_prestashop_advanced(platform_shop, fields):
    assert presta({**PRESTA, **fields})[0].read_discount(platform_shop, "9").advanced is True


def test_prestashop_adding(platform_shop):
    provisioner, api = presta()
    assert provisioner.create_discount(platform_shop, FULL) == "12"
    provisioner.create_discount(platform_shop, BARE)

    (method, resource, body), (_, _, bare) = api.writes
    yesterday = day(-1).isoformat()
    assert (method, resource) == ("POST", "cart_rules")
    assert body["cart_rule"] == {
        "code": "ZIMA", "reduction_percent": 0, "reduction_amount": Decimal("20.50"), "reduction_tax": 1,
        "reduction_currency": "2", "minimum_amount": Decimal("100.00"), "minimum_amount_tax": 1,
        "minimum_amount_currency": "2", "minimum_amount_shipping": 0, "date_to": "2027-01-31 23:59:59", "quantity": 5,
        "quantity_per_user": 1, "active": 1, "name": {"1": "ZIMA"}, "date_from": f"{yesterday} 00:00:00",
        "cart_rule_restriction": 1, "partial_use": 0, "priority": 1, "highlight": 0,
    }
    bare = bare["cart_rule"]
    assert (bare["reduction_percent"], bare["reduction_amount"], bare["minimum_amount"]) == (Decimal("10.00"), 0, 0)
    assert (bare["quantity"], bare["quantity_per_user"], bare["date_to"]) == (1_000_000, 1_000_000, "2099-12-31 23:59:59")


def test_prestashop_changing(platform_shop):
    provisioner, api = presta(PRESTA, used=[(1, 9), (2, 9)])
    discount = provisioner.read_discount(platform_shop, "9")
    changed = discounts.replace(discount, code="LATO", kind=Kind.PERCENT, limit=6)
    provisioner.update_discount(platform_shop, discount, changed, ("code", "kind", "limit"))
    # Fewer than were used.
    provisioner.update_discount(platform_shop, discount, discounts.replace(discount, limit=1), ("limit",))
    provisioner.delete_discount(platform_shop, discount)

    assert api.writes == [
        ("PATCH", "cart_rules/9", {"cart_rule": {
            "id": 9, "code": "LATO", "reduction_percent": Decimal("20.50"), "reduction_amount": 0, "reduction_tax": 1,
            "reduction_currency": "2", "quantity": 4, "name": {"1": "LATO"},
        }}),
        ("PATCH", "cart_rules/9", {"cart_rule": {"id": 9, "quantity": 0}}),
        ("DELETE", "cart_rules/9", None),
    ]


def test_prestashop_keeps_a_name_given_in_the_panel(platform_shop):
    provisioner, api = presta({**PRESTA, "name": "Zimowa wyprzedaż"})
    discount = provisioner.read_discount(platform_shop, "9")
    provisioner.update_discount(platform_shop, discount, discounts.replace(discount, code="LATO"), ("code",))
    assert api.writes[0][2] == {"cart_rule": {"id": 9, "code": "LATO"}}


CART_100 = {
    "condition_type": "Magento\\SalesRule\\Model\\Rule\\Condition\\Combine", "aggregator_type": "all", "operator": None,
    "value": "1", "conditions": [{
        "condition_type": "Magento\\SalesRule\\Model\\Rule\\Condition\\Address", "operator": ">=",
        "attribute_name": "base_subtotal_total_incl_tax", "value": "100",
    }],
}
RULE = {
    "rule_id": 12, "name": "ZIMA", "website_ids": [1], "customer_group_ids": [0, 1, 2, 3], "from_date": "2026-11-23",
    "to_date": "2027-01-31", "uses_per_customer": 1, "is_active": True, "condition": CART_100,
    "action_condition": {"condition_type": "Magento\\SalesRule\\Model\\Rule\\Condition\\Product\\Combine",
                         "aggregator_type": "all", "operator": None, "value": True},
    "simple_action": "cart_fixed", "discount_amount": 20.5, "discount_step": 0, "apply_to_shipping": False,
    "coupon_type": "SPECIFIC_COUPON", "use_auto_generation": False, "uses_per_coupon": 5, "simple_free_shipping": "0",
}
COUPON = {"coupon_id": 4, "rule_id": 12, "code": "ZIMA", "usage_limit": 5, "times_used": 2, "is_primary": True, "type": 0}


def magento(rule=RULE, **bodies):
    return platform(MagentoProvisioner, {
        "salesRules/12": rule, "salesRules/search": {"items": [rule]},
        "coupons/search": {"items": [COUPON], "total_count": 31},
        "customerGroups/search": {"items": [{"id": id} for id in range(4)]}, **bodies,
    }, {"salesRules": {"rule_id": 15}})


def test_magento_reading(platform_shop):
    provisioner, api = magento()
    page = provisioner.read_discounts(platform_shop, query="zi", offset=0, limit=30)

    assert page.has_more is True
    assert page.discounts == (Discount(
        "12", "ZIMA", Kind.AMOUNT, Decimal("20.50"), minimum=Decimal("100.00"), starts=date(2026, 11, 23),
        ends=date(2027, 1, 31), limit=5, per_customer=1, used=2,
    ),)
    assert "%zi%" in api.calls[0][1].values()
    assert "12" in api.calls[1][1].values()
    assert provisioner.read_discount(platform_shop, "12") == page.discounts[0]


def test_magento_without_limits(platform_shop):
    bare = {**RULE, "uses_per_coupon": 0, "uses_per_customer": 0, "condition": {**CART_100, "conditions": []}}
    del bare["to_date"], bare["from_date"]
    discount = magento(bare)[0].read_discount(platform_shop, "12")
    assert (discount.minimum, discount.starts, discount.ends, discount.limit, discount.per_customer) == (None,) * 5
    assert discount.advanced is False


def test_magento_rules_without_a_code_of_their_own(platform_shop):
    empty = {"items": [], "total_count": 0}
    assert magento(**{"coupons/search": empty})[0].read_discounts(
        platform_shop, query="", offset=0, limit=30,
    ).discounts == ()
    with pytest.raises(NotInShop):
        magento(**{"coupons/search": empty})[0].read_discount(platform_shop, "12")
    with pytest.raises(NotInShop):
        magento({**RULE, "coupon_type": "NO_COUPON"})[0].read_discount(platform_shop, "12")


@pytest.mark.parametrize("fields", [
    {"simple_action": "by_fixed"}, {"discount_amount": 0}, {"simple_free_shipping": "1"}, {"apply_to_shipping": True},
    {"discount_qty": 2}, {"customer_group_ids": [1]},
    {"action_condition": {**RULE["action_condition"], "conditions": [{"attribute_name": "sku"}]}},
    {"condition": {**CART_100, "aggregator_type": "any"}},
    {"condition": {**CART_100, "conditions": CART_100["conditions"] * 2}},
    {"condition": {**CART_100, "conditions": [{**CART_100["conditions"][0], "operator": ">"}]}},
    {"condition": {**CART_100, "conditions": [{**CART_100["conditions"][0], "attribute_name": "weight"}]}},
])
def test_magento_advanced(platform_shop, fields):
    assert magento({**RULE, **fields})[0].read_discount(platform_shop, "12").advanced is True


def test_magento_adding(platform_shop):
    provisioner, api = magento()
    assert provisioner.create_discount(platform_shop, FULL) == "15"

    (_, _, rule), coupon = api.writes
    rule = rule["rule"]
    assert coupon == ("POST", "coupons", {"coupon": {"rule_id": 15, "code": "ZIMA", "is_primary": True, "type": 0}})
    assert (rule["simple_action"], rule["discount_amount"], rule["to_date"]) == ("cart_fixed", 20.5, "2027-01-31")
    assert (rule["uses_per_coupon"], rule["uses_per_customer"], rule["is_active"]) == (5, 1, True)
    assert (rule["customer_group_ids"], rule["coupon_type"]) == ([0, 1, 2, 3], "SPECIFIC_COUPON")
    assert rule["condition"]["conditions"][0]["value"] == "100.00"


def test_magento_drops_the_rule_when_the_code_is_refused(platform_shop):
    provisioner, api = magento()
    api.refuses = {"coupons": ShopApiError("Sklep zwrócił błąd: zajęty")}
    with pytest.raises(ShopApiError):
        provisioner.create_discount(platform_shop, BARE)
    assert api.writes[-1] == ("DELETE", "salesRules/15", None)


def test_magento_changing(platform_shop):
    provisioner, api = magento()
    discount = provisioner.read_discount(platform_shop, "12")
    changed = discounts.replace(discount, code="LATO", minimum=None, ends=None, limit=None)
    provisioner.update_discount(platform_shop, discount, changed, ("code", "minimum", "ends", "limit"))
    provisioner.delete_discount(platform_shop, discount)

    coupon, rule, deletion = api.writes
    assert coupon == ("PUT", "coupons/4", {"coupon": {**COUPON, "code": "LATO"}})
    saved = rule[2]["rule"]
    assert (saved["name"], saved["to_date"], saved["uses_per_coupon"]) == ("LATO", "", 0)
    assert saved["condition"]["conditions"] == []
    # The rest as it was.
    assert (saved["from_date"], saved["simple_action"], saved["uses_per_customer"]) == ("2026-11-23", "cart_fixed", 1)
    assert deletion == ("DELETE", "salesRules/12", None)


def test_an_unexpected_answer_is_the_shop_s_error(platform_shop, monkeypatch):
    monkeypatch.setattr(WooCommerceProvisioner, "read_discount", lambda *args: {}["id"])
    monkeypatch.setattr("shops.provisioning.get_provisioner", lambda platform: WooCommerceProvisioner())
    with pytest.raises(ShopApiError):
        discounts.read(platform_shop, "1")
