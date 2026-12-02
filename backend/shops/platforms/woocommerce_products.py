"""WooCommerce products through its REST API (wc/v3), mixed into WooCommerceProvisioner."""

import html

from ..product_categories import TreeCategory
from ..products import (
    Category, Filter, Image, Product, ProductDetail, ProductPage, description_markup, description_text, gross, page_of,
    stock_count,
)
from ..remote import NotInShop, ShopApiError

# Product types whose own stock the app sets; variable and grouped ones keep it in their parts, external ones have none.
COUNTED_TYPES = {"simple"}
SELLING = {"instock", "onbackorder"}
# The most the API gives at once, and how many such pages of categories are read.
CATEGORIES_PAGE = 100
# The most products running low the filter looks through (one page of the stock report).
MAX_LOW_STOCK = 100
MAX_CATEGORY_PAGES = 10


class WooCommerceProducts:
    def read_products(self, shop, *, query, stock_filter, offset, limit):
        params = {
            # Drafts and private ones too: the owner looks for every product, not only what customers see.
            "status": "any", "orderby": "date", "order": "desc", "offset": offset, "per_page": limit + 1,
        }
        if query:
            params["search"] = query
        if stock_filter == Filter.LOW_STOCK:
            return self._low_stock(shop, query=query, offset=offset, limit=limit)
        if stock_filter == Filter.OUT_OF_STOCK:
            params["stock_status"] = "outofstock"
        rows, has_more = page_of(self.api(shop).get("products", params), limit)
        return ProductPage(products=tuple(_product(row) for row in rows), has_more=has_more)

    def _low_stock(self, shop, *, query, offset, limit):
        """From the stock report, which knows WooCommerce's threshold (the app writes it from the settings)."""
        api = self.api(shop)
        report = api.get("wc-analytics/reports/stock", {
            "type": "lowstock", "orderby": "date", "order": "desc", "per_page": MAX_LOW_STOCK,
        })
        ids, has_more = page_of([str(row["id"]) for row in report][offset:offset + limit + 1], limit)
        if not ids:
            return ProductPage(products=(), has_more=False)
        params = {"include": ",".join(ids), "per_page": len(ids), "status": "any", "orderby": "include"}
        if query:
            params["search"] = query
        rows = {str(row["id"]): row for row in api.get("products", params)}
        return ProductPage(products=tuple(_product(rows[id]) for id in ids if id in rows), has_more=has_more)

    def read_product(self, shop, external_id):
        row = self.api(shop).get(f"products/{int(external_id)}")
        if row.get("status") == "trash":
            # Deleted from the app or the panel: in the trash only the panel can bring it back.
            raise NotInShop("Nie ma tego produktu w sklepie.")
        product = _product(row)
        description, formatted = description_text(row.get("description"))
        return ProductDetail(
            **vars(product),
            categories=tuple(
                Category(str(category["id"]), _category_name(category)) for category in row.get("categories") or []
            ),
            # A draft's permalink is a preview link that needs the panel's login.
            url=(row.get("permalink") or "") if row.get("status") == "publish" else "",
            description=description,
            formatted_description=formatted,
            images=tuple(Image(str(image["id"]), image.get("src") or "") for image in row.get("images") or []),
        )

    def read_categories(self, shop):
        api = self.api(shop)
        rows = []
        for page in range(1, MAX_CATEGORY_PAGES + 1):
            found = api.get("products/categories", {
                "per_page": CATEGORIES_PAGE, "page": page, "orderby": "name", "hide_empty": False,
            })
            rows.extend(found)
            if len(found) < CATEGORIES_PAGE:
                break
        ids = {row["id"] for row in rows}
        return tuple(TreeCategory(
            str(row["id"]), _category_name(row),
            parent=str(row["parent"]) if row.get("parent") in ids else None, products=int(row.get("count") or 0),
        ) for row in rows)

    def create_category(self, shop, name, parent):
        self.api(shop).post("products/categories", json={"name": name, "parent": int(parent or 0)})

    def update_category(self, shop, category, changes):
        body = {}
        if "name" in changes:
            body["name"] = changes["name"]
        if "parent" in changes:
            body["parent"] = int(changes["parent"] or 0)
        self.api(shop).put(f"products/categories/{int(category.id)}", json=body)

    def delete_category(self, shop, category):
        # Categories have no bin: without `force` WooCommerce refuses. Products left with none get the default one.
        self.api(shop).delete(f"products/categories/{int(category.id)}", {"force": "true"})

    def update_product(self, shop, product, changes):
        self.api(shop).put(f"products/{int(product.external_id)}", json=_body(changes))

    def create_product(self, shop, fields):
        body = {"type": "simple", "status": "publish", **_body(fields)}
        if fields.get("stock") is not None:
            body.update(manage_stock=True, stock_quantity=fields["stock"])
        return str(self.api(shop).post("products", json=body)["id"])

    def add_product_image(self, shop, product, filename, content):
        api = self.api(shop)
        media = int(api.upload_media(filename, content)["id"])
        images = [{"id": int(image.id)} for image in product.images]
        try:
            self._save_images(api, product, [*images, {"id": media, "alt": product.name}])
        except ShopApiError:
            # Don't leave a photo no product uses in the media library.
            try:
                api.delete(f"wp/v2/media/{media}", {"force": "true"})
            except ShopApiError:
                pass
            raise

    def set_main_product_image(self, shop, product, image_id):
        # The first one is the main one.
        ids = sorted((image.id for image in product.images), key=lambda id: id != image_id)
        self._save_images(self.api(shop), product, [{"id": int(id)} for id in ids])

    def remove_product_image(self, shop, product, image_id):
        # It stays in the media library: other products or pages may use it.
        self._save_images(
            self.api(shop), product, [{"id": int(image.id)} for image in product.images if image.id != image_id],
        )

    @staticmethod
    def _save_images(api, product, images):
        """The whole list: WooCommerce drops the photos left out."""
        api.put(f"products/{int(product.external_id)}", json={"images": images})

    def delete_product(self, shop, product):
        # To the bin, from which the panel can bring it back for 30 days.
        self.api(shop).delete(f"products/{int(product.external_id)}")

    def set_product_stock(self, shop, product, quantity):
        # WooCommerce sets "in stock" or "out of stock" from the count.
        self.api(shop).put(
            f"products/{int(product.external_id)}", json={"manage_stock": True, "stock_quantity": quantity},
        )


