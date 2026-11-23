from io import BytesIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image as Picture

from config.pictures import InvalidPicture
from shops import pictures, products
from shops.models import Shop, ShopEvent
from shops.pictures import product_photo
from shops.platforms.magento import MagentoProvisioner
from shops.platforms.prestashop import PrestaShopProvisioner
from shops.platforms.woocommerce import WooCommerceProvisioner
from shops.products import Image
from shops.remote import ShopApi, ShopApiError, ShopUnavailable
from shops.remote.fake import FakeApi
from shops.remote.woocommerce import WooCommerceApi
from shops.tests.test_products import (  # noqa: F401 (shop and platform_shop are fixtures)
    MAGENTO_BODIES, MAGENTO_PRODUCT, PRESTA_BODIES, PRESTA_PRODUCT, WOO_PRODUCT, platform_shop, products_path, shop,
    staff_client_for, with_api,
)

pytestmark = pytest.mark.django_db


def upload(size=(800, 600), fmt="JPEG", color="teal", mode="RGB", name="kubek.jpg", **options):
    output = BytesIO()
    Picture.new(mode, size, color).save(output, fmt, **options)
    return SimpleUploadedFile(name, output.getvalue(), content_type=f"image/{fmt.lower()}")


def opened(photo):
    return Picture.open(BytesIO(photo))


# --- getting a photo ready ---


def test_a_photo_is_turned_shrunk_and_loses_its_metadata():
    exif = Picture.Exif()
    exif[0x0112] = 6  # taken with the phone upright
    exif[0x010F] = "Telefon"

    photo = opened(product_photo(upload(size=(4000, 3000), exif=exif, comment=b"dom")))

    assert (photo.format, photo.size) == ("JPEG", (1536, 2048))
    assert not photo.getexif()
    assert "comment" not in photo.info


def test_a_small_photo_is_not_blown_up_and_transparency_becomes_white():
    photo = opened(product_photo(upload(size=(300, 200), fmt="PNG", mode="RGBA", color=(0, 0, 0, 0), name="a.png")))

    assert photo.size == (300, 200)
    assert photo.getpixel((10, 10)) == (255, 255, 255)


def test_a_photo_from_a_48_mpx_phone_is_taken(monkeypatch):
    # Only what's left after decoding it reduced counts.
    monkeypatch.setattr("config.pictures.MAX_PIXELS", 5_000_000)
    assert max(opened(product_photo(upload(size=(4200, 4200)))).size) == 2048

    with pytest.raises(InvalidPicture, match="rozdzielczość"):
        product_photo(upload(size=(4200, 4200), fmt="PNG"))


def test_a_heavy_photo_is_saved_less_sharp(monkeypatch):
    noise = Picture.effect_noise((900, 900), 120).convert("RGB")
    output = BytesIO()
    noise.save(output, "JPEG", quality=98)
    data = output.getvalue()
    full = len(product_photo(SimpleUploadedFile("a.jpg", data)))
    monkeypatch.setattr(pictures, "MAX_BYTES", full - 1)

    assert len(product_photo(SimpleUploadedFile("a.jpg", data))) < full


