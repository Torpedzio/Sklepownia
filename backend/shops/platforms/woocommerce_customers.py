"""WooCommerce customers through its REST API (wc/v3), mixed into WooCommerceProvisioner."""

import html
import re
from datetime import UTC, datetime

from ..customers import (
    GUEST_PREFIX, MAX_ORDERS, Customer, CustomerDetail, CustomerOrder, CustomerPage, Review, guest, guest_order_id,
    newest, same_email, unique_addresses,
)
from ..orders import Status, amount, full_name
from ..products import page_of
from ..remote import NotInShop

# The API gives any user of the shop by id; the rest (e.g. the administrator) aren't customers.
CUSTOMER = "customer"
NEWEST = {"orderby": "registered_date", "order": "desc", "role": CUSTOMER}
# The most the API gives at once.
BATCH = 100
# What a review keeps once its author asked to be forgotten.
ANONYMOUS = {"reviewer": "Anonim", "reviewer_email": "anonim@example.invalid"}
# The account's own copy of the name and address, kept in the billing data.
BILLING_FIELDS = ("first_name", "last_name", "email")


class WooCommerceCustomers:
    def read_customers(self, shop, *, query, offset, limit):
        api = self.api(shop)
        words = query.split()
        if len(words) < 2:
            params = {**NEWEST, "offset": offset, "per_page": limit + 1}
            rows = api.get("customers", {**params, "search": query} if query else params)
        else:
            # The shop looks for the text in the first or the last name, never in both at once.
            found = api.get("customers", {**NEWEST, "per_page": BATCH, "search": words[-1]})
            rows = [row for row in found if _matches(row, words)][offset:offset + limit + 1]
        rows, has_more = page_of(rows, limit)
        return CustomerPage(customers=tuple(_customer(row) for row in rows), has_more=has_more)

    def find_guest(self, shop, email):
        orders = self._orders_of(self.api(shop), email)
        if not orders:
            return None
        row = max(orders, key=lambda row: (row["date_created_gmt"], row["id"]))
        billing = row["billing"]
        return Customer(
            external_id=f"{GUEST_PREFIX}{row['id']}", email=billing["email"],
            name=full_name(billing.get("first_name"), billing.get("last_name")),
        )

    def read_customer(self, shop, external_id):
        api = self.api(shop)
        order_id = guest_order_id(external_id)
        if order_id is None:
            return self._account(api, shop, _customer_row(api, external_id))
        order = self.read_order(shop, order_id)
        if order.email:
            accounts = api.get("customers", {"email": order.email, "role": CUSTOMER})
            if accounts:
                return self._account(api, shop, accounts[0])
        return guest(order, *newest(_order(shop, row) for row in self._orders_of(api, order.email)))

    def update_customer(self, shop, customer, changes):
        api = self.api(shop)
        row = _customer_row(api, customer.external_id)
        billing = row.get("billing") or {}
        # Where the next order's form has it from; only what was the same as in the account.
        copied = {
            field: value for field, value in changes.items()
            if field in BILLING_FIELDS and billing.get(field) and billing[field] == row.get(field)
        }
        api.put(f"customers/{int(customer.external_id)}", json={**changes, **({"billing": copied} if copied else {})})

    def delete_customer(self, shop, customer):
        api = self.api(shop)
        # First: once the account is gone, nothing leads back to the reviews.
        for row in self._reviews(api, customer):
            api.put(f"products/reviews/{int(row['id'])}", json=ANONYMOUS)
        api.delete(f"customers/{int(customer.external_id)}", {"force": "true"})

    def read_customer_reviews(self, shop, customer):
        return tuple(
            Review(
                id=str(row["id"]), product=html.unescape(row.get("product_name") or ""),
                rating=int(row["rating"]) if row.get("rating") else None,
                text=html.unescape(re.sub(r"<[^>]+>", "", row.get("review") or "")).strip(),
                created_at=_time(row["date_created_gmt"]),
            )
            for row in self._reviews(self.api(shop), customer)
        )

    def _reviews(self, api, customer):
        """Under the account's address or any its orders have: the address may have been changed since."""
        emails = {customer.email.casefold()}
        if not customer.guest:
            row = _customer_row(api, customer.external_id)
            emails.add(((row.get("billing") or {}).get("email") or "").casefold())
            emails.update(
                ((order.get("billing") or {}).get("email") or "").casefold()
                for order in _orders_of_account(api, customer.external_id)
            )
        return [row for email in sorted(emails - {""}) for row in _reviews(api, email)]

    def _account(self, api, shop, row):
        billing, shipping = row.get("billing") or {}, row.get("shipping") or {}
        rows = [
            *_orders_of_account(api, row["id"]),
            *self._orders_of(api, row["email"], any_account=False),
        ]
        orders, more = newest(_order(shop, order) for order in rows if _placed(order))
        customer = _customer(row)
        name = customer.name or full_name(billing.get("first_name"), billing.get("last_name"))
        other = [("Login", row.get("username") or "")]
        if not same_email(billing.get("email"), row["email"]):
            other.append(("E-mail do zamówień", billing.get("email") or ""))
        return CustomerDetail(
            **{**vars(customer), "name": name},
            first_name=row.get("first_name") or "", last_name=row.get("last_name") or "",
            phone=billing.get("phone") or shipping.get("phone") or "",
            addresses=unique_addresses(*(self._customer_address(address) for address in (billing, shipping))),
            other=tuple((what, value) for what, value in other if value),
            orders=orders, more_orders=more or len(rows) >= MAX_ORDERS,
        )

    @staticmethod
    def _customer_address(address):
        from .woocommerce import _order_address

        # The account may keep nothing more than its owner's name.
        if not any(address.get(key) for key in ("company", "address_1", "city")):
            return None
        return _order_address(address)

    @staticmethod
    def _orders_of(api, email, any_account=True):
        """Orders made with the address, also without an account (only those unless `any_account`)."""
        if not email:
            return []
        return [
            row for row in api.get("orders", {"search": email, "status": "any", "per_page": BATCH})
            if same_email((row.get("billing") or {}).get("email"), email) and _placed(row)
            and (any_account or not row.get("customer_id"))
        ]


