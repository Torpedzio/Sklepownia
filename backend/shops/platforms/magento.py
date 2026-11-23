"""
Magento (Mage-OS), image from infra/shops/magento: code and static files are in the image, the volume holds only the
shop's data. Own indexes in the shared OpenSearch. Most work goes through our module's `bin/magento sklepownia:run`.
"""

import base64
import html
import json
import re
import secrets
import string
from datetime import UTC, datetime
from decimal import Decimal

from django.conf import settings

from .. import pictures
from ..categories import category_names
from ..choices import COUNTRY_TIMEZONES
from ..orders import (
    Action, Address, Order, OrderDetail, OrderLine, Status as OrderStatus, actions_for, amount, country_name,
    customer_label, from_timestamp, full_name, quantity,
)
from ..provisioning.base import ProductCount
from ..provisioning.container import (
    FILES_PATH, CommandError, ContainerProvisioner, container_memory, container_name, db_name, mail_relay,
    memory_bytes,
)
from ..remote import KEY_NAME, ShopApiError
from ..remote.magento import MagentoApi
from .magento_customers import MagentoCustomers
from .magento_discounts import MagentoDiscounts
from .magento_products import MagentoProducts
from .woocommerce import _money

SAMPLE_PRODUCT_CATEGORIES = 3
SAMPLE_PRODUCTS_PER_CATEGORY = 2
# The shop's own files (see infra/shops/magento/entrypoint.sh).
DATA_PATH = "/var/www/data"
ADMIN_USERNAME = "admin"

# Output after this marker is the result, so notices Magento might print before it don't break parsing.
OUTPUT_MARKER = "@@sklepownia@@"

# Titles customers see, per language: Magento keeps them as untranslated settings.
TITLES = {
    "pl_PL": {
        "flatrate": "Kurier", "freeshipping": "Darmowa dostawa", "sklepowniapickup": "Odbiór osobisty",
        "banktransfer": "Przelew bankowy", "cashondelivery": "Płatność przy odbiorze",
        "recipient": "Odbiorca", "account": "Numer konta", "bank": "Bank",
    },
    "en_US": {
        "flatrate": "Courier", "freeshipping": "Free shipping", "sklepowniapickup": "Local pickup",
        "banktransfer": "Bank transfer", "cashondelivery": "Cash on delivery",
        "recipient": "Recipient", "account": "Account number", "bank": "Bank",
    },
    "de_DE": {
        "flatrate": "Kurier", "freeshipping": "Kostenloser Versand", "sklepowniapickup": "Abholung",
        "banktransfer": "Banküberweisung", "cashondelivery": "Nachnahme",
        "recipient": "Empfänger", "account": "Kontonummer", "bank": "Bank",
    },
}

# The shop's e-mail sender address (read by Sklepownia/Provisioning/Plugin/MailSender.php).
MAIL_SENDER_PATH = "sklepownia/mail/sender"

# Bank details as typed, so the app can show them again (Magento keeps only the instructions text made from them).
BANK_PATH = "sklepownia/bank/"
CARRIERS = ("flatrate", "freeshipping", "sklepowniapickup")

# Home page: the newest products, under the shop's description.
PRODUCTS_WIDGET = (
    '{{widget type="Magento\\CatalogWidget\\Block\\Product\\ProductsList" show_pager="0" products_count="8"'
    ' template="Magento_CatalogWidget::product/widget/content/grid.phtml"'
    ' conditions_encoded="^[`1`:^[`type`:`Magento||CatalogWidget||Model||Rule||Condition||Combine`,'
    '`aggregator`:`all`,`value`:`1`,`new_child`:``^]^]"}}'
)


