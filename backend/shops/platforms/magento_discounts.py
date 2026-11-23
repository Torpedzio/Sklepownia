"""
Magento discount codes through its REST API, mixed into MagentoProvisioner: a cart price rule with one code of its own
("coupon"). Rules without one, or with generated lists of them, aren't shown.
"""

from datetime import date

from ..discounts import Discount, DiscountPage, Kind
from ..products import gross
from ..remote import NotInShop, ShopApiError
from .magento_products import MAIN_WEBSITE, Criteria

ACTIONS = {"by_percent": Kind.PERCENT, "cart_fixed": Kind.AMOUNT}
ACTION_OF = {kind: action for action, kind in ACTIONS.items()}
OWN_CODE = "SPECIFIC_COUPON"
CONDITIONS = "Magento\\SalesRule\\Model\\Rule\\Condition\\Combine"
CART_CONDITION = "Magento\\SalesRule\\Model\\Rule\\Condition\\Address"
# The cart's products, gross.
CART_VALUE = "base_subtotal_total_incl_tax"
# Shopping without an account, and with one: a rule that leaves any out isn't for everyone.
MAIN_GROUPS = {0, 1}
MAX_GROUPS = 100


class MagentoDiscounts:
    def read_discounts(self, shop, *, query, offset, limit):
        api = self.api(shop)
        criteria = Criteria().where("is_primary", 1).sort("coupon_id", "DESC")
        if query:
            criteria.where("code", f"%{query}%", "like")
        # Pages of the list are whole pages of Magento's.
        body = api.get("coupons/search", criteria.page(limit, offset // limit + 1).params)
        coupons = body.get("items") or []
        rules = {}
        if coupons:
            ids = ",".join(str(coupon["rule_id"]) for coupon in coupons)
            found = api.get("salesRules/search", Criteria().where("rule_id", ids, "in").page(limit, 1).params)
            rules = {rule["rule_id"]: rule for rule in found.get("items") or []}
        return DiscountPage(
            discounts=tuple(
                _discount(rules[coupon["rule_id"]], coupon) for coupon in coupons if coupon["rule_id"] in rules
            ),
            has_more=int(body.get("total_count") or 0) > offset + len(coupons),
        )

    def read_discount(self, shop, external_id):
        api = self.api(shop)
        return _discount(api.get(f"salesRules/{int(external_id)}"), _coupon(api, external_id))

    def create_discount(self, shop, discount):
        api = self.api(shop)
        groups = api.get("customerGroups/search", Criteria().page(MAX_GROUPS, 1).params)["items"]
        rule = {
            "name": discount.code, "website_ids": [MAIN_WEBSITE],
            "customer_group_ids": [group["id"] for group in groups],
            "coupon_type": OWN_CODE, "use_auto_generation": False, "is_advanced": True, "sort_order": 0,
            "stop_rules_processing": False, "discount_step": 0, "apply_to_shipping": False,
            "simple_free_shipping": "0", "is_rss": False, "times_used": 0,
        }
        _fill(rule, discount, vars(discount))
        id = api.post("salesRules", json={"rule": rule})["rule_id"]
        try:
            api.post("coupons", json={"coupon": {
                "rule_id": id, "code": discount.code, "is_primary": True, "type": 0,
            }})
        except ShopApiError:
            # E.g. the code just got taken; without one the rule is of no use.
            api.delete(f"salesRules/{id}")
            raise
        return str(id)

    def update_discount(self, shop, discount, changed, fields):
        api = self.api(shop)
        id = int(discount.external_id)
        if "code" in fields:
            coupon = _coupon(api, id)
            api.put(f"coupons/{int(coupon['coupon_id'])}", json={"coupon": {**coupon, "code": changed.code}})
        # Saved whole: Magento takes what's left out of a rule as removed. The code's limits follow the rule's.
        rule = api.get(f"salesRules/{id}")
        if rule.get("name") == discount.code:
            rule["name"] = changed.code
        _fill(rule, changed, fields)
        api.put(f"salesRules/{id}", json={"rule": rule})

    def delete_discount(self, shop, discount):
        # With its code.
        self.api(shop).delete(f"salesRules/{int(discount.external_id)}")


def _fill(rule, discount, names):
    values = {
        "kind": ("simple_action", ACTION_OF.get(discount.kind)),
        "amount": ("discount_amount", float(discount.amount or 0)),
        "minimum": ("condition", _condition(discount.minimum)),
        # Only an empty text clears it; null leaves the old one.
        "ends": ("to_date", discount.ends.isoformat() if discount.ends else ""),
        "limit": ("uses_per_coupon", discount.limit or 0),
        "per_customer": ("uses_per_customer", discount.per_customer or 0),
        "active": ("is_active", discount.active),
    }
    rule.update(dict(values[name] for name in values if name in names))


def _condition(minimum):
    conditions = [] if minimum is None else [{
        "condition_type": CART_CONDITION, "attribute_name": CART_VALUE, "operator": ">=", "value": str(minimum),
    }]
    return {"condition_type": CONDITIONS, "aggregator_type": "all", "value": "1", "conditions": conditions}


def _minimum(rule):
    """(the smallest cart, whether that's all the rule asks for)."""
    root = rule.get("condition") or {}
    conditions = root.get("conditions") or []
    if not conditions:
        return None, True
    first = conditions[0]
    simple = (
        len(conditions) == 1 and root.get("aggregator_type") == "all" and str(root.get("value")) in ("1", "True")
        and first.get("condition_type") == CART_CONDITION and first.get("attribute_name") == CART_VALUE
        and first.get("operator") == ">="
    )
    return (gross(first.get("value")), True) if simple else (None, False)


def _discount(rule, coupon):
    if rule.get("coupon_type") != OWN_CODE:
        raise NotInShop("Nie ma takiego kodu w sklepie.")
    amount = gross(rule.get("discount_amount"))
    kind = ACTIONS.get(rule.get("simple_action"), Kind.OTHER) if amount else Kind.OTHER
    minimum, simple = _minimum(rule)
    return Discount(
        external_id=str(rule["rule_id"]), code=coupon["code"], kind=kind,
        amount=None if kind == Kind.OTHER else amount, minimum=minimum,
        starts=_day(rule.get("from_date")), ends=_day(rule.get("to_date")),
        limit=rule.get("uses_per_coupon") or None, per_customer=rule.get("uses_per_customer") or None,
        used=int(coupon.get("times_used") or 0), active=bool(rule.get("is_active")),
        advanced=(
            kind == Kind.OTHER or not simple or bool((rule.get("action_condition") or {}).get("conditions"))
            or bool(rule.get("apply_to_shipping")) or bool(rule.get("discount_qty"))
            or str(rule.get("simple_free_shipping") or "0") != "0"
            or not MAIN_GROUPS <= {int(id) for id in rule.get("customer_group_ids") or []}
        ),
    )


def _coupon(api, rule_id):
    found = api.get(
        "coupons/search", Criteria().where("rule_id", int(rule_id)).where("is_primary", 1).page(1, 1).params,
    ).get("items")
    if not found:
        raise NotInShop("Nie ma takiego kodu w sklepie.")
    return found[0]


def _day(value):
    return date.fromisoformat(value[:10]) if value else None
