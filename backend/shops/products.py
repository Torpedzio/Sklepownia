"""
Platform-neutral products, read from the shop's REST API each time (BaseProvisioner.read_products, read_product) and
never stored: the shop is the only place they live, and the owner may change them in the panel at any time.
"""

import html
import logging
import re
import secrets
from dataclasses import dataclass
from decimal import Decimal

from django.utils.text import slugify

from . import history
from .models import ShopEvent
from .remote import ShopApiError

logger = logging.getLogger(__name__)

# Products per page of the list.
PAGE = 30
# The most a stock can be set to from the app; more is surely a typo.
MAX_STOCK = 999_999
# Photos of one product added from the app.
MAX_IMAGES = 20


# Pieces at which a product runs low, until the shop's settings are read.
DEFAULT_LOW_STOCK = 2


class Filter:
    ALL = ""
    OUT_OF_STOCK = "out_of_stock"
    # Counted and between 1 and the shop's threshold: the sold out ones have their own filter.
    LOW_STOCK = "low_stock"
    VALUES = (ALL, OUT_OF_STOCK, LOW_STOCK)


def low_stock_threshold(shop):
    """Pieces at which a product runs low, from the settings last read from the shop (no request to it)."""
    from .models import ShopSettings

    stored = ShopSettings.objects.filter(shop=shop).values_list("values", flat=True).first() or {}
    threshold = (stored.get("shopping") or {}).get("low_stock_threshold")
    return threshold if isinstance(threshold, int) else DEFAULT_LOW_STOCK


@dataclass(frozen=True)
class Product:
    external_id: str
    name: str
    sku: str
    # Gross, as the customer pays it. With variants: the lowest. None when the shop has no price for it.
    price: Decimal | None
    # The price before the sale, while there is one; else None.
    regular_price: Decimal | None
    # Pieces in stock; None when the shop doesn't count them (then `in_stock` says if it sells).
    stock: int | None
    in_stock: bool
    # Customers can find and buy it.
    visible: bool
    # The main picture's address, or "".
    image: str
    # Variants (sizes, colours…) have their own prices and stock, changed in the panel for now.
    has_variants: bool


@dataclass(frozen=True)
class Category:
    id: str
    name: str


@dataclass(frozen=True)
class Image:
    id: str
    url: str


@dataclass(frozen=True)
class TaxOption:
    id: str
    # E.g. "23%".
    label: str


@dataclass(frozen=True)
class TaxOptions:
    """Tax choices of a product; none where the shop has one rate for everything, set in the app's settings."""

    options: tuple[TaxOption, ...] = ()
    # For a new product.
    default: str | None = None


@dataclass(frozen=True)
class ProductDetail(Product):
    categories: tuple[Category, ...]
    # The product's page in the shop, or "" when it has none yet (e.g. hidden).
    url: str
    # As plain text, paragraphs apart by a blank line.
    description: str = ""
    # The shop's description has formatting (lists, bold…) that saving it from the app drops.
    formatted_description: bool = False
    # The main one first, then in the shop's order.
    images: tuple[Image, ...] = ()
    # The id of one of the shop's TaxOptions; None where the app doesn't set it.
    tax: str | None = None


@dataclass(frozen=True)
class ProductPage:
    products: tuple[Product, ...]
    has_more: bool


class StockNotEditable(Exception):
    pass


class PriceOfVariants(Exception):
    """Variants have their own prices."""


class UnknownTax(Exception):
    """Not one of the shop's TaxOptions."""


class SaleNotBelowPrice(Exception):
    pass


class TooManyImages(Exception):
    pass


class ImageGone(Exception):
    """The product doesn't have this photo (any more)."""


# What the app changes in a product, with the history's names for them; `stock` only when adding one.
FIELDS = {
    "name": "Nazwa",
    "price": "Cena",
    "sale_price": "Cena promocyjna",
    "tax": "Stawka VAT",
    "sku": "SKU",
    "description": "Opis",
    "categories": "Kategorie",
    "visible": "Widoczność",
}
# Gross prices stay when the tax changes, so it changes the variants' net ones.
PRICE_FIELDS = ("price", "sale_price", "tax")


def unexpected():
    return ShopApiError("Sklep odpowiedział w nieoczekiwany sposób.")