# Timestamps compared as Unix time, so the DB session's time zone doesn't matter.
READ_ORDERS_SQL = (
    "SELECT JSON_OBJECT('id', entity_id, 'number', increment_id, 'state', state, 'total', grand_total,"
    " 'currency', order_currency_code, 'items', total_qty_ordered, 'first_name', customer_firstname,"
    " 'last_name', customer_lastname, 'created', UNIX_TIMESTAMP(created_at), 'modified', UNIX_TIMESTAMP(updated_at))"
    " FROM sales_order WHERE updated_at >= FROM_UNIXTIME({since}) ORDER BY updated_at, entity_id LIMIT {limit}"
)
# Straight from the DB, as Magento's console takes seconds to start. Samples: products whose ids the module kept at
# setup (sklepownia/samples/ids, see RunCommand.php) that still exist.
COUNT_PRODUCTS_SQL = (
    "SELECT COUNT(*), COALESCE(SUM(JSON_CONTAINS(c.value, CAST(e.entity_id AS CHAR))), 0)"
    " FROM catalog_product_entity e LEFT JOIN core_config_data c"
    " ON c.path = 'sklepownia/samples/ids' AND c.scope = 'default' AND c.scope_id = 0"
)
# "pending_payment" waits for an online payment.
ORDER_STATES = {
    "new": OrderStatus.NEW,
    "holded": OrderStatus.NEW,
    "payment_review": OrderStatus.NEW,
    "pending_payment": OrderStatus.UNFINISHED,
    "processing": OrderStatus.PROCESSING,
    "complete": OrderStatus.COMPLETED,
    "closed": OrderStatus.CANCELLED,
    "canceled": OrderStatus.CANCELLED,
}


# The company's fields in Magento's "Store information", also in its e-mails.
COMPANY_PATHS = {
    "street": "general/store_information/street_line1",
    "postal_code": "general/store_information/postcode",
    "city": "general/store_information/city",
    "phone": "general/store_information/phone",
    "tax_id": "general/store_information/merchant_vat_number",
}
# Markup after the footer ("Miscellaneous HTML" in the panel); the company's line is a part of it.
FOOTER_PATH = "design/footer/absolute_footer"
COMPANY_LINE = re.compile(r'<div class="sklepownia-company".*?</div>', re.DOTALL)
TAX_ID_LABELS = {"pl_PL": "NIP", "de_DE": "USt-IdNr."}
LOGO_PATH = "design/header/logo_src"
ICON_PATH = "design/head/shortcut_icon"
MEDIA_PATH = f"{DATA_PATH}/media"
# Straight from the DB, as Magento's console takes seconds to start; the nearest to the store view last, so it wins.
READ_CONFIG_SQL = (
    "SELECT JSON_OBJECT('path', path, 'value', value) FROM core_config_data WHERE path IN ({paths})"
    " AND (scope = 'default' OR (scope = 'websites' AND scope_id = 1) OR (scope = 'stores' AND scope_id = 1))"
    " ORDER BY FIELD(scope, 'default', 'websites', 'stores')"
)


