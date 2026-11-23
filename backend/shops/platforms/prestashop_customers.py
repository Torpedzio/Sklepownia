"""PrestaShop customers through its webservice, mixed into PrestaShopProvisioner."""

import secrets
from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from ..customers import (
    GUEST_PREFIX, MAX_ORDERS, Customer, CustomerDetail, CustomerOrder, CustomerPage, guest, guest_order_id, newest,
    same_email, unique_addresses,
)
from ..orders import Address, amount, country_name, full_name
from ..products import page_of
from ..remote import NotInShop
from .prestashop_products import _first, _ids, _rows

# Named one by one: the full row also has the password's hash.
FIELDS = "[id,firstname,lastname,email,date_add,newsletter,is_guest,deleted]"
DETAIL_FIELDS = (
    "[id,firstname,lastname,email,date_add,newsletter,is_guest,deleted,birthday,company,website,optin,"
    "ip_registration_newsletter]"
)
ACCOUNTS = {"filter[is_guest]": "[0]", "filter[deleted]": "[0]"}
# The GDPR module's own customer, which every shop has.
ANONYMOUS = "anonymous@psgdpr.com"
NO_DATE = "0000-00-00"
CHANGED = {"first_name": "firstname", "last_name": "lastname", "email": "email", "newsletter": "newsletter"}


class PrestaShopCustomers:
    def read_customers(self, shop, *, query, offset, limit):
        api = self.api(shop)
        # The webservice only ANDs its filters: each of the searches is made on its own.
        rows = {}
        for filters in _searches(query):
            found = _rows(api.get("customers", {
                **ACCOUNTS, **filters, "display": FIELDS, "sort": "[id_DESC]", "limit": offset + limit + 1,
            }), "customers")
            rows.update({int(row["id"]): row for row in found})
        ordered = [rows[id] for id in sorted(rows, reverse=True)]
        page, has_more = page_of(ordered[offset:], limit)
        zone = _zone(api)
        return CustomerPage(
            customers=tuple(_customer(row, zone) for row in page if not _anonymous(row)), has_more=has_more,
        )

    def find_guest(self, shop, email):
        api = self.api(shop)
        guests = {int(row["id"]): row for row in _by_email(api, email, is_guest=1)}
        if not guests:
            return None
        order = _first(api.get("orders", {
            "filter[id_customer]": _ids(guests), "display": "[id,id_customer]", "sort": "[id_DESC]", "limit": 1,
        }), "orders")
        if not order:
            return None
        row = guests[int(order["id_customer"])]
        return Customer(
            external_id=f"{GUEST_PREFIX}{order['id']}", email=row["email"],
            name=full_name(row.get("firstname"), row.get("lastname")),
        )

    def read_customer(self, shop, external_id):
        api = self.api(shop)
        order_id = guest_order_id(external_id)
        if order_id is None:
            return self._account(api, shop, _account_row(api, external_id))
        order = self.read_order(shop, order_id)
        if order.email:
            accounts = _by_email(api, order.email, is_guest=0)
            if accounts:
                return self._account(api, shop, _account_row(api, accounts[0]["id"]))
        return guest(order, *self._orders(api, shop, order.email, _zone(api)))

    def update_customer(self, shop, customer, changes):
        id = int(customer.external_id)
        self.api(shop).send_xml("PATCH", f"customers/{id}", "customer", {
            "id": id, **{CHANGED[field]: int(value) if field == "newsletter" else value
                         for field, value in changes.items()},
        })

    def delete_customer(self, shop, customer):
        api = self.api(shop)
        id = int(customer.external_id)
        _account_row(api, id)
        if not _rows(api.get("orders", {"filter[id_customer]": f"[{id}]", "display": "[id]", "limit": 1}), "orders"):
            api.delete(f"customers/{id}")
            return
        # An order has its customer's name and e-mail only from the customer's row, so that becomes a guest's: it
        # can't sign in and the address is free for a new account. The addresses in orders stay with them, hidden.
        api.send_xml("PATCH", f"customers/{id}", "customer", {
            "id": id, "is_guest": 1, "passwd": secrets.token_urlsafe(24), "newsletter": 0, "optin": 0,
            "birthday": NO_DATE, "website": "", "note": "",
        })
        for row in _rows(api.get("addresses", {"filter[id_customer]": f"[{id}]", "display": "[id]"}), "addresses"):
            api.delete(f"addresses/{int(row['id'])}")
        # What was written through the contact form, not about an order.
        for row in _rows(api.get("customer_threads", {
            "filter[id_customer]": f"[{id}]", "filter[id_order]": "[0]", "display": "[id]",
        }), "customer_threads"):
            api.delete(f"customer_threads/{int(row['id'])}")

    def read_customer_reviews(self, shop, customer):
        """The reviews' module has no API."""
        return ()

    def _account(self, api, shop, row):
        zone = _zone(api)
        rows = _rows(api.get("addresses", {
            "filter[id_customer]": f"[{int(row['id'])}]", "filter[deleted]": "[0]", "display": "full",
        }), "addresses")
        countries = {
            int(country["id"]): country["iso_code"]
            for country in _rows(api.get("countries", {
                "filter[id]": _ids({int(address["id_country"]) for address in rows}), "display": "[id,iso_code]",
            }), "countries")
        } if rows else {}
        addresses = unique_addresses(*(_address(address, countries) for address in rows))
        orders, more = self._orders(api, shop, row["email"], zone, account=int(row["id"]))
        other = [
            ("Data urodzenia", "" if row.get("birthday") == NO_DATE else row.get("birthday")),
            ("Firma", row.get("company")),
            ("Strona internetowa", row.get("website")),
            ("Zgoda na oferty partnerów", "tak" if str(row.get("optin")) == "1" else "nie"),
            ("Adres IP z zapisu na newsletter", row.get("ip_registration_newsletter")),
        ]
        return CustomerDetail(
            **vars(_customer(row, zone)),
            first_name=row.get("firstname") or "", last_name=row.get("lastname") or "",
            phone=next((address.phone for address in addresses if address.phone), ""),
            addresses=addresses, newsletter=str(row.get("newsletter")) == "1",
            other=tuple((what, value) for what, value in other if value), orders=orders, more_orders=more,
        )

    @staticmethod
    def _orders(api, shop, email, zone, account=None):
        """(Orders, whether there are more) of the account and of the guests with its address."""
        from .prestashop import _configuration, _order_status

        customers = {int(row["id"]) for row in _by_email(api, email, is_guest=1)}
        if account is not None:
            customers.add(account)
        rows = _rows(api.get("orders", {
            "filter[id_customer]": _ids(customers), "sort": "[id_DESC]", "limit": MAX_ORDERS + 1,
            "display": "[id,reference,current_state,total_paid_tax_incl,id_currency,date_add]",
        }), "orders") if customers else []
        if not rows:
            return (), False
        config = _configuration(api)
        states = {
            int(state["id"]): state for state in _rows(api.get("order_states", {
                "filter[id]": _ids({int(row["current_state"]) for row in rows}), "display": "[id,paid,shipped,delivery]",
            }), "order_states")
        }
        currencies = {
            int(currency["id"]): currency["iso_code"] for currency in _rows(api.get("currencies", {
                "filter[id]": _ids({int(row["id_currency"]) for row in rows}), "display": "[id,iso_code]",
            }), "currencies")
        }
        return newest(
            CustomerOrder(
                external_id=str(row["id"]), number=row.get("reference") or str(row["id"]),
                status=_order_status(row["current_state"], states.get(int(row["current_state"]), {}), config),
                total=amount(row.get("total_paid_tax_incl")),
                currency=currencies.get(int(row["id_currency"])) or shop.config.currency,
                placed_at=_time(row["date_add"], zone),
            )
            for row in rows
        )


