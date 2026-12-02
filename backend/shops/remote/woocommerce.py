from . import UPLOAD_TIMEOUT, ShopApi


class WooCommerceApi(ShopApi):
    """WooCommerce REST API v3, signed in as the shop's administrator with an application password."""

    def authenticate(self, session, credentials):
        session.auth = (credentials.admin_login, credentials.api_key)

    def address(self, path, params):
        if path.startswith(("wp/", "wc-analytics/")):
            # WordPress's own API (e.g. the media library) and WooCommerce's reports.
            return f"{self.shop.url}/wp-json/{path}", params
        return f"{self.shop.url}/wp-json/wc/v3/{path.lstrip('/')}", params

    def error_message(self, body):
        return body.get("message") or ""

    def upload_media(self, filename, content, mime_type="image/jpeg"):
        """A file for the media library; returns its row."""
        return self.request(
            "POST", "wp/v2/media", data=content, timeout=UPLOAD_TIMEOUT,
            headers={"Content-Type": mime_type, "Content-Disposition": f'attachment; filename="{filename}"'},
        )

    def ping(self):
        # Needs the manage_woocommerce capability, so it also checks whose key it is.
        self.get("data/currencies/current")