class MagentoProvisioner(MagentoProducts, MagentoCustomers, MagentoDiscounts, ContainerProvisioner):
    START_FAILED = "Magento nie wystartował."
    API = MagentoApi
    VOLUME_PATH = DATA_PATH
    # Caches and sessions; logs, env.php and media/ are kept.
    BACKUP_EXCLUDES = ("var/cache", "var/page_cache", "var/session", "var/view_preprocessed")

    def image(self):
        return settings.SHOPS_MAGENTO_IMAGE

    def container_environment(self, shop):
        return {}

    def ready_command(self):
        # The entrypoint has prepared the shop's files and the web server answers.
        return ["sh", "-c", f"test -d {DATA_PATH}/var && curl -s -o /dev/null http://localhost/"]

    def default_admin_login(self, shop):
        return ADMIN_USERNAME

    def memory(self, shop):
        # Magento doesn't run on less, whatever the plan.
        plan, minimum = container_memory(shop), settings.SHOPS_MAGENTO_MEMORY
        return plan if memory_bytes(plan) >= memory_bytes(minimum) else minimum

    def step_install_magento(self, shop):
        config = shop.config
        credentials = self._credentials(shop)
        if not credentials.admin_password:
            credentials.admin_login = ADMIN_USERNAME
            credentials.admin_password = _password()
            credentials.save(update_fields=["admin_login", "admin_password", "updated_at"])
        # A random panel address keeps it hidden from bots.
        if not shop.admin_path:
            shop.admin_path = f"admin_{secrets.token_hex(4)}"
            shop.save(update_fields=["admin_path", "updated_at"])
        if not self._installed(shop):
            secure = settings.SHOPS_URL_SCHEME == "https"
            # A retry after a failed installation starts over with an empty database.
            self._magento(shop, [
                "setup:install",
                "--cleanup-database",
                f"--base-url={_base_url(shop)}",
                # Magento takes only an https address as the secure one.
                *([f"--base-url-secure={_base_url(shop)}", "--use-secure=1", "--use-secure-admin=1"] if secure else []),
                f"--db-host={settings.SHOPS_DB_CONTAINER}",
                f"--db-name={db_name(shop)}",
                f"--db-user={db_name(shop)}",
                f"--db-password={credentials.db_password}",
                f"--backend-frontname={shop.admin_path}",
                f"--admin-user={credentials.admin_login}",
                f"--admin-password={credentials.admin_password}",
                f"--admin-email={config.contact_email}",
                "--admin-firstname=Właściciel",
                "--admin-lastname=Sklepu",
                f"--language={config.language}",
                f"--currency={config.currency}",
                f"--timezone={COUNTRY_TIMEZONES.get(config.country, 'UTC')}",
                "--use-rewrites=1",
                "--search-engine=opensearch",
                f"--opensearch-host={settings.SHOPS_SEARCH_CONTAINER}",
                "--opensearch-port=9200",
                f"--opensearch-index-prefix={index_prefix(shop)}",
                "--opensearch-enable-auth=0",
                "--session-save=files",
                "--no-interaction",
            ])
            # The code is compiled in the image already; only the mode is switched.
            self._magento(shop, ["deploy:mode:set", "production", "--skip-compilation"])
        # The web server still sees the shop as uninstalled (no env.php) and would send visitors to /setup/.
        self._exec(container_name(shop), ["apachectl", "-k", "graceful"])
        # Also for an install from an earlier attempt: the login is always what we stored.
        self._set_admin(shop, credentials.admin_password)

    def step_configure_shop(self, shop):
        config = shop.config
        values = {
            "general/country/default": config.country,
            "general/store_information/country_id": config.country,
            "shipping/origin/country_id": config.country,
            "design/head/default_description": config.description,
            **_name_values(shop.name),
            # Cheques are switched off for good; the app turns the others on.
            "payment/checkmo/active": "0",
            "payment/banktransfer/active": "0",
            "payment/cashondelivery/active": "0",
            # Magento's courier charges per item by default; the app sets one price per order.
            "carriers/flatrate/type": "O",
            "carriers/flatrate/active": "0",
            "carriers/freeshipping/active": "0",
            "carriers/sklepowniapickup/active": "0",
            "checkout/options/guest_checkout": "1",
            "cataloginventory/item_options/manage_stock": "1",
            **_email_values(shop.name, config.contact_email),
            **_title_values(config.language),
        }
        self._run(shop, "config", values)
        self._run(shop, "home", {"title": shop.name, "content": _home_content(config.description)})
        # For order confirmations and the owner's copies.
        relay = mail_relay(shop)
        if relay is not None:
            self._configure_mail(shop, relay)

    def step_create_categories(self, shop):
        config = shop.config
        self._run(shop, "catalog", {
            "names": category_names(config.industry, config.category_count),
            "samples": config.include_sample_products,
            "sample_categories": SAMPLE_PRODUCT_CATEGORIES,
            "per_category": SAMPLE_PRODUCTS_PER_CATEGORY,
            "description": "To jest przykładowy produkt. Zmień jego opis, zdjęcia i cenę w panelu sklepu.",
        })

    def step_configure_navigation(self, shop):
        # Categories are in Luma's menu by themselves; search and filters need the indexes built.
        self._magento(shop, ["indexer:reindex"])
        self._magento(shop, ["cache:flush"])

    def step_generate_api_keys(self, shop):
        # Containers from older images lack this action, so they are replaced first.
        self.step_start_container(shop)
        credentials = self._credentials(shop)
        credentials.api_key = self._run(shop, "api", {"name": KEY_NAME})["token"]
        credentials.save(update_fields=["api_key", "updated_at"])

    def step_health_check(self, shop):
        self._check_pages(shop, [
            ("strona sklepu", [self.proxy_url("/")]),
            ("wyszukiwarka", [self.proxy_url("/catalogsearch/result/?q=produkt")]),
            ("panel sklepu", [self.proxy_url(f"/{shop.admin_path}/")]),
        ])
        self._check_api(shop)

    # --- running shops ---

    def read_settings(self, shop):
        data = self._run(shop, "read")
        config = self._config(shop, [*COMPANY_PATHS.values(), LOGO_PATH, ICON_PATH])
        rate = data["tax_rate"]
        return {
            "general": {
                "name": data["name"] or "",
                "description": data["description"] or "",
                "contact_email": data["email"] or "",
            },
            "company": {field: config.get(path) or "" for field, path in COMPANY_PATHS.items()},
            "branding": {
                "logo_url": _media_url(shop, "logo", config.get(LOGO_PATH)),
                "icon_url": _media_url(shop, "favicon", config.get(ICON_PATH)),
            },
            "payments": {
                "bank_transfer_enabled": _yes(data["bank_transfer"]),
                "bank_account_name": data["bank_owner"] or "",
                "bank_account_number": data["bank_number"] or "",
                "bank_name": data["bank_bank"] or "",
                "cash_on_delivery_enabled": _yes(data["cash_on_delivery"]),
            },
            "shipping": {
                "courier_enabled": _yes(data["flatrate"]),
                "courier_cost": _money(data["flatrate_price"]),
                "free_shipping_enabled": _yes(data["freeshipping"]),
                "free_shipping_min_amount": _money(data["freeshipping_subtotal"]),
                "local_pickup_enabled": _yes(data["pickup"]),
            },
            "taxes": {
                "enabled": data["tax_enabled"],
                "prices_include_tax": _yes(data["prices_include_tax"]),
                **({"standard_rate": _money(rate)} if rate is not None else {}),
            },
            "region": {
                "language": data["locale"] or "en_US",
                "currency": data["currency"] or "",
                "country": data["country"] or "",
                "timezone": data["timezone"] or "UTC",
            },
        }

    def apply_settings(self, shop, changes, values):
        region = changes.get("region", {})
        updates = {}
        if "general" in changes:
            general = values["general"]
            updates.update({
                "design/head/default_description": general["description"],
                **_name_values(general["name"]),
                **_email_values(general["name"], general["contact_email"]),
            })
        # The line in the footer has the shop's name and the tax number's name in its language.
        if "company" in changes:
            updates.update({path: values["company"][field] for field, path in COMPANY_PATHS.items()})
        line = _company_line(values)
        if "company" in changes or (line and ("name" in changes.get("general", {}) or "language" in region)):
            footer = self._config(shop, [FOOTER_PATH]).get(FOOTER_PATH) or ""
            updates[FOOTER_PATH] = COMPANY_LINE.sub("", footer).rstrip() + line
        if "language" in region:
            updates["general/locale/code"] = region["language"]
            updates.update(_title_values(region["language"]))
        if "currency" in region:
            updates.update({
                "currency/options/base": region["currency"],
                "currency/options/default": region["currency"],
                "currency/options/allow": region["currency"],
            })
        if "country" in region:
            updates.update({
                "general/country/default": region["country"],
                "general/store_information/country_id": region["country"],
                "shipping/origin/country_id": region["country"],
            })
        if "timezone" in region:
            updates["general/locale/timezone"] = region["timezone"]
        # The transfer instructions are in the shop's language.
        if "payments" in changes or "language" in region:
            payments = values["payments"]
            updates.update({
                "payment/banktransfer/active": _flag(payments["bank_transfer_enabled"]),
                "payment/banktransfer/instructions": _bank_instructions(payments, values["region"]["language"]),
                "payment/cashondelivery/active": _flag(payments["cash_on_delivery_enabled"]),
                BANK_PATH + "owner": payments["bank_account_name"],
                BANK_PATH + "number": payments["bank_account_number"],
                BANK_PATH + "bank": payments["bank_name"],
            })
        if "shipping" in changes:
            shipping = values["shipping"]
            updates.update({
                "carriers/flatrate/active": _flag(shipping["courier_enabled"]),
                "carriers/flatrate/type": "O",
                "carriers/flatrate/price": shipping["courier_cost"],
                "carriers/freeshipping/active": _flag(shipping["free_shipping_enabled"]),
                "carriers/freeshipping/free_shipping_subtotal": shipping["free_shipping_min_amount"],
                "carriers/sklepowniapickup/active": _flag(shipping["local_pickup_enabled"]),
            })
        if updates:
            self._run(shop, "config", updates)
        # The VAT rate belongs to the country.
        if "taxes" in changes or "country" in region:
            taxes = values["taxes"]
            self._run(shop, "taxes", {
                "enabled": taxes["enabled"],
                "include": taxes["prices_include_tax"],
                "rate": taxes["standard_rate"],
                "country": values["region"]["country"],
            })
        if "general" in changes:
            self._run(shop, "home", {
                "title": values["general"]["name"], "content": _home_content(values["general"]["description"]),
            })
        if "language" in region:
            self._set_admin(shop, self._credentials(shop).admin_password)

    def reset_admin_password(self, shop):
        credentials = self._credentials(shop)
        password = _password()
        self.set_admin_password(shop, password)
        credentials.admin_password = password
        credentials.save(update_fields=["admin_password", "updated_at"])

    def set_admin_password(self, shop, password):
        # Also logs out whoever was signed in with the old one.
        self._set_admin(shop, password)

    def after_restore(self, shop):
        # The search indexes still have the products from before the restore.
        self._magento(shop, ["indexer:reindex"])
        self._magento(shop, ["cache:flush"])

    def set_logo(self, shop, picture):
        if not picture:
            self._run(shop, "config", {
                LOGO_PATH: "", "design/header/logo_width": "", "design/header/logo_height": "",
                "design/email/logo": "", "design/email/logo_width": "", "design/email/logo_height": "",
            })
            for folder in ("logo", "email/logo"):
                self._drop_public_files(shop, f"{MEDIA_PATH}/{folder}/default", "sklepownia-logo-")
            return
        picture = bytes(picture)
        name = f"sklepownia-logo-{secrets.token_hex(4)}.png"
        width, height = pictures.shown_size(picture)
        for folder in ("logo", "email/logo"):
            self._put_public_file(shop, f"{MEDIA_PATH}/{folder}/default", name, picture)
        self._run(shop, "config", {
            LOGO_PATH: f"default/{name}", "design/header/logo_alt": shop.name,
            "design/header/logo_width": str(width), "design/header/logo_height": str(height),
            "design/email/logo": f"default/{name}", "design/email/logo_width": str(width),
            "design/email/logo_height": str(height), "design/email/logo_alt": shop.name,
        })
        for folder in ("logo", "email/logo"):
            self._drop_public_files(shop, f"{MEDIA_PATH}/{folder}/default", "sklepownia-logo-", keep=name)

    def set_icon(self, shop, picture):
        folder = f"{MEDIA_PATH}/favicon/default"
        name = f"sklepownia-icon-{secrets.token_hex(4)}.png" if picture else ""
        if picture:
            self._put_public_file(shop, folder, name, bytes(picture))
        self._run(shop, "config", {ICON_PATH: f"default/{name}" if picture else ""})
        self._drop_public_files(shop, folder, "sklepownia-icon-", keep=name)

    def _config(self, shop, paths):
        """{path: value} saved in the shop; paths left at Magento's own defaults are missing."""
        output = self._sql(
            READ_CONFIG_SQL.format(paths=", ".join(f"'{path}'" for path in paths)), database=db_name(shop), raw=True,
        )
        rows = [json.loads(line) for line in filter(None, output.splitlines())]
        return {row["path"]: row["value"] for row in rows}

    def publish_documents(self, shop, documents):
        # Containers from older images lack this action, so they are replaced first.
        self.step_start_container(shop)
        pages = self._run(shop, "documents", {
            "documents": [
                {"key": document.key, "title": document.title, "slug": document.slug, "html": document.html}
                for document in documents
            ],
            "checkbox": "Akceptuję regulamin sklepu",
        })["pages"]
        return {key: f"{shop.url}/{identifier}" for key, identifier in pages.items()}

    def remove_sample_products(self, shop):
        return int(self._run(shop, "remove_samples")["removed"])

    def count_products(self, shop):
        total, samples = (int(value) for value in self._sql(COUNT_PRODUCTS_SQL, database=db_name(shop)).split())
        return ProductCount(products=total - samples, samples=samples)

    def update_address(self, shop):
        if self._find_container(shop) is None:
            return None
        self.step_start_container(shop)
        previous = self._run(shop, "read")["base_url"]
        self._run(shop, "config", {
            "web/unsecure/base_url": _base_url(shop),
            "web/secure/base_url": _base_url(shop),
        })
        return previous.rstrip("/")

    def teardown(self, shop):
        super().teardown(shop)
        # The shop's indexes in the shared search engine; the prefix ends with "_" so shop_1 never matches shop_12.
        self._exec(settings.SHOPS_SEARCH_CONTAINER, [
            "curl", "-s", "-f", "-X", "DELETE", f"http://localhost:9200/{index_prefix(shop)}_*",
        ])

    def _configure_mail(self, shop, relay):
        # Magento's own SMTP client, without logging in. Our module's plugin sets the sender (Plugin/MailSender.php).
        self._run(shop, "config", {
            "system/smtp/disable": "0",
            "system/smtp/transport": "smtp",
            "system/smtp/host": relay["host"],
            "system/smtp/port": str(relay["port"]),
            "system/smtp/auth": "none",
            "system/smtp/ssl": "",
            "system/smtp/username": "",
            MAIL_SENDER_PATH: relay["sender"],
        })

    def read_orders(self, shop, since, limit):
        output = self._sql(
            READ_ORDERS_SQL.format(since=int(since.timestamp()), limit=int(limit)), database=db_name(shop), raw=True,
        )
        orders = []
        for line in filter(None, output.splitlines()):
            row = json.loads(line, parse_float=Decimal)
            orders.append(Order(
                external_id=str(row["id"]),
                number=row["number"] or str(row["id"]),
                status=ORDER_STATES.get(row["state"], OrderStatus.NEW),
                total=Decimal(row["total"] or 0).quantize(Decimal("0.01")),
                currency=row["currency"] or shop.config.currency,
                items=int(row["items"] or 0),
                customer=customer_label(row["first_name"], row["last_name"]),
                placed_at=from_timestamp(row["created"]),
                changed_at=from_timestamp(row["modified"] or row["created"]),
            ))
        return orders

    def read_order(self, shop, external_id):
        api = self.api(shop)
        data = api.get(f"orders/{int(external_id)}")
        status = ORDER_STATES.get(data.get("state"), OrderStatus.NEW)
        track = {}
        if any(quantity(item.get("qty_shipped")) for item in data.get("items") or []):
            shipments = api.get("shipments", {
                "searchCriteria[filterGroups][0][filters][0][field]": "order_id",
                "searchCriteria[filterGroups][0][filters][0][value]": int(data["entity_id"]),
            }).get("items") or []
            tracks = [track for shipment in shipments for track in shipment.get("tracks") or []]
            track = tracks[-1] if tracks else {}
        billing = data.get("billing_address") or {}
        assignments = (data.get("extension_attributes") or {}).get("shipping_assignments") or []
        shipping = ((assignments[0].get("shipping") or {}).get("address") or {}) if assignments else {}
        payment = data.get("payment") or {}
        titles = [title for title in payment.get("additional_information") or [] if isinstance(title, str) and title]
        return OrderDetail(
            external_id=str(data["entity_id"]),
            number=data.get("increment_id") or str(data["entity_id"]),
            status=status,
            currency=data.get("order_currency_code") or shop.config.currency,
            products_total=amount(data.get("subtotal_incl_tax")),
            shipping_total=amount(data.get("shipping_incl_tax")),
            discount_total=abs(amount(data.get("discount_amount"))),
            total=amount(data.get("grand_total")),
            payment_method=titles[0] if titles else payment.get("method") or "",
            shipping_method=data.get("shipping_description") or "",
            customer_name=full_name(data.get("customer_firstname"), data.get("customer_lastname"))
            or full_name(billing.get("firstname"), billing.get("lastname")),
            email=data.get("customer_email") or billing.get("email") or "",
            phone=billing.get("telephone") or shipping.get("telephone") or "",
            billing=_order_address(billing),
            shipping=_order_address(shipping),
            # A configurable product's chosen variant comes as its child item, at no price of its own.
            lines=tuple(
                OrderLine(
                    name=item.get("name") or "",
                    sku=item.get("sku") or "",
                    quantity=quantity(item.get("qty_ordered")),
                    price=amount(item.get("price_incl_tax")),
                    total=amount(item.get("row_total_incl_tax")),
                )
                for item in data.get("items") or []
                if not item.get("parent_item_id")
            ),
            customer_note=data.get("customer_note") or "",
            placed_at=datetime.fromisoformat(data["created_at"]).replace(tzinfo=UTC),
            tracking_number=track.get("track_number") or "",
            carrier=track.get("title") or "",
            # Once invoiced, Magento only takes a credit memo, which the panel does.
            actions=actions_for(status, can_cancel=not _invoiced(data)),
        )

    def change_order(self, shop, order, action, *, tracking_number="", carrier=""):
        api = self.api(shop)
        order_id = int(order.external_id)
        if action == Action.CANCEL:
            if not api.post(f"orders/{order_id}/cancel"):
                raise ShopApiError("Sklep nie pozwolił anulować tego zamówienia.")
            return
        # Paid means invoiced; "complete" needs the invoice and the shipment, so shipping invoices it if needed
        # (e.g. cash on delivery), without a second e-mail to the customer.
        if action == Action.MARK_PAID or not _invoiced(api.get(f"orders/{order_id}")):
            api.post(f"order/{order_id}/invoice", json={"capture": False, "notify": action == Action.MARK_PAID})
        if action == Action.MARK_SHIPPED:
            tracks = [{
                "track_number": tracking_number, "title": carrier or order.shipping_method or "Przesyłka",
                "carrier_code": "custom",
            }] if tracking_number else []
            api.post(f"order/{order_id}/ship", json={"notify": True, "tracks": tracks})

    def _installed(self, shop):
        """The installation writes its date into env.php last."""
        try:
            self._exec(container_name(shop), ["grep", "-q", "'date'", f"{DATA_PATH}/env.php"])
        except CommandError:
            return False
        return True

    def _set_admin(self, shop, password):
        config = shop.config
        self._run(shop, "admin", {
            "username": self._credentials(shop).admin_login,
            "email": config.contact_email,
            "password": password,
            "locale": config.language,
        })

    def _magento(self, shop, arguments, environment=None):
        # As the web server's user, so files it writes (cache, generated code) stay readable for the shop.
        return self._exec(
            container_name(shop), ["php", f"{FILES_PATH}/bin/magento", *arguments],
            user="www-data", environment=environment,
        )

    def _run(self, shop, action, data=None):
        """`sklepownia:run <action>` with `data`; returns its JSON result."""
        # In the environment, not the arguments: passwords never show up in the process list.
        encoded = base64.b64encode(json.dumps(data if data is not None else {}).encode()).decode()
        output = self._magento(shop, ["sklepownia:run", action], environment={"SKLEPOWNIA_DATA": encoded})
        if OUTPUT_MARKER not in output:
            raise CommandError(f"sklepownia:run {action}: no result: {output[-2000:]}")
        return json.loads(output.rsplit(OUTPUT_MARKER, 1)[1])


