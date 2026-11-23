"""
The shop's discount codes, read from and saved in the shop each time, never stored by the platform. The app makes the
plain ones: a percentage or an amount off the whole cart. What else a panel can put in a code makes it `advanced`:
the app shows it, switches it and deletes it, and leaves the rest to the panel.
"""

from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal

from django.utils import timezone

from . import history
from .models import ShopEvent
from .products import _call

PAGE = 30
# How many found by a text are compared with a code being taken.
COMPARED = 100
MAX_CODE = 40
# The most uses a limit may be; the shops' own numbers above mean no limit (see PrestaShop).
MAX_USES = 99_999
MAX_PERCENT = Decimal(100)

# What the app changes in a code, with the history's names for them.
FIELDS = {
    "code": "Kod", "kind": "Rodzaj zniżki", "amount": "Wysokość zniżki", "minimum": "Najmniejsza wartość koszyka",
    "ends": "Termin ważności", "limit": "Limit użyć", "per_customer": "Limit na klienta", "active": "Włączony",
}


class Kind:
    PERCENT = "percent"
    AMOUNT = "amount"
    # Only made in a panel, e.g. free delivery or a gift.
    OTHER = "other"


class State:
    ON = "on"
    OFF = "off"
    SCHEDULED = "scheduled"
    EXPIRED = "expired"
    USED_UP = "used_up"


@dataclass(frozen=True)
class Discount:
    external_id: str
    code: str
    kind: str
    # Percent or money, as `kind` says; None for another kind.
    amount: Decimal | None
    # The smallest cart (gross, without delivery) it works for; None for any.
    minimum: Decimal | None = None
    # The first and last day it works, both included; None for no limit. The app sets only the last one.
    starts: date | None = None
    ends: date | None = None
    # Uses in all and by one customer; None for no limit.
    limit: int | None = None
    per_customer: int | None = None
    used: int = 0
    active: bool = True
    # With something only the panel can set.
    advanced: bool = False

    @property
    def state(self):
        today = timezone.localdate()
        if not self.active:
            return State.OFF
        if self.ends is not None and self.ends < today:
            return State.EXPIRED
        if self.limit is not None and self.used >= self.limit:
            return State.USED_UP
        if self.starts is not None and self.starts > today:
            return State.SCHEDULED
        return State.ON


@dataclass(frozen=True)
class DiscountPage:
    discounts: tuple[Discount, ...]
    has_more: bool


class CodeTaken(Exception):
    """By another code of the shop, in any case of letters."""


class PercentTooHigh(Exception):
    pass


class EndsInPast(Exception):
    pass


class Advanced(Exception):
    """Only the panel can change that in this code."""


def listing(shop, *, query="", page=1):
    """DiscountPage, newest first; `query` looks in the codes."""
    return _read_page(shop, " ".join(query.split()), (page - 1) * PAGE, PAGE)


def read(shop, external_id):
    from .provisioning import get_provisioner

    return _call("a discount code", shop, get_provisioner(shop.platform).read_discount, shop, external_id)


def add(shop, values, actor):
    """`values` is {field in FIELDS: value}; the new code as the shop has it."""
    from .provisioning import get_provisioner

    discount = Discount(external_id="", **values)
    _check(discount, values)
    _check_free(shop, discount.code)
    external_id = _call(
        "a new discount code", shop, get_provisioner(shop.platform).create_discount, shop, discount,
    )
    history.record(shop, ShopEvent.Kind.DISCOUNT_CREATED, actor, name=discount.code)
    return read(shop, external_id)


def change(shop, external_id, changes, actor):
    """Saves `changes` ({field in FIELDS: value}), only what differs from the shop; the code read again."""
    from .provisioning import get_provisioner

    discount = read(shop, external_id)
    changes = {field: value for field, value in changes.items() if value != getattr(discount, field)}
    if not changes:
        return discount
    if discount.advanced and set(changes) != {"active"}:
        raise Advanced()
    changed = replace(discount, **changes)
    _check(changed, changes)
    # Not when only the case of letters changes; WooCommerce keeps codes in small letters anyway.
    if "code" in changes and not _same(changed.code, discount.code):
        _check_free(shop, changed.code)
    _call(
        "a discount code change", shop, get_provisioner(shop.platform).update_discount, shop, discount, changed,
        tuple(changes),
    )
    renamed = {"before": discount.code} if "code" in changes else {}
    switched = {"active": changed.active} if "active" in changes else {}
    history.record(
        shop, ShopEvent.Kind.DISCOUNT_UPDATED, actor, name=changed.code,
        fields=[name for field, name in FIELDS.items() if field in changes and field not in ("code", "active")],
        **renamed, **switched,
    )
    return read(shop, external_id)


def remove(shop, external_id, actor):
    """Orders made with it keep their discount."""
    from .provisioning import get_provisioner

    discount = read(shop, external_id)
    _call("a discount code deletion", shop, get_provisioner(shop.platform).delete_discount, shop, discount)
    history.record(shop, ShopEvent.Kind.DISCOUNT_DELETED, actor, name=discount.code)


def _read_page(shop, query, offset, limit):
    from .provisioning import get_provisioner

    return _call(
        "the discount codes", shop, get_provisioner(shop.platform).read_discounts, shop,
        query=query, offset=offset, limit=limit,
    )


def _check(discount, changed):
    """Checked here, as Magento saves even 150%."""
    if {"kind", "amount"} & set(changed) and discount.kind == Kind.PERCENT and discount.amount > MAX_PERCENT:
        raise PercentTooHigh()
    if "ends" in changed and discount.ends is not None and discount.ends < timezone.localdate():
        raise EndsInPast()


def _check_free(shop, code):
    """Asked first: WooCommerce refuses a taken one only when it's new, PrestaShop never."""
    if any(_same(other.code, code) for other in _read_page(shop, code, 0, COMPARED).discounts):
        raise CodeTaken()


def _same(one, other):
    return one.casefold() == other.casefold()