def _call(what, shop, function, *args, **kwargs):
    """Raises ShopApiError also when the answer's shape is unexpected, e.g. changed by a plugin or a newer version."""
    try:
        return function(*args, **kwargs)
    except (KeyError, IndexError, TypeError, ValueError, AttributeError) as exc:
        logger.warning("Unexpected answer to %s in shop %s: %r", what, shop.pk, exc)
        raise unexpected() from exc


def listing(shop, *, query="", stock_filter=Filter.ALL, page=1):
    """ProductPage, newest first; `query` looks in the names (and SKUs where the shop can)."""
    from .provisioning import get_provisioner

    provisioner = get_provisioner(shop.platform)
    return _call(
        "the product list", shop, provisioner.read_products, shop,
        query=query.strip(), stock_filter=stock_filter, offset=(page - 1) * PAGE, limit=PAGE,
    )


def read(shop, external_id):
    """ProductDetail as it is in the shop now; raises shops.remote.ShopApiError (NotInShop when it's gone)."""
    from .provisioning import get_provisioner

    return _call("a product", shop, get_provisioner(shop.platform).read_product, shop, external_id)


def tax_options(shop):
    from .provisioning import get_provisioner

    return _call("the tax rates", shop, get_provisioner(shop.platform).read_tax_options, shop)


def _check_tax(shop, tax):
    if tax not in [option.id for option in tax_options(shop).options]:
        raise UnknownTax()


def set_stock(shop, external_id, quantity, actor):
    """Sets the pieces in stock (and so whether it sells) and returns the product read again."""
    from .provisioning import get_provisioner

    product = read(shop, external_id)
    if product.has_variants:
        raise StockNotEditable()
    _call("a stock change", shop, get_provisioner(shop.platform).set_product_stock, shop, product, quantity)
    changed = None
    try:
        changed = read(shop, external_id)
        return changed
    finally:
        # Done in the shop even when reading it again fails.
        history.record(
            shop, ShopEvent.Kind.PRODUCT_STOCK, actor,
            name=product.name, before=product.stock, after=changed.stock if changed is not None else quantity,
        )


def update(shop, external_id, changes, actor):
    """
    Saves `changes` ({field in FIELDS: value}; `sale_price` None ends the sale) and returns the product read again.
    Fields equal to what the shop has are left out, so a form sent whole changes only what was edited.
    """
    from .provisioning import get_provisioner

    product = read(shop, external_id)
    changes = {name: value for name, value in changes.items() if value != _current(product, name)}
    if product.tax is None:
        # The platform has no choice here.
        changes.pop("tax", None)
    if not changes:
        return product
    if product.has_variants and any(name in changes for name in PRICE_FIELDS):
        raise PriceOfVariants()
    if "tax" in changes:
        _check_tax(shop, changes["tax"])
    price = changes.get("price", _current(product, "price"))
    sale = changes.get("sale_price", _current(product, "sale_price"))
    if sale is not None and (price is None or sale >= price):
        raise SaleNotBelowPrice()
    edited = [label for name, label in FIELDS.items() if name in changes]
    if "sale_price" not in changes and "price" in changes and sale is not None:
        # The sale price stays as it was; PrestaShop keeps a sale as an amount off the price, so it's sent again.
        changes["sale_price"] = sale
    _call("a product change", shop, get_provisioner(shop.platform).update_product, shop, product, changes)
    changed = None
    try:
        changed = read(shop, external_id)
        return changed
    finally:
        history.record(
            shop, ShopEvent.Kind.PRODUCT_UPDATED, actor,
            name=changed.name if changed is not None else changes.get("name", product.name),
            fields=edited,
        )


def create(shop, fields, actor):
    """
    A simple product from `fields` (name and price required; sku, description, categories, visible, sale_price,
    stock optional) and returns it as read from the shop.
    """
    from .provisioning import get_provisioner

    if fields.get("sale_price") is not None and fields["sale_price"] >= fields["price"]:
        raise SaleNotBelowPrice()
    if fields.get("tax") is not None:
        _check_tax(shop, fields["tax"])
    external_id = _call("a new product", shop, get_provisioner(shop.platform).create_product, shop, fields)
    history.record(shop, ShopEvent.Kind.PRODUCT_CREATED, actor, name=fields["name"])
    return read(shop, external_id)