def _company_line(values):
    """What customers see below the footer; "" without the company's details."""
    company = values["company"]
    address = ", ".join(filter(None, [company["street"], f"{company['postal_code']} {company['city']}".strip()]))
    label = TAX_ID_LABELS.get(values["region"]["language"], "VAT")
    parts = [
        address, f"tel. {company['phone']}" if company["phone"] else "",
        f"{label} {company['tax_id']}" if company["tax_id"] else "",
    ]
    if not any(parts):
        return ""
    line = " | ".join(html.escape(part) for part in [values["general"]["name"], *parts] if part)
    style = "padding:16px;text-align:center;font-size:14px;line-height:1.6"
    return f'<div class="sklepownia-company" style="{style}">{line}</div>'


def _media_url(shop, folder, name):
    return f"{shop.url}/media/{folder}/{name}" if name else ""


def index_prefix(shop):
    return f"shop_{shop.pk}"


def _invoiced(order):
    return amount(order.get("total_invoiced")) > 0


def _order_address(address):
    if not any(address.get(key) for key in ("firstname", "lastname", "company", "street", "city")):
        return None
    return Address(
        name=full_name(address.get("firstname"), address.get("lastname")),
        company=address.get("company") or "",
        lines=tuple(line for line in address.get("street") or [] if line),
        postcode=address.get("postcode") or "",
        city=address.get("city") or "",
        country=country_name(address.get("country_id")),
        phone=address.get("telephone") or "",
    )


