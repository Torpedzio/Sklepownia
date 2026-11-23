from dataclasses import dataclass, field
from datetime import datetime


class ProvisioningError(Exception):
    pass


class NothingToBackUp(Exception):
    """The shop has no files on the shop node (setup failed early, or it was torn down)."""


@dataclass(frozen=True)
class Backup:
    """`size`: bytes of files and database in the snapshot."""

    snapshot_id: str
    size: int


@dataclass(frozen=True)
class Snapshot:
    """`host` is shop-<id>, `tags` the kind of backup."""

    id: str
    host: str
    time: datetime
    tags: tuple = field(default=())
    size: int | None = None


@dataclass(frozen=True)
class ContainerState:
    """`status` as Docker names it (running, exited…); `health` from the healthcheck, None without one."""

    status: str
    health: str | None = None

    @property
    def running(self):
        return self.status == "running"


@dataclass(frozen=True)
class PageCheck:
    """A visit through the proxy. `status` None: no answer (`error` says why); `unavailable`: no healthy container."""

    status: int | None
    seconds: float | None = None
    unavailable: bool = False
    error: str = ""


@dataclass(frozen=True)
class ProductCount:
    """Products in any state but deleted: the owner's own and the samples added at setup."""

    products: int
    samples: int


class BaseProvisioner:
    """
    Sets up a shop via `step_<key>(shop)` methods, one per step listed in shops/platforms/__init__.py.
    Every step must be idempotent: a retry reruns all steps over whatever a failed attempt left behind.
    """

    def run_step(self, key, shop):
        getattr(self, f"step_{key}")(shop)

    def cleanup(self, shop):
        """Called after a failed run. Must be safe to call anytime."""

    def teardown(self, shop):
        """Remove everything the shop uses. Must be safe to call more than once."""

    def update_address(self, shop):
        """Move a running shop to its current `shop.url`. Returns the previous address, or None if nothing moved."""
        return None

    def suspend(self, shop):
        """Stop serving the shop, keeping its data. Safe to call more than once."""

    def resume(self, shop):
        """Serve a suspended shop again, with the resources of the owner's current plan."""

    def refresh_resources(self, shop):
        """Apply the owner's current plan (e.g. memory) to a running shop."""

    def container_outdated(self, shop):
        """Whether the container differs from a new one (e.g. predates the healthcheck); start_shop replaces it."""
        return False

    def configure_mail(self, shop):
        """Send mail through the relay (SHOPS_SMTP_*) from the shop's own sender. False when nothing is running."""
        return False

    # --- running shops (see provisioning/operations.py) ---

    def api(self, shop):
        """The shop's REST API (shops.remote); raises ShopNotConnected while the shop has no key."""
        raise NotImplementedError

    def renew_api_key(self, shop):
        """Gives a running shop a new key to its API in place of the old one, if any."""
        self.step_generate_api_keys(shop)

    def read_settings(self, shop):
        """{section: {field: value}}, as in shops/shop_settings.py."""
        raise NotImplementedError

    def apply_settings(self, shop, changes, values):
        """
        `changes`: {section: {field: new value}}, only what changed; `values`: the complete settings after it.
        `shop` and `shop.config` already carry the new name, language, currency, country and theme.
        """
        raise NotImplementedError

    def set_logo(self, shop, picture):
        """
        `picture`: PNG from shops.pictures.logo, shown in the shop's header and e-mails; None goes back to the shop's
        name (or the theme's own logo). Read back as branding.logo_url.
        """
        raise NotImplementedError

    def set_icon(self, shop, picture):
        """`picture`: a square PNG from shops.pictures.icon for the browser's tab; None removes it (branding.icon_url)."""
        raise NotImplementedError

    def publish_documents(self, shop, documents):
        """Publish "terms" and "privacy" as shop pages, shown where customers accept them. Returns {key: page URL}."""
        raise NotImplementedError

    def reset_admin_password(self, shop):
        """New admin password, stored in the shop's credentials."""
        raise NotImplementedError

    def set_admin_password(self, shop, password):
        """Logs out whoever is signed in."""
        raise NotImplementedError

    def remove_sample_products(self, shop):
        """Returns how many sample products were removed."""
        raise NotImplementedError

    def count_products(self, shop):
        """ProductCount. Read-only."""
        raise NotImplementedError

    def read_orders(self, shop, since, limit):
        """shops.orders.Order changed at/after `since` (aware datetime), oldest first, at most `limit`. Read-only."""
        raise NotImplementedError

    def read_order(self, shop, external_id):
        """
        shops.orders.OrderDetail through the shop's API, so in a web request. Raises shops.remote.ShopApiError,
        NotInShop for an id the shop doesn't have. Read-only.
        """
        raise NotImplementedError

    def change_order(self, shop, order, action, *, tracking_number="", carrier=""):
        """
        shops.orders.Action on `order` (an OrderDetail offering it) through the shop's API; the shop e-mails the
        customer as it does for the same change in its panel. With MARK_SHIPPED, the parcel's number goes with it.
        Raises shops.remote.ShopApiError.
        """
        raise NotImplementedError

    # --- products (see shops/products.py), through the shop's REST API ---

    def read_products(self, shop, *, query, stock_filter, offset, limit):
        """
        shops.products.ProductPage: up to `limit` products from `offset`, newest first, with `has_more`. `query` looks
        in the names (and SKUs where the API can); `stock_filter` is a products.Filter value. Read-only.
        """
        raise NotImplementedError

    def read_product(self, shop, external_id):
        """shops.products.ProductDetail; raises shops.remote.NotInShop when the shop has no such product."""
        raise NotImplementedError

    def set_product_stock(self, shop, product, quantity):
        """
        Sets the pieces in stock of `product` (a ProductDetail without variants) and starts counting them if the shop
        didn't; at 0 it no longer sells, above it does. Raises shops.remote.ShopApiError.
        """
        raise NotImplementedError

    def read_tax_options(self, shop):
        """shops.products.TaxOptions; none where the shop has one rate, set in the app's settings. Read-only."""
        from ..products import TaxOptions

        return TaxOptions()

    def read_categories(self, shop):
        """
        shops.product_categories.TreeCategory of every product category, siblings in the shop's order, without the root
        ones (a top one has no parent). Read-only.
        """
        raise NotImplementedError

    def create_category(self, shop, name, parent):
        """In the category with the id `parent`, None for the top, visible to customers also in the shop's menu."""
        raise NotImplementedError

    def update_category(self, shop, category, changes):
        """
        Saves `changes` ("name", "parent": None for the top; only what changed, checked) to `category`, a TreeCategory,
        keeping its address. Raises shops.remote.ShopApiError (NotInShop when it's gone).
        """
        raise NotImplementedError

    def delete_category(self, shop, category):
        """`category` has no subcategories; its products stay in the shop."""
        raise NotImplementedError

    def update_product(self, shop, product, changes):
        """
        Saves `changes` ({shops.products.FIELDS name: value}, only what changed) to `product`, a ProductDetail:
        prices gross (`sale_price` None ends the sale; never for variants), `description` as plain text,
        `categories` as Category ids. Raises shops.remote.ShopApiError.
        """
        raise NotImplementedError

    def create_product(self, shop, fields):
        """A simple product from `fields` (as in update_product, plus `stock`: pieces or None); returns its id."""
        raise NotImplementedError

    def add_product_image(self, shop, product, filename, content):
        """
        Adds a photo (JPEG bytes) after `product`'s others; its first photo becomes the main one. `product` is the
        shops.products.ProductDetail just read, here and below.
        """
        raise NotImplementedError

    def set_main_product_image(self, shop, product, image_id):
        raise NotImplementedError

    def remove_product_image(self, shop, product, image_id):
        """If it's the main one, the next one (if any) becomes the main one."""
        raise NotImplementedError

    def delete_product(self, shop, product):
        raise NotImplementedError

    # --- customers (see shops/customers.py), through the shop's REST API ---

    def read_customers(self, shop, *, query, offset, limit):
        """
        shops.customers.CustomerPage: up to `limit` accounts from `offset`, newest first. `query` looks in the names
        and e-mail addresses; its words may be in different ones. Read-only.
        """
        raise NotImplementedError

    def find_guest(self, shop, email):
        """shops.customers.Customer of the newest order made with `email` without an account, or None. Read-only."""
        raise NotImplementedError

    def read_customer(self, shop, external_id):
        """
        shops.customers.CustomerDetail. For a guest's id ("order-…"), the account with the order's address when there
        is one. Raises shops.remote.NotInShop, also for an order without an address. Read-only.
        """
        raise NotImplementedError

    def update_customer(self, shop, customer, changes):
        """Saves `changes` ({shops.customers.FIELDS name: value}) to an account; orders keep the data they had."""
        raise NotImplementedError

    def delete_customer(self, shop, customer):
        """
        Deletes the account with its saved addresses and consents; the orders stay as they are, with their data, and
        the customer can't sign in any more. Reviews lose the name where the API reaches them.
        """
        raise NotImplementedError

    def read_customer_reviews(self, shop, customer):
        """shops.customers.Review the customer wrote, where the API reaches them. Read-only."""
        raise NotImplementedError

    # --- discount codes (see shops/discounts.py), through the shop's REST API ---

    def read_discounts(self, shop, *, query, offset, limit):
        """shops.discounts.DiscountPage: up to `limit` codes from `offset`, newest first. Read-only."""
        raise NotImplementedError

    def read_discount(self, shop, external_id):
        """shops.discounts.Discount; raises shops.remote.NotInShop. Read-only."""
        raise NotImplementedError

    def create_discount(self, shop, discount):
        """Makes a code that can't be joined with another made so, and returns its id."""
        raise NotImplementedError

    def update_discount(self, shop, discount, changed, fields):
        """Saves the `fields` (names in shops.discounts.FIELDS) in which `changed` differs from `discount`."""
        raise NotImplementedError

    def delete_discount(self, shop, discount):
        """Deletes the code; orders made with it keep their discount."""
        raise NotImplementedError

    # --- backups (see shops/backups.py) ---

    def can_back_up(self):
        return False

    def backup(self, shop, tag):
        """Snapshot files and DB tagged `tag`, without stopping the shop. Raises NothingToBackUp when no files."""
        raise NotImplementedError

    def restore_backup(self, shop, snapshot_id):
        """Restore files and DB from the snapshot (even a deleted shop), keeping address, mail relay, admin password."""
        raise NotImplementedError

    def list_backups(self):
        """Every snapshot in the repository, as Snapshot."""
        raise NotImplementedError

    def forget_backups(self, snapshot_ids):
        """Unknown ids are skipped. Space is freed only by prune_backups."""
        raise NotImplementedError

    def prune_backups(self):
        raise NotImplementedError

    # --- health (see monitoring/) ---

    def can_monitor(self):
        return False

    def container_states(self):
        """{shop id: ContainerState} for every shop container on the node; a shop without one is absent."""
        raise NotImplementedError

    def check_page(self, shop):
        """PageCheck of the home page through the proxy. The container must be running."""
        raise NotImplementedError

    def start_shop(self, shop):
        """Start the container (recreated if only it is gone); waits and returns whether the proxy reaches it."""
        raise NotImplementedError

    def restart_shop(self, shop):
        """Restart the running container and wait until the proxy reaches it; returns whether it does."""
        raise NotImplementedError

    def service_problems(self, required, optional=()):
        """
        {name: what is wrong} for broken shared service containers, {"docker": ...} when Docker doesn't answer.
        `optional` ones are checked only if their container exists (e.g. mail relay: local container, remote in prod).
        """
        raise NotImplementedError

    def disk_space(self):
        """(free, total) bytes of the shops' data disk, or None when unknown."""
        return None