def _customer_row(api, external_id):
    row = api.get(f"customers/{int(external_id)}")
    if row.get("role") != CUSTOMER:
        raise NotInShop("Nie ma takiego klienta w sklepie.")
    return row


def _orders_of_account(api, id):
    return api.get("orders", {"customer": int(id), "status": "any", "per_page": BATCH})


def _customer(row):
    return Customer(
        external_id=str(row["id"]), name=full_name(row.get("first_name"), row.get("last_name")), email=row["email"],
        registered_at=_time(row["date_created_gmt"]),
    )


def _matches(row, words):
    text = " ".join([row.get("first_name") or "", row.get("last_name") or "", row["email"]]).casefold()
    return all(word.casefold() in text for word in words)


def _placed(row):
    # Imported when used, here and below: that module takes this one in.
    from .woocommerce import SKIPPED_ORDER_STATUSES

    return row["status"] not in SKIPPED_ORDER_STATUSES


def _order(shop, row):
    from .woocommerce import ORDER_STATUSES

    return CustomerOrder(
        external_id=str(row["id"]), number=str(row.get("number") or row["id"]),
        status=ORDER_STATUSES.get(row["status"], Status.NEW), total=amount(row.get("total")),
        currency=row.get("currency") or shop.config.currency, placed_at=_time(row["date_created_gmt"]),
    )


def _reviews(api, email):
    rows = api.get("products/reviews", {"reviewer_email": email, "status": "all", "per_page": BATCH})
    return [row for row in rows if same_email(row.get("reviewer_email"), email)]


def _time(value):
    return datetime.fromisoformat(value).replace(tzinfo=UTC)
