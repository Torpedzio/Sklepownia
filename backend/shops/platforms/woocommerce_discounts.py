"""WooCommerce discount codes ("coupons") through its REST API (wc/v3), mixed into WooCommerceProvisioner."""

import html
from datetime import datetime, time, timedelta

from ..discounts import Discount, DiscountPage, Kind
from ..products import gross, page_of
from ..remote import NotInShop

TYPES = {"percent": Kind.PERCENT, "fixed_cart": Kind.AMOUNT}
TYPE_OF = {kind: type for type, kind in TYPES.items()}
ON = "publish"
OFF = "draft"
DELETED = "trash"
# Set in the panel, any of them makes a code do something else.
CONDITIONS = (
    "free_shipping", "product_ids", "excluded_product_ids", "product_categories", "excluded_product_categories",
    "exclude_sale_items", "email_restrictions", "limit_usage_to_x_items",
)


class WooCommerceDiscounts:
    def read_discounts(self, shop, *, query, offset, limit):
        params = {
            "status": "any", "orderby": "date", "order": "desc", "offset": offset, "per_page": min(limit + 1, 100),
        }
        rows = self.api(shop).get("coupons", {**params, "search": query} if query else params)
        rows, has_more = page_of(rows, limit)
        return DiscountPage(discounts=tuple(_discount(row) for row in rows), has_more=has_more)

    def read_discount(self, shop, external_id):
        row = self.api(shop).get(f"coupons/{int(external_id)}")
        if row.get("status") == DELETED:
            raise NotInShop("Nie ma takiego kodu w sklepie.")
        return _discount(row)

    def create_discount(self, shop, discount):
        fields = _fields(discount, vars(discount))
        # Alone in a cart, like in the other platforms.
        return str(self.api(shop).post("coupons", json={**fields, "individual_use": True})["id"])

    def update_discount(self, shop, discount, changed, fields):
        self.api(shop).put(f"coupons/{int(discount.external_id)}", json=_fields(changed, fields))

    def delete_discount(self, shop, discount):
        self.api(shop).delete(f"coupons/{int(discount.external_id)}", {"force": "true"})


def _fields(discount, names):
    values = {
        "code": ("code", discount.code),
        "kind": ("discount_type", TYPE_OF.get(discount.kind)),
        "amount": ("amount", str(discount.amount)),
        "minimum": ("minimum_amount", str(discount.minimum or "")),
        # Expires when the given moment comes, in the shop's time. Only an empty text clears it, not null.
        "ends": (
            "date_expires",
            datetime.combine(discount.ends + timedelta(days=1), time()).isoformat() if discount.ends else "",
        ),
        "limit": ("usage_limit", discount.limit or 0),
        "per_customer": ("usage_limit_per_user", discount.per_customer or 0),
        "active": ("status", ON if discount.active else OFF),
    }
    return dict(values[name] for name in values if name in names)


def _discount(row):
    kind = TYPES.get(row["discount_type"], Kind.OTHER)
    amount, minimum, maximum = (gross(row.get(name)) for name in ("amount", "minimum_amount", "maximum_amount"))
    if not amount:
        kind = Kind.OTHER
    expires = row.get("date_expires")
    return Discount(
        external_id=str(row["id"]), code=html.unescape(row["code"]), kind=kind,
        amount=None if kind == Kind.OTHER else amount, minimum=minimum or None,
        ends=(datetime.fromisoformat(expires) - timedelta(seconds=1)).date() if expires else None,
        limit=row.get("usage_limit") or None, per_customer=row.get("usage_limit_per_user") or None,
        used=int(row.get("usage_count") or 0), active=row["status"] == ON,
        advanced=kind == Kind.OTHER or bool(maximum) or any(row.get(name) for name in CONDITIONS),
    )