def _base_url(shop):
    return f"{shop.url}/"


def _password():
    """Magento wants both letters and digits in an administrator's password."""
    alphabet = string.ascii_letters + string.digits
    while True:
        password = "".join(secrets.choice(alphabet) for _ in range(20))
        if re.search(r"[a-zA-Z]", password) and re.search(r"\d", password):
            return password


def _name_values(name):
    """Page titles, logo text, footer. Also drops Luma's "Default welcome msg!"."""
    return {
        "general/store_information/name": name,
        "design/head/default_title": name,
        "design/head/title_suffix": f" | {name}",
        "design/header/logo_alt": name,
        "design/header/welcome": "",
        "design/footer/copyright": f"© {name}",
    }


def _email_values(name, email):
    """All sender addresses, the contact form's recipient, and a BCC of every order confirmation to the owner."""
    values = {
        "contact/email/recipient_email": email,
        "sales_email/order/copy_to": email,
        "sales_email/order/copy_method": "bcc",
    }
    for ident in ("general", "sales", "support", "custom1", "custom2"):
        values[f"trans_email/ident_{ident}/email"] = email
        values[f"trans_email/ident_{ident}/name"] = name
    return values


def _title_values(language):
    titles = TITLES.get(language, TITLES["en_US"])
    values = {f"carriers/{carrier}/title": titles[carrier] for carrier in CARRIERS}
    values.update({f"carriers/{carrier}/name": titles[carrier] for carrier in CARRIERS})
    values["payment/banktransfer/title"] = titles["banktransfer"]
    values["payment/cashondelivery/title"] = titles["cashondelivery"]
    return values


def _bank_instructions(payments, language):
    titles = TITLES.get(language, TITLES["en_US"])
    lines = [
        (titles["recipient"], payments["bank_account_name"]),
        (titles["account"], payments["bank_account_number"]),
        (titles["bank"], payments["bank_name"]),
    ]
    return "\n".join(f"{label}: {value}" for label, value in lines if value)


def _home_content(description):
    paragraph = f"<p>{_escape(description)}</p>\n" if description else ""
    return paragraph + PRODUCTS_WIDGET


def _escape(text):
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _flag(value):
    return "1" if value else "0"


def _yes(value):
    return str(value) == "1"