def _searches(query):
    """The filters of each search that finds a part of `query`: in the e-mail, the names or both in any order."""
    words = [word for word in ("".join(" " if c in "[]|%" else c for c in query)).split()]
    if not words:
        return [{}]
    if len(words) == 1:
        return [{f"filter[{field}]": f"%[{words[0]}]%"} for field in ("email", "lastname", "firstname")]
    first, last = words[0], words[-1]
    return [
        {"filter[firstname]": f"%[{one}]%", "filter[lastname]": f"%[{other}]%"}
        for one, other in ((first, last), (last, first))
    ]


def _by_email(api, email, *, is_guest):
    if not email or any(character in email for character in "[]|%,"):
        return []
    rows = _rows(api.get("customers", {
        "filter[email]": f"[{email}]", "filter[is_guest]": f"[{is_guest}]", "filter[deleted]": "[0]",
        "display": FIELDS, "sort": "[id_DESC]",
    }), "customers")
    return [row for row in rows if same_email(row.get("email"), email) and not _anonymous(row)]


def _account_row(api, id):
    row = _first(api.get("customers", {"filter[id]": f"[{int(id)}]", "display": DETAIL_FIELDS}), "customers")
    if not row or str(row.get("is_guest")) == "1" or str(row.get("deleted")) == "1" or _anonymous(row):
        raise NotInShop("Nie ma takiego klienta w sklepie.")
    return row


def _anonymous(row):
    return same_email(row.get("email"), ANONYMOUS)


def _customer(row, zone):
    return Customer(
        external_id=str(row["id"]), name=full_name(row.get("firstname"), row.get("lastname")), email=row["email"],
        registered_at=_time(row["date_add"], zone),
    )


def _address(row, countries):
    """An Address from a webservice row; `countries`: {id: ISO code}."""
    return Address(
        name=full_name(row.get("firstname"), row.get("lastname")),
        company=row.get("company") or "",
        lines=tuple(line for line in (row.get("address1"), row.get("address2")) if line),
        postcode=row.get("postcode") or "",
        city=row.get("city") or "",
        country=country_name(countries.get(int(row.get("id_country") or 0), "")),
        phone=row.get("phone_mobile") or row.get("phone") or "",
    )


def _zone(api):
    """Its dates are in the shop's time."""
    rows = _rows(api.get("configurations", {
        "filter[name]": "[PS_TIMEZONE]", "display": "[name,value]",
    }), "configurations")
    return _zone_named(next((row["value"] for row in rows if row["name"] == "PS_TIMEZONE"), None))


def _zone_named(name):
    try:
        return ZoneInfo(name or "UTC")
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo("UTC")


def _time(value, zone):
    return datetime.fromisoformat(value).replace(tzinfo=zone)