def _category_name(row):
    # WordPress keeps names of categories escaped ("Kawa &amp; herbata").
    return html.unescape(row.get("name") or "")


def _product(row):
    on_sale = bool(row.get("on_sale")) and row.get("type") in COUNTED_TYPES
    images = row.get("images") or []
    return Product(
        external_id=str(row["id"]),
        name=row.get("name") or "",
        sku=row.get("sku") or "",
        # As entered in the shop: gross when the shop enters prices with tax, as set up by the platform.
        price=gross(row.get("price")),
        regular_price=gross(row.get("regular_price")) if on_sale else None,
        stock=stock_count(row.get("stock_quantity")) if row.get("manage_stock") is True else None,
        in_stock=row.get("stock_status") in SELLING,
        visible=row.get("status") == "publish" and row.get("catalog_visibility") != "hidden",
        image=(images[0].get("src") or "") if images else "",
        has_variants=row.get("type") not in COUNTED_TYPES,
    )


def _body(fields):
    """The REST API's fields for the app's (prices as entered in the shop, which the platform sets gross)."""
    body = {}
    if "name" in fields:
        body["name"] = fields["name"]
    if "price" in fields:
        body["regular_price"] = _price(fields["price"])
    if "sale_price" in fields:
        # Empty ends the sale.
        body["sale_price"] = _price(fields["sale_price"])
    if "sku" in fields:
        body["sku"] = fields["sku"]
    if "description" in fields:
        body["description"] = description_markup(fields["description"])
    if "categories" in fields:
        body["categories"] = [{"id": int(id)} for id in fields["categories"]]
    if "visible" in fields:
        # A draft is hidden from customers; a product hidden only from the catalogue comes back with it.
        body["status"] = "publish" if fields["visible"] else "draft"
        if fields["visible"]:
            body["catalog_visibility"] = "visible"
    return body


def _price(value):
    return "" if value is None else f"{value:.2f}"
