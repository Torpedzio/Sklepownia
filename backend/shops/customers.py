"""
The shop's customers and their data requests (GDPR: access, portability, rectification, erasure), read from the shop
each time and never stored by the platform. A customer is an account ("12") or whoever made an order without one
("order-34", so no e-mail address gets into an URL).
"""

from dataclasses import dataclass, replace
from datetime import datetime
from decimal import Decimal

from . import history
from .models import ShopEvent, ShopOrder
from .orders import Address, customer_label
from .products import _call
from .remote import NotInShop

PAGE = 30
# The most orders of one customer that are read, from the newest.
MAX_ORDERS = 100
GUEST_PREFIX = "order-"
# An order in one of these is still being served: its customer's account can't go.
OPEN_STATUSES = (ShopOrder.Status.NEW, ShopOrder.Status.PROCESSING)
# What counts as bought.
BOUGHT_STATUSES = (ShopOrder.Status.PROCESSING, ShopOrder.Status.COMPLETED)

# What the app changes in an account, with the history's names for them.
FIELDS = {"first_name": "Imię", "last_name": "Nazwisko", "email": "E-mail", "newsletter": "Newsletter"}


@dataclass(frozen=True)
class Customer:
    external_id: str
    name: str
    email: str
    # None for a guest.
    registered_at: datetime | None = None

    @property
    def guest(self):
        return self.external_id.startswith(GUEST_PREFIX)


@dataclass(frozen=True)
class CustomerOrder:
    external_id: str
    number: str
    status: str
    total: Decimal
    currency: str
    placed_at: datetime


@dataclass(frozen=True)
class CustomerDetail(Customer):
    first_name: str = ""
    last_name: str = ""
    phone: str = ""
    addresses: tuple[Address, ...] = ()
    # Agreed to the newsletter; None where the platform doesn't keep it (WooCommerce, and guests).
    newsletter: bool | None = None
    # Anything else the account has, for the copy of the data: (what it is, its value).
    other: tuple[tuple[str, str], ...] = ()
    # The account's and those made with its address without signing in, newest first, at most MAX_ORDERS.
    orders: tuple[CustomerOrder, ...] = ()
    more_orders: bool = False


@dataclass(frozen=True)
class CustomerPage:
    customers: tuple[Customer, ...]
    has_more: bool


@dataclass(frozen=True)
class Review:
    id: str
    product: str
    rating: int | None
    text: str
    created_at: datetime


class NoAccount(Exception):
    """A guest: there's nothing but the orders."""


class NewsletterUnknown(Exception):
    """The platform doesn't keep the consent."""


class EmailTaken(Exception):
    """By another account."""


class OrdersOpen(Exception):
    def __init__(self, numbers):
        super().__init__(numbers)
        self.numbers = numbers


def listing(shop, *, query="", page=1):
    """CustomerPage of the accounts, newest first; a whole e-mail address also finds a guest."""
    from .provisioning import get_provisioner

    provisioner = get_provisioner(shop.platform)
    query = " ".join(query.split())
    result = _call(
        "the customer list", shop, provisioner.read_customers, shop,
        query=query, offset=(page - 1) * PAGE, limit=PAGE,
    )
    if "@" in query and page == 1 and not any(same_email(row.email, query) for row in result.customers):
        guest = _call("a guest", shop, provisioner.find_guest, shop, query)
        if guest is not None:
            result = replace(result, customers=(guest, *result.customers))
    return result


def read(shop, external_id):
    """CustomerDetail; with a guest's id, the account with the order's e-mail address when there is one."""
    from .provisioning import get_provisioner

    return _call("a customer", shop, get_provisioner(shop.platform).read_customer, shop, external_id)


def change(shop, external_id, changes, actor):
    """Saves `changes` ({field in FIELDS: value}), only what differs from the shop; the customer read again."""
    from .provisioning import get_provisioner

    customer = _account(shop, external_id)
    changes = {field: value for field, value in changes.items() if value != getattr(customer, field)}
    if not changes:
        return customer
    if "newsletter" in changes and customer.newsletter is None:
        raise NewsletterUnknown()
    provisioner = get_provisioner(shop.platform)
    # Asked first: the shops refuse it each in its own words, WooCommerce as a wrong address.
    if "email" in changes and not same_email(changes["email"], customer.email):
        found = _call(
            "the customer list", shop, provisioner.read_customers, shop, query=changes["email"], offset=0, limit=PAGE,
        )
        if any(same_email(other.email, changes["email"]) for other in found.customers):
            raise EmailTaken()
    _call("a customer change", shop, provisioner.update_customer, shop, customer, changes)
    history.record(
        shop, ShopEvent.Kind.CUSTOMER_UPDATED, actor, name=label(customer),
        fields=[name for field, name in FIELDS.items() if field in changes],
    )
    return read(shop, external_id)


def remove(shop, external_id, actor):
    """
    Deletes the account with its saved addresses. The orders stay, as the seller has to keep them (GDPR art. 17(3));
    raises OrdersOpen while one is being served.
    """
    from .provisioning import get_provisioner

    customer = _account(shop, external_id)
    open_orders = [order.number for order in customer.orders if order.status in OPEN_STATUSES]
    if open_orders:
        raise OrdersOpen(open_orders)
    _call("a customer deletion", shop, get_provisioner(shop.platform).delete_customer, shop, customer)
    history.record(shop, ShopEvent.Kind.CUSTOMER_DELETED, actor, name=label(customer))


def reviews(shop, customer):
    from .provisioning import get_provisioner

    return _call("the reviews", shop, get_provisioner(shop.platform).read_customer_reviews, shop, customer)


def label(customer):
    """For the history, which outlives the customer's data: "Anna N."."""
    if customer.first_name or customer.last_name:
        return customer_label(customer.first_name, customer.last_name)
    first, _, last = customer.name.partition(" ")
    return customer_label(first, last) or "Klient bez nazwiska"


def spent(customer, currency):
    return sum(
        (order.total for order in customer.orders if order.status in BOUGHT_STATUSES and order.currency == currency),
        Decimal("0.00"),
    )


def same_email(first, second):
    return (first or "").strip().casefold() == (second or "").strip().casefold()


def guest_order_id(external_id):
    """The order's id in a guest's id; None for an account's."""
    return external_id.removeprefix(GUEST_PREFIX) if external_id.startswith(GUEST_PREFIX) else None


def newest(orders):
    """(The newest MAX_ORDERS without repeats, whether there are more)."""
    unique = {order.external_id: order for order in orders}
    ordered = sorted(unique.values(), key=lambda order: (order.placed_at, int(order.external_id)), reverse=True)
    return tuple(ordered[:MAX_ORDERS]), len(ordered) > MAX_ORDERS


def unique_addresses(*addresses):
    return tuple(dict.fromkeys(address for address in addresses if address is not None))


def guest(order, orders, more_orders):
    """CustomerDetail of whoever made `order` (an OrderDetail) without an account."""
    if not order.email:
        raise NotInShop("Zamówienie nie ma adresu e-mail klienta.")
    first, _, last = order.customer_name.partition(" ")
    return CustomerDetail(
        external_id=f"{GUEST_PREFIX}{order.external_id}", name=order.customer_name, email=order.email,
        first_name=first, last_name=last, phone=order.phone,
        addresses=unique_addresses(order.billing, order.shipping), orders=orders, more_orders=more_orders,
    )


def _account(shop, external_id):
    customer = read(shop, external_id)
    if customer.guest:
        raise NoAccount()
    return customer