def test_only_pictures_of_a_sensible_size_are_taken(monkeypatch):
    with pytest.raises(InvalidPicture, match="To nie jest zdjęcie"):
        product_photo(SimpleUploadedFile("a.jpg", b"nie zdjecie"))
    whole = upload().read()
    with pytest.raises(InvalidPicture, match="To nie jest zdjęcie"):
        product_photo(SimpleUploadedFile("a.jpg", whole[: len(whole) // 2]))
    with pytest.raises(InvalidPicture, match="JPG, PNG"):
        product_photo(upload(fmt="BMP", name="a.bmp"))
    monkeypatch.setattr(pictures, "MAX_UPLOAD_BYTES", 1024 * 1024)
    with pytest.raises(InvalidPicture, match="do 1 MB"):
        product_photo(SimpleUploadedFile("a.jpg", b"x" * (1024 * 1024 + 1)))


# --- the API ---


def add(client, shop, product="12", **options):
    return client.post(products_path(shop, f"{product}/images/"), {"image": upload(**options)}, format="multipart")


def test_the_staff_adds_photos_and_the_first_one_is_the_main_one(auth_client, shop):  # noqa: F811
    staff = staff_client_for(shop)

    first, second = add(staff, shop), add(staff, shop)

    assert (first.status_code, second.status_code) == (201, 201)
    assert [image["id"] for image in second.data["images"]] == ["1201", "1202"]
    assert second.data["image"] == second.data["images"][0]["url"]
    assert "notes-w-kratke-12-" in second.data["image"]
    event = shop.events.filter(kind=ShopEvent.Kind.PRODUCT_UPDATED).latest("pk")
    assert (event.actor.email, event.data) == (
        "pomocnik@example.com", {"name": "Notes w kratkę 12", "fields": ["Zdjęcia"]})


def test_another_photo_becomes_the_main_one_and_a_removed_one_gives_way(auth_client, shop):  # noqa: F811
    add(auth_client, shop)
    add(auth_client, shop)

    main = auth_client.post(products_path(shop, "12/images/1202/main/"))
    events = shop.events.filter(kind=ShopEvent.Kind.PRODUCT_UPDATED).count()
    again = auth_client.post(products_path(shop, "12/images/1202/main/"))
    removed = staff_client_for(shop).delete(products_path(shop, "12/images/1202/"))

    assert [image["id"] for image in main.data["images"]] == ["1202", "1201"]
    assert again.status_code == 200
    assert [image["id"] for image in removed.data["images"]] == ["1201"]
    # Choosing the main one again changed nothing.
    assert shop.events.filter(kind=ShopEvent.Kind.PRODUCT_UPDATED).count() == events + 1


def test_a_photo_or_product_that_is_gone_is_not_found(auth_client, shop):  # noqa: F811
    gone = auth_client.delete(products_path(shop, "12/images/5/"))

    assert (gone.status_code, gone.data["detail"]) == (404, "Produkt nie ma już tego zdjęcia.")
    assert auth_client.post(products_path(shop, "12/images/5/main/")).status_code == 404
    assert add(auth_client, shop, product="99").data["detail"] == "Sklep nie ma już tego produktu."


def test_a_file_that_is_not_a_photo_is_refused_before_the_shop(auth_client, shop, monkeypatch):  # noqa: F811
    monkeypatch.setattr(FakeApi, "ping", lambda self: pytest.fail("the shop was asked"))
    bad = auth_client.post(
        products_path(shop, "12/images/"), {"image": SimpleUploadedFile("a.jpg", b"x")}, format="multipart")

    assert (bad.status_code, bad.data) == (400, {"image": ["To nie jest zdjęcie albo plik jest uszkodzony."]})
    assert "image" in auth_client.post(products_path(shop, "12/images/"), {}, format="multipart").data


def test_a_product_takes_only_so_many_photos(auth_client, shop, monkeypatch):  # noqa: F811
    monkeypatch.setattr(products, "MAX_IMAGES", 1)
    add(auth_client, shop)

    assert add(auth_client, shop).status_code == 409


def test_a_refused_photo_is_a_503_without_history(auth_client, shop, settings):  # noqa: F811
    settings.FAKE_PROVISIONER_FAIL_AT_STEP = "add_product_image"

    assert add(auth_client, shop).status_code == 503
    assert not shop.events.filter(kind=ShopEvent.Kind.PRODUCT_UPDATED).exists()


def test_history_is_kept_when_reading_the_product_again_fails(auth_client, shop, monkeypatch):  # noqa: F811
    from shops.provisioning.fake import FakeProvisioner

    def saved_then_down(self, shop, product, filename, content):
        FakeApi.unreachable[shop.pk] = ShopUnavailable("Sklep nie odpowiedział na czas.")

    monkeypatch.setattr(FakeProvisioner, "add_product_image", saved_then_down)

    assert add(auth_client, shop).status_code == 503
    assert shop.events.filter(kind=ShopEvent.Kind.PRODUCT_UPDATED).exists()


def test_photos_need_a_running_shop_and_someone_from_its_team(auth_client, api_client, shop):  # noqa: F811
    from accounts.models import User

    stranger = User.objects.create_user(email="obcy@example.com", password="Sekretne-haslo-123", is_email_verified=True)
    api_client.force_authenticate(stranger)
    assert add(api_client, shop).status_code == 404
    shop.status = Shop.Status.SUSPENDED
    shop.save()
    assert add(auth_client, shop).status_code == 409


# --- per platform, against a stand-in for the shop's API ---


WOO_PHOTOS = {**WOO_PRODUCT, "images": [{"id": 70, "src": "https://x/a.jpg"}, {"id": 71, "src": "https://x/b.jpg"}]}


def test_woocommerce_photos_go_through_the_media_library(platform_shop):  # noqa: F811
    provisioner, api = with_api(WooCommerceProvisioner, {"products/31": WOO_PHOTOS})
    product = provisioner.read_product(platform_shop, "31")

    provisioner.add_product_image(platform_shop, product, "kawa.jpg", b"jpeg")
    provisioner.set_main_product_image(platform_shop, product, "71")
    provisioner.remove_product_image(platform_shop, product, "70")

    assert product.images == (Image("70", "https://x/a.jpg"), Image("71", "https://x/b.jpg"))
    assert api.writes == [
        ("UPLOAD", "kawa.jpg", b"jpeg"),
        ("PUT", "products/31", {"images": [{"id": 70}, {"id": 71}, {"id": 90, "alt": "Kawa Etiopia"}]}),
        ("PUT", "products/31", {"images": [{"id": 71}, {"id": 70}]}),
        ("PUT", "products/31", {"images": [{"id": 71}]}),
    ]


def test_woocommerce_a_photo_the_product_refused_does_not_stay_in_the_library(platform_shop):  # noqa: F811
    provisioner, api = with_api(WooCommerceProvisioner, {"products/31": WOO_PHOTOS})
    product = provisioner.read_product(platform_shop, "31")

    def refused(path, json=None, params=None):
        raise ShopApiError("Sklep zwrócił błąd 500.")

    api.put = refused
    with pytest.raises(ShopApiError, match="500"):
        provisioner.add_product_image(platform_shop, product, "kawa.jpg", b"jpeg")

    assert api.writes == [("UPLOAD", "kawa.jpg", b"jpeg"), ("DELETE", "wp/v2/media/90", None)]


def test_woocommerce_s_library_is_next_to_its_own_api(platform_shop):  # noqa: F811
    api = object.__new__(WooCommerceApi)
    api.shop = platform_shop

    assert api.address("wp/v2/media", {})[0] == f"{platform_shop.url}/wp-json/wp/v2/media"
    assert api.address("products", {})[0] == f"{platform_shop.url}/wp-json/wc/v3/products"


PRESTA_PHOTOS = {**PRESTA_PRODUCT, "associations": {"images": [{"id": 11}, {"id": 12}]}}


def test_prestashop_the_cover_comes_first_and_is_replaced_before_it_is_removed(platform_shop):  # noqa: F811
    provisioner, api = with_api(PrestaShopProvisioner, {**PRESTA_BODIES, "products": {"products": [PRESTA_PHOTOS]}})
    product = provisioner.read_product(platform_shop, "4")

    provisioner.add_product_image(platform_shop, product, "kawa.jpg", b"jpeg")
    provisioner.remove_product_image(platform_shop, product, "11")
    provisioner.remove_product_image(platform_shop, product, "12")

    assert [image.id for image in product.images] == ["12", "11"]
    assert product.images[0].url == f"{platform_shop.url}/img/p/1/2/12-home_default.jpg"
    assert api.writes == [
        ("UPLOAD", "images/products/4", b"jpeg"),
        ("DELETE", "images/products/4/11", None),
        ("PATCH", "products/4", {"product": {"id": 4, "id_default_image": 11}}),
        ("DELETE", "images/products/4/12", None),
    ]


def test_a_shop_that_answers_with_the_photo_took_it():
    class Answer:
        status_code, headers, content = 200, {"Content-Type": "image/jpeg"}, b"\xff\xd8"

    assert object.__new__(ShopApi)._result(Answer()) is None


def entry(id, position, types=(), **fields):
    return {"id": id, "media_type": "image", "label": None, "position": position, "disabled": False,
            "types": list(types), "file": f"/k/a/{id}.jpg", **fields}


MAIN = ["image", "small_image", "thumbnail"]
VIDEO = entry(9, 1, media_type="external-video")
MAGENTO_PHOTOS = {**MAGENTO_PRODUCT, "media_gallery_entries": [
    VIDEO, entry(5, 2), entry(6, 3, [*MAIN, "swatch_image"]),
]}


def test_magento_saves_the_whole_gallery_by_the_product_s_id(platform_shop):  # noqa: F811
    provisioner, api = with_api(MagentoProvisioner, {
        **MAGENTO_BODIES, "products": {"items": [MAGENTO_PHOTOS], "total_count": 1},
    })
    product = provisioner.read_product(platform_shop, "4")

    provisioner.set_main_product_image(platform_shop, product, "5")
    provisioner.remove_product_image(platform_shop, product, "6")
    provisioner.add_product_image(platform_shop, product, "kawa.jpg", b"jpeg")

    assert [image.id for image in product.images] == ["6", "5"]
    assert product.images[0].url == f"{platform_shop.url}/media/catalog/product/k/a/6.jpg"
    galleries = []
    for method, path, body in api.writes:
        assert (method, path, body["product"]["id"], body["product"]["sku"]) == ("POST", "products", 4, "kawa-etiopia")
        galleries.append([
            (item.get("id"), item["position"], item["types"]) for item in body["product"]["media_gallery_entries"]
        ])
    assert galleries == [
        [(5, 1, MAIN), (6, 2, ["swatch_image"]), (9, 3, [])],
        [(5, 1, MAIN), (9, 2, [])],
        [(6, 1, [*MAIN, "swatch_image"]), (5, 2, []), (None, 3, []), (9, 4, [])],
    ]
    content = api.writes[2][2]["product"]["media_gallery_entries"][2]["content"]
    assert content == {"base64_encoded_data": "anBlZw==", "type": "image/jpeg", "name": "kawa.jpg"}


def test_magento_the_last_photo_goes_and_the_first_gets_every_role(platform_shop):  # noqa: F811
    bodies = {**MAGENTO_BODIES, "products": {"items": [
        {**MAGENTO_PRODUCT, "media_gallery_entries": [entry(6, 1, MAIN)]}], "total_count": 1}}
    provisioner, api = with_api(MagentoProvisioner, bodies)
    provisioner.remove_product_image(platform_shop, provisioner.read_product(platform_shop, "4"), "6")

    provisioner, empty = with_api(MagentoProvisioner, MAGENTO_BODIES)
    provisioner.add_product_image(platform_shop, provisioner.read_product(platform_shop, "4"), "a.jpg", b"x")

    assert api.writes[0][2]["product"]["media_gallery_entries"] == []
    assert empty.writes[0][2]["product"]["media_gallery_entries"][0]["types"] == MAIN
