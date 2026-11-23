"""PrestaShop discount codes ("cart rules" with a code) through its webservice, mixed into PrestaShopProvisioner."""

from datetime import datetime, time, timedelta
from decimal import Decimal

from django.utils import timezone

from ..discounts import Discount, DiscountPage, Kind
from ..products import gross, page_of
from ..remote import NotInShop
from ..remote.prestashop import Translated
from .prestashop_products import _ids, _rows, _text

# A saved rule always has a number of uses and an end; the webservice takes an empty number for none left. These stand
# for no limit, and anything from the second one up is read so.
UNLIMITED = 1_000_000
UNLIMITED_FROM = 500_000
NO_END = "2099-12-31 23:59:59"
# A rule's dates that aren't there.
NO_DATE = "0000-00-00 00:00:00"
# Set in the panel, any of them makes a code do something else.
CONDITIONS = (
    "id_customer", "country_restriction", "carrier_restriction", "group_restriction", "product_restriction",
    "shop_restriction", "free_shipping", "reduction_product", "reduction_exclude_special", "gift_product",
    "minimum_product_quantity",
)
# Any one character and what's around it: rules without a code work by themselves and aren't codes.
ANY_CODE = "%[_]%"


class PrestaShopDiscounts:
    def read_discounts(self, shop, *, query, offset, limit):
        api = self.api(shop)
        rows, has_more = page_of(_rows(api.get("cart_rules", {
            "display": "full", "filter[code]": f"%[{query}]%" if query else ANY_CODE, "sort": "[id_DESC]",
            "limit": f"{offset},{limit + 1}",
        }), "cart_rules"), limit)
        used = _used(api, [row["id"] for row in rows])
        return DiscountPage(discounts=tuple(_discount(row, used) for row in rows), has_more=has_more)

    def read_discount(self, shop, external_id):
        api = self.api(shop)
        # A list, not cart_rules/{id}: only lists keep the fields that are 0.
        rows = _rows(api.get("cart_rules", {"display": "full", "filter[id]": _ids([external_id])}), "cart_rules")
        if not rows or not rows[0].get("code"):
            raise NotInShop("Nie ma takiego kodu w sklepie.")
        return _discount(rows[0], _used(api, [rows[0]["id"]]))

    def create_discount(self, shop, discount):
        api = self.api(shop)
        settings = _defaults(api)
        # Since yesterday: the shop's clock may be behind.
        begins = datetime.combine(timezone.localdate() - timedelta(days=1), time())
        return str(api.send_xml("POST", "cart_rules", "cart_rule", {
            **_fields(discount, vars(discount), settings),
            "name": Translated({settings["PS_LANG_DEFAULT"]: discount.code}),
            "date_from": begins.isoformat(" "),
            # Alone in a cart (of the rules restricted the same way) and gone once used, also when the cart was
            # smaller: else the shop makes the customer a new code for the rest.
            "cart_rule_restriction": 1, "partial_use": 0, "priority": 1, "highlight": 0,
        })["cart_rule"]["id"])

    def update_discount(self, shop, discount, changed, fields):
        api = self.api(shop)
        settings = _defaults(api)
        values = _fields(changed, fields, settings)
        if "code" in fields:
            # What the customer sees in the cart; another one given in the panel stays.
            row = _rows(api.get("cart_rules", {
                "display": "[id,name]", "filter[id]": _ids([discount.external_id]),
            }), "cart_rules")[0]
            if _text(row.get("name")) == discount.code:
                values["name"] = Translated({settings["PS_LANG_DEFAULT"]: changed.code})
        api.send_xml(
            "PATCH", f"cart_rules/{int(discount.external_id)}", "cart_rule",
            {"id": int(discount.external_id), **values},
        )

    def delete_discount(self, shop, discount):
        self.api(shop).delete(f"cart_rules/{int(discount.external_id)}")


def _fields(discount, names, settings):
    currency = settings["PS_CURRENCY_DEFAULT"]
    percent = discount.kind == Kind.PERCENT
    values = {
        "code": {"code": discount.code},
        "amount": {
            "reduction_percent": discount.amount if percent else 0,
            "reduction_amount": 0 if percent else discount.amount, "reduction_tax": 1, "reduction_currency": currency,
        },
        "minimum": {
            "minimum_amount": discount.minimum or 0, "minimum_amount_tax": 1, "minimum_amount_currency": currency,
            "minimum_amount_shipping": 0,
        },
        "ends": {"date_to": f"{discount.ends.isoformat()} 23:59:59" if discount.ends else NO_END},
        # The shop counts the uses left.
        "limit": {
            "quantity": UNLIMITED if discount.limit is None else max(discount.limit - discount.used, 0),
        },
        "per_customer": {"quantity_per_user": discount.per_customer or UNLIMITED},
        "active": {"active": int(discount.active)},
    }
    saved = {}
    for name in values:
        if name in names or (name == "amount" and "kind" in names):
            saved.update(values[name])
    return saved


def _discount(row, used):
    percent = Decimal(str(row.get("reduction_percent") or 0))
    reduction, minimum = gross(row.get("reduction_amount")), gross(row.get("minimum_amount"))
    if percent and not reduction:
        kind, amount = Kind.PERCENT, gross(percent)
    elif reduction and not percent:
        kind, amount = Kind.AMOUNT, reduction
    else:
        kind, amount = Kind.OTHER, None
    used = used.get(str(row["id"]), 0)
    left, per_customer = row.get("quantity"), row.get("quantity_per_user")
    return Discount(
        external_id=str(row["id"]), code=row["code"], kind=kind, amount=amount, minimum=minimum or None,
        starts=_day(row.get("date_from")), ends=_end(row.get("date_to")),
        limit=None if _unlimited(left) else int(left) + used,
        per_customer=None if _unlimited(per_customer) else int(per_customer),
        used=used, active=_set(row.get("active")),
        advanced=kind == Kind.OTHER or any(_set(row.get(name)) for name in CONDITIONS)
        # Net amounts, or a cart counted with delivery.
        or (kind == Kind.AMOUNT and not _set(row.get("reduction_tax")))
        or (bool(minimum) and (
            not _set(row.get("minimum_amount_tax")) or _set(row.get("minimum_amount_shipping"))
        )),
    )


def _used(api, ids):
    """{id: orders made with it}."""
    if not ids:
        return {}
    counts = {}
    for row in _rows(api.get("order_cart_rules", {
        "display": "[id,id_cart_rule]", "filter[id_cart_rule]": _ids(ids),
    }), "order_cart_rules"):
        id = str(row["id_cart_rule"])
        counts[id] = counts.get(id, 0) + 1
    return counts


def _defaults(api):
    return {row["name"]: str(row["value"]) for row in _rows(api.get("configurations", {
        "filter[name]": "[PS_LANG_DEFAULT|PS_CURRENCY_DEFAULT]", "display": "[name,value]",
    }), "configurations")}


def _set(value):
    """Yes-or-no fields and ids come as numbers or text."""
    return str(value or "0") != "0"


def _unlimited(number):
    return number in (None, "") or int(number) >= UNLIMITED_FROM


def _day(value):
    return datetime.fromisoformat(value).date() if value and value != NO_DATE else None


def _end(value):
    if not value or value == NO_DATE or value >= NO_END[:4]:
        return None
    # Midnight ends the day before.
    return (datetime.fromisoformat(value) - timedelta(seconds=1)).date()
