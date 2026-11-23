"""Magento customers through its REST API, mixed into MagentoProvisioner."""

from datetime import UTC, datetime

from ..customers import (
    GUEST_PREFIX, MAX_ORDERS, Customer, CustomerDetail, CustomerOrder, CustomerPage, guest, guest_order_id, newest,
    unique_addresses,
)
from ..orders import Status, amount, full_name
from .magento_products import Criteria

ORDER_FIELDS = (
    "items[entity_id,increment_id,state,grand_total,order_currency_code,created_at,customer_email,customer_firstname,"
    "customer_lastname,billing_address[firstname,lastname]]"
)
CHANGED = {"first_name": "firstname", "last_name": "lastname", "email": "email"}


class MagentoCustomers:
    def read_customers(self, shop, *, query, offset, limit):
        criteria = Criteria().sort("entity_id", "DESC")
        for word in query.split():
            criteria.any([(field, f"%{word}%", "like") for field in ("firstname", "lastname", "email")])
        # Pages of the list are whole pages of Magento's.
        body = self.api(shop).get("customers/search", criteria.page(limit, offset // limit + 1).params)
        rows = body.get("items") or []
        return CustomerPage(
            customers=tuple(_customer(row) for row in rows),
            has_more=int(body.get("total_count") or 0) > offset + len(rows),
        )

    def find_guest(self, shop, email):
        rows = self._order_rows(self.api(shop), [("customer_email", email, "eq")], 1)
        if not rows:
            return None
        row, billing = rows[0], rows[0].get("billing_address") or {}
        return Customer(
            external_id=f"{GUEST_PREFIX}{row['entity_id']}", email=row["customer_email"],
            name=full_name(row.get("customer_firstname"), row.get("customer_lastname"))
            or full_name(billing.get("firstname"), billing.get("lastname")),
        )

    def read_customer(self, shop, external_id):
        api = self.api(shop)
        order_id = guest_order_id(external_id)
        if order_id is None:
            return self._account(api, shop, api.get(f"customers/{int(external_id)}"))
        order = self.read_order(shop, order_id)
        if order.email:
            accounts = api.get("customers/search", Criteria().where("email", order.email).page(1, 1).params)
            if accounts.get("items"):
                return self._account(api, shop, accounts["items"][0])
        orders = self._orders(api, shop, [("customer_email", order.email, "eq")]) if order.email else ((), False)
        return guest(order, *orders)

    def update_customer(self, shop, customer, changes):
        api = self.api(shop)
        # Saved whole: Magento takes what's left out of a customer as removed.
        row = api.get(f"customers/{int(customer.external_id)}")
        row.update({CHANGED[field]: value for field, value in changes.items() if field in CHANGED})
        if "newsletter" in changes:
            row["extension_attributes"] = {
                **(row.get("extension_attributes") or {}), "is_subscribed": changes["newsletter"],
            }
        api.put(f"customers/{int(customer.external_id)}", json={"customer": row})

    def delete_customer(self, shop, customer):
        self.api(shop).delete(f"customers/{int(customer.external_id)}")

    def read_customer_reviews(self, shop, customer):
        """Magento's REST API has no reviews."""
        return ()

    def _account(self, api, shop, row):
        from .magento import _order_address

        addresses = unique_addresses(*(_order_address(address) for address in row.get("addresses") or []))
        orders, more = self._orders(
            api, shop, [("customer_id", int(row["id"]), "eq"), ("customer_email", row["email"], "eq")],
        )
        other = [
            ("Data urodzenia", (row.get("dob") or "")[:10]),
            ("NIP albo numer VAT", row.get("taxvat") or ""),
        ]
        return CustomerDetail(
            **vars(_customer(row)),
            first_name=row.get("firstname") or "", last_name=row.get("lastname") or "",
            phone=next((address.phone for address in addresses if address.phone), ""),
            addresses=addresses,
            newsletter=bool((row.get("extension_attributes") or {}).get("is_subscribed")),
            other=tuple((what, value) for what, value in other if value), orders=orders, more_orders=more,
        )

    def _orders(self, api, shop, filters):
        from .magento import ORDER_STATES

        return newest(
            CustomerOrder(
                external_id=str(row["entity_id"]), number=row.get("increment_id") or str(row["entity_id"]),
                status=ORDER_STATES.get(row.get("state"), Status.NEW), total=amount(row.get("grand_total")),
                currency=row.get("order_currency_code") or shop.config.currency, placed_at=_time(row["created_at"]),
            )
            for row in self._order_rows(api, filters, MAX_ORDERS + 1)
        )

    @staticmethod
    def _order_rows(api, filters, count):
        criteria = Criteria().any(filters).sort("entity_id", "DESC").page(count, 1)
        return api.get("orders", {**criteria.params, "fields": ORDER_FIELDS}).get("items") or []


def _customer(row):
    return Customer(
        external_id=str(row["id"]), name=full_name(row.get("firstname"), row.get("lastname")), email=row["email"],
        registered_at=_time(row["created_at"]),
    )


def _time(value):
    return datetime.fromisoformat(value).replace(tzinfo=UTC)