def add_image(shop, external_id, photo, actor):
    """Adds `photo` (JPEG bytes, see pictures.py) as the last one, the main one if it's the first; reads it again."""
    from .provisioning import get_provisioner

    product = read(shop, external_id)
    if len(product.images) >= MAX_IMAGES:
        raise TooManyImages()
    # Shops show the file's name in the photo's address; the rest keeps names from clashing.
    filename = f"{url_slug(product.name)[:60] or 'produkt'}-{secrets.token_hex(4)}.jpg"
    _call("a new photo", shop, get_provisioner(shop.platform).add_product_image, shop, product, filename, photo)
    return _images_changed(shop, product, actor)


def set_main_image(shop, external_id, image_id, actor):
    """The photo customers see first, e.g. in the shop's lists; returns the product read again."""
    from .provisioning import get_provisioner

    product = read(shop, external_id)
    _has_image(product, image_id)
    if product.images[0].id == image_id:
        return product
    provisioner = get_provisioner(shop.platform)
    _call("a change of the main photo", shop, provisioner.set_main_product_image, shop, product, image_id)
    return _images_changed(shop, product, actor)


def remove_image(shop, external_id, image_id, actor):
    """When it's the main one, the next one takes its place; returns the product read again."""
    from .provisioning import get_provisioner

    product = read(shop, external_id)
    _has_image(product, image_id)
    _call("a photo's removal", shop, get_provisioner(shop.platform).remove_product_image, shop, product, image_id)
    return _images_changed(shop, product, actor)


def _has_image(product, image_id):
    if image_id not in [image.id for image in product.images]:
        raise ImageGone()


def _images_changed(shop, product, actor):
    try:
        return read(shop, product.external_id)
    finally:
        # Done in the shop even when reading it again fails.
        history.record(shop, ShopEvent.Kind.PRODUCT_UPDATED, actor, name=product.name, fields=["Zdjęcia"])


def delete(shop, external_id, actor):
    from .provisioning import get_provisioner

    product = read(shop, external_id)
    _call("a product deletion", shop, get_provisioner(shop.platform).delete_product, shop, product)
    history.record(shop, ShopEvent.Kind.PRODUCT_DELETED, actor, name=product.name)


def _current(product, name):
    """The product's value of a FIELDS name, as it would come in changes."""
    if name == "price":
        return product.regular_price if product.regular_price is not None else product.price
    if name == "sale_price":
        return product.price if product.regular_price is not None else None
    if name == "categories":
        return [category.id for category in product.categories]
    return getattr(product, name)


# Tags that only make paragraphs and lines, which the plain text keeps.
PLAIN_TAGS = re.compile(r"</?(p|br|div|span)(\s[^>]*)?/?>", re.IGNORECASE)


def description_text(markup):
    """(plain text, whether the markup had more formatting than paragraphs)."""
    markup = markup or ""
    formatted = bool(re.search(r"<[a-zA-Z]", PLAIN_TAGS.sub("", markup)))
    text = re.sub(r"<br\s*/?>", "\n", markup, flags=re.IGNORECASE)
    text = re.sub(r"</(p|div|h\d|ul|ol|table)>", "\n\n", text, flags=re.IGNORECASE)
    text = re.sub(r"</(li|tr)>", "\n", text, flags=re.IGNORECASE)
    text = html.unescape(re.sub(r"<[^>]+>", "", text))
    lines = [line.strip() for line in text.replace("\r", "").split("\n")]
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
    return text, formatted


def description_markup(text):
    """Paragraphs for the shop: a blank line starts a new one, a single line break stays a break."""
    paragraphs = [part.strip() for part in re.split(r"\n\s*\n", (text or "").strip()) if part.strip()]
    return "".join(
        "<p>" + "<br>".join(html.escape(line.strip()) for line in paragraph.split("\n")) + "</p>"
        for paragraph in paragraphs
    )


def url_slug(text):
    """A product's address in the shop, from its name ("Łyżka drewniana" → "lyzka-drewniana")."""
    # Django's slugify drops "ł", which doesn't decompose into a letter and a mark.
    return slugify(text.replace("ł", "l").replace("Ł", "L"))


def page_of(rows, limit):
    """(the first `limit` rows, whether there were more): lists are read one row past the page."""
    rows = list(rows)
    return tuple(rows[:limit]), len(rows) > limit


def gross(value):
    """A price from the shop; blank means none."""
    if value in (None, ""):
        return None
    return Decimal(str(value)).quantize(Decimal("0.01"))


def stock_count(value):
    return int(Decimal(str(value))) if value not in (None, "") else None
