"""The company's details, the logo and the icon: the API, the pictures and each platform."""

import io
import json
import tarfile
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from PIL import Image as Picture
from rest_framework.test import APIClient

from config.pictures import InvalidPicture
from shops import pictures, services
from shops.models import Shop, ShopOperation, ShopSettings
from shops.platforms import magento, prestashop, woocommerce
from shops.tests import test_magento, test_prestashop, test_woocommerce
from shops.tests.test_product_images import upload
from shops.tests.test_products import shop, staff_client_for  # noqa: F401 (shop is a fixture)

pytestmark = pytest.mark.django_db


def path(shop, name):
    return f"/api/shops/{shop.pk}/{name}/"


def send(client, shop, name, captured, file):
    with captured(execute=True):
        return client.post(path(shop, name), {"image": file}, format="multipart")


def opened(picture):
    return Picture.open(BytesIO(picture))


def png(size=(400, 100), color=(0, 128, 128, 255)):
    output = BytesIO()
    Picture.new("RGBA", size, color).save(output, "PNG")
    return output.getvalue()


# --- the company's details ---


def patch(client, shop, captured, data):
    with captured(execute=True):
        return client.patch(path(shop, "settings"), data, format="json")


def test_the_company_is_saved_tidied_up(auth_client, shop, django_capture_on_commit_callbacks):  # noqa: F811
    response = patch(auth_client, shop, django_capture_on_commit_callbacks, {"company": {
        "street": "  ul. Prosta   20 ", "postal_code": "00-850", "city": "Warszawa", "phone": "+48 600 100 200",
        "tax_id": "PL 526-000-12-46",
    }})

    assert response.status_code == 202
    settings = auth_client.get(path(shop, "settings")).data
    assert settings["values"]["company"] == {
        "street": "ul. Prosta 20", "postal_code": "00-850", "city": "Warszawa", "phone": "+48 600 100 200",
        "tax_id": "5260001246",
    }
    assert "Ulica firmy" in settings["operation"]["changed_fields"]


@pytest.mark.parametrize(("field", "value"), [
    ("street", "<b>Prosta</b> 1"),
    ("city", "{{var x}}"),
    ("phone", "zadzwoń"),
    ("postal_code", "850"),
    ("tax_id", "5260001247"),
    ("tax_id", "526/000"),
])
def test_company_details_are_checked(auth_client, shop, field, value):  # noqa: F811
    response = auth_client.patch(path(shop, "settings"), {"company": {field: value}}, format="json")

    assert response.status_code == 400
    assert field in response.data["company"]


def test_codes_from_other_countries_are_taken(
    auth_client, shop, django_capture_on_commit_callbacks,  # noqa: F811
):
    response = patch(auth_client, shop, django_capture_on_commit_callbacks, {
        "region": {"country": "DE"}, "company": {"postal_code": "10623", "tax_id": "de123456789"},
    })

    assert response.status_code == 202
    company = auth_client.get(path(shop, "settings")).data["values"]["company"]
    assert (company["postal_code"], company["tax_id"]) == ("10623", "DE123456789")


def test_pictures_are_not_changed_with_the_settings(auth_client, shop):  # noqa: F811
    response = auth_client.patch(
        path(shop, "settings"), {"branding": {"logo_url": "https://example.com/x.png"}}, format="json",
    )

    # Read-only, so there is nothing to change.
    assert response.status_code == 200
    assert not ShopOperation.objects.filter(shop=shop).exists()


def test_settings_stored_before_these_sections_are_completed(
    auth_client, shop, django_capture_on_commit_callbacks,  # noqa: F811
):
    auth_client.get(path(shop, "settings"))
    stored = ShopSettings.objects.get(shop=shop)
    for section in ("company", "branding"):
        stored.values.pop(section, None)
    stored.save()

    values = auth_client.get(path(shop, "settings")).data["values"]

    assert values["company"]["street"] == "" and values["branding"]["logo_url"] == ""


# --- the API ---


@pytest.mark.parametrize("name", ["logo", "icon"])
def test_a_picture_goes_to_the_shop_and_back_out(
    auth_client, shop, django_capture_on_commit_callbacks, name,  # noqa: F811
):
    response = send(auth_client, shop, name, django_capture_on_commit_callbacks, upload())

    assert response.status_code == 202
    assert response.data["kind"] == f"set_{name}"
    operation = ShopOperation.objects.get(shop=shop)
    assert operation.status == ShopOperation.Status.SUCCEEDED
    # Not kept once it's in the shop.
    assert operation.picture is None
    branding = auth_client.get(path(shop, "settings")).data["values"]["branding"]
    assert branding[f"{name}_url"].startswith(shop.url)
    other = "icon" if name == "logo" else "logo"
    assert branding[f"{other}_url"] == ""

    with django_capture_on_commit_callbacks(execute=True):
        removed = auth_client.delete(path(shop, name))

    assert (removed.status_code, removed.data["kind"]) == (202, f"remove_{name}")
    assert auth_client.get(path(shop, "settings")).data["values"]["branding"][f"{name}_url"] == ""


def test_the_picture_is_made_ready_before_the_shop_gets_it(
    auth_client, shop, monkeypatch, django_capture_on_commit_callbacks,  # noqa: F811
):
    given = []
    monkeypatch.setattr(
        "shops.provisioning.fake.FakeProvisioner.set_logo",
        lambda self, shop, picture: given.append(bytes(picture)),
    )

    send(auth_client, shop, "logo", django_capture_on_commit_callbacks, upload(size=(2400, 600)))

    assert (opened(given[0]).format, opened(given[0]).size) == ("PNG", (800, 200))


def test_a_file_that_is_not_a_picture_is_refused(auth_client, shop):  # noqa: F811
    response = auth_client.post(
        path(shop, "logo"), {"image": SimpleUploadedFile("logo.svg", b"<svg/>")}, format="multipart",
    )
    missing = auth_client.post(path(shop, "logo"), {}, format="multipart")

    assert (response.status_code, list(response.data)) == (400, ["image"])
    assert (missing.status_code, list(missing.data)) == (400, ["image"])
    assert not ShopOperation.objects.filter(shop=shop).exists()


def test_one_change_at_a_time_and_only_in_a_running_shop(auth_client, shop, verified_user):  # noqa: F811
    ShopOperation.objects.create(
        shop=shop, kind=ShopOperation.Kind.UPDATE_SETTINGS, requested_by=verified_user,
        status=ShopOperation.Status.RUNNING,
    )
    assert auth_client.post(path(shop, "logo"), {"image": upload()}, format="multipart").status_code == 409

    ShopOperation.objects.all().delete()
    Shop.objects.filter(pk=shop.pk).update(status=Shop.Status.SUSPENDED)
    assert auth_client.delete(path(shop, "icon")).status_code == 409


def test_pictures_are_the_owner_s(auth_client, shop):  # noqa: F811
    staff = staff_client_for(shop)

    for client in (staff, APIClient()):
        for name in ("logo", "icon"):
            assert client.post(path(shop, name), {"image": upload()}, format="multipart").status_code in (401, 403, 404)
            assert client.delete(path(shop, name)).status_code in (401, 403, 404)
    assert not ShopOperation.objects.filter(shop=shop).exists()


def test_a_failed_change_keeps_no_picture(
    auth_client, shop, settings, django_capture_on_commit_callbacks,  # noqa: F811
):
    settings.FAKE_PROVISIONER_FAIL_AT_STEP = "set_logo"

    send(auth_client, shop, "logo", django_capture_on_commit_callbacks, upload())

    operation = ShopOperation.objects.get(shop=shop)
    assert (operation.status, operation.picture) == (ShopOperation.Status.FAILED, None)
    assert auth_client.get(path(shop, "settings")).data["values"]["branding"]["logo_url"] == ""


def test_pictures_of_changes_that_never_finished_are_dropped(
    auth_client, shop, verified_user, django_capture_on_commit_callbacks,  # noqa: F811
):
    stuck = ShopOperation.objects.create(
        shop=shop, kind=ShopOperation.Kind.SET_LOGO, requested_by=verified_user, picture=png(),
        status=ShopOperation.Status.RUNNING,
    )
    ShopOperation.objects.filter(pk=stuck.pk).update(
        created_at=timezone.now() - services.OPERATION_TIMEOUT - timezone.timedelta(minutes=1),
    )

    with django_capture_on_commit_callbacks(execute=True):
        auth_client.delete(path(shop, "logo"))

    stuck.refresh_from_db()
    assert stuck.picture is None


# --- pictures ---


def test_a_logo_fits_its_size_and_keeps_transparency_without_metadata():
    exif = Picture.Exif()
    exif[0x010F] = "Telefon"
    logo = opened(pictures.logo(upload(size=(1600, 1600), fmt="PNG", mode="RGBA", color=(9, 9, 9, 90), exif=exif)))

    assert (logo.format, logo.mode, logo.size) == ("PNG", "RGBA", (300, 300))
    assert not logo.getexif()
    # A small one isn't blown up, and one without transparency is plain.
    plain = opened(pictures.logo(upload(size=(120, 40))))
    assert (plain.mode, plain.size) == ("RGB", (120, 40))


def test_an_icon_is_square_with_transparent_sides():
    icon = opened(pictures.icon(upload(size=(400, 200))))

    assert icon.size == (512, 512)
    assert icon.getpixel((256, 10))[3] == 0
    assert icon.getpixel((256, 256))[3] == 255
    ico = opened(pictures.ico(pictures.icon(upload(size=(64, 64)))))
    assert ico.format == "ICO"
    assert (16, 16) in ico.info["sizes"] and (48, 48) in ico.info["sizes"]


def test_a_logo_as_shown_and_for_printouts():
    tall, wide = png(size=(300, 300)), png(size=(800, 100))

    assert pictures.shown_size(tall) == (80, 80)
    assert pictures.shown_size(wide) == (240, 30)
    assert pictures.shown_size(png(size=(20, 10))) == (20, 10)
    assert opened(pictures.shown(wide)).size == (240, 30)
    printed = opened(pictures.on_white(png(color=(0, 0, 0, 0))))
    assert (printed.format, printed.getpixel((5, 5))) == ("JPEG", (255, 255, 255))


def test_broken_pictures_are_refused():
    broken = upload()
    broken.file = BytesIO(b"nic")
    with pytest.raises(InvalidPicture):
        pictures.logo(broken)


# --- per platform, against the stand-ins of their tests ---


def files_put(provisioner):
    """{path: (content, owner)} of everything put into the container."""
    result = {}
    for call in provisioner.client.containers.get.return_value.put_archive.call_args_list:
        folder, data = call.args
        with tarfile.open(fileobj=io.BytesIO(data)) as archive:
            for member in archive.getmembers():
                result[f"{folder}/{member.name}"] = (archive.extractfile(member).read(), member.uid)
    return result


def platform(module, provisioner_class, monkeypatch):
    shell = module.Shell()
    monkeypatch.setattr(
        provisioner_class, "_exec",
        lambda self, container, command, user="", environment=None: shell(container, command, user, environment),
    )
    instance = provisioner_class()
    instance.__dict__["client"] = MagicMock()
    return SimpleNamespace(shell=shell, provisioner=instance)


@pytest.fixture
def woo(monkeypatch):
    return platform(test_woocommerce, woocommerce.WooCommerceProvisioner, monkeypatch)


@pytest.fixture
def presta(monkeypatch):
    return platform(test_prestashop, prestashop.PrestaShopProvisioner, monkeypatch)


@pytest.fixture
def mage(monkeypatch):
    result = platform(test_magento, magento.MagentoProvisioner, monkeypatch)
    result.shell.on_magento("sklepownia:run", output=f"{magento.OUTPUT_MARKER}{{}}")
    return result


def dropped(shell):
    """(folder, prefix, keep) of every clean-up of our earlier files."""
    environments = [call.get("env") or call.get("environment") or {} for call in shell.calls]
    return [(env["FOLDER"], env["PREFIX"], env["KEEP"]) for env in environments if "PREFIX" in env]


def test_woocommerce_logo_goes_to_the_media_library_and_fits_the_theme(woo, shop):  # noqa: F811
    picture = png()

    woo.provisioner.set_logo(shop, memoryview(picture))

    [(_, data)] = woo.shell.php("media_handle_sideload")
    assert data["kind"] == "logo" and data["path"] == "/tmp/sklepownia-logo.png"
    assert data["name"].startswith("logo-")
    assert files_put(woo.provisioner) == {"/tmp/sklepownia-logo.png": (picture, 0)}
    assert woo.shell.calls[-2]["args"] == ["rm", "-f", "/tmp/sklepownia-logo.png"]
    assert len(woo.shell.php("ast-header-responsive-logo-width")) == 1


def test_woocommerce_icon_and_removing(woo, shop):  # noqa: F811
    woo.provisioner.set_icon(shop, png())
    woo.provisioner.set_icon(shop, None)

    _, (_, data) = woo.shell.php("media_handle_sideload")
    assert (data["kind"], data["path"]) == ("icon", "")
    assert woo.shell.php("ast-header-responsive-logo-width") == []


def test_woocommerce_company_is_shown_by_our_plugin(woo, shop):  # noqa: F811
    company = {"street": "ul. Prosta 20", "postal_code": "00-850", "city": "Warszawa", "phone": "", "tax_id": "1"}
    values = {**test_woocommerce.settings_values(), "company": company}

    woo.provisioner.apply_settings(shop, {"company": {"city": "Warszawa"}}, values)

    assert woo.shell.options() == {
        "woocommerce_store_address": "ul. Prosta 20", "woocommerce_store_postcode": "00-850",
        "woocommerce_store_city": "Warszawa", "sklepownia_company": {"phone": "", "tax_id": "1"},
    }
    written = [(call["environment"] or {}).get("FILE") for call in woo.shell.calls]
    assert woocommerce.COMPANY_PLUGIN_PATH in written


def test_prestashop_logo_is_there_for_the_header_mail_and_invoices(presta, shop):  # noqa: F811
    presta.provisioner.set_logo(shop, png(size=(800, 200)))

    [(_, names)] = presta.shell.php("PS_IMG_UPDATE_TIME")
    files = files_put(presta.provisioner)
    contents = {key: files[f"/var/www/html/img/{name}"] for key, name in names.items()}
    assert opened(contents["PS_LOGO"][0]).size == (800, 200)
    assert opened(contents["PS_LOGO_MAIL"][0]).size == (240, 60)
    assert opened(contents["PS_LOGO_INVOICE"][0]).format == "JPEG"
    # www-data's, so the panel can replace them.
    assert {owner for _, owner in files.values()} == {33}
    [(folder, prefix, keep)] = dropped(presta.shell)
    assert (folder, prefix) == ("/var/www/html/img", "sklepownia-logo-")
    assert all(name.startswith(keep) for name in names.values()) and len(keep) == len("sklepownia-logo-12345678")


def test_prestashop_without_pictures_goes_back_to_its_own(presta, shop):  # noqa: F811
    presta.provisioner.set_logo(shop, None)
    presta.provisioner.set_icon(shop, None)

    logo, icon = [data for _, data in presta.shell.php("PS_IMG_UPDATE_TIME")]
    assert logo == {"PS_LOGO": "logo.png", "PS_LOGO_MAIL": None, "PS_LOGO_INVOICE": None}
    assert icon == {"PS_FAVICON": "favicon.ico"}
    assert dropped(presta.shell) == [
        ("/var/www/html/img", "sklepownia-logo-", "-"), ("/var/www/html/img", "sklepownia-icon-", "-"),
    ]


def test_prestashop_icon_is_an_ico(presta, shop):  # noqa: F811
    presta.provisioner.set_icon(shop, pictures.icon(upload(size=(64, 64))))

    [(name, (content, _))] = files_put(presta.provisioner).items()
    assert name.endswith(".ico") and opened(content).format == "ICO"


def test_prestashop_company_keeps_the_owner_s_other_details(presta, shop):  # noqa: F811
    presta.shell.on_php("BANK_WIRE_OWNER", output=prestashop.OUTPUT_MARKER + json.dumps(
        {"company": {"details": "BDO 000123\nNIP: 1111111111\n"}}))
    company = {"street": "ul. Prosta 20", "postal_code": "00-850", "city": "Warszawa", "phone": "600",
               "tax_id": "5260001246"}

    presta.provisioner.apply_settings(
        shop, {"company": company}, {"company": company, "region": {"language": "pl_PL"}},
    )

    [(_, data)] = presta.shell.php("PS_SHOP_COUNTRY_ID")
    assert data["details"] == "NIP: 5260001246\nBDO 000123"
    assert data["street"] == "ul. Prosta 20"


@pytest.mark.parametrize(("details", "found"), [
    ("NIP: 5260001246", "5260001246"), ("BDO 1\nnip 526", "526"), ("VAT: GB1", "GB1"), ("KRS 12", ""), (None, ""),
])
def test_prestashop_tax_id_in_the_details(details, found):
    assert prestashop._tax_id(details) == found


def test_magento_logo_for_the_header_and_mail(mage, shop):  # noqa: F811
    mage.provisioner.set_logo(shop, png(size=(800, 200)))

    [config] = mage.shell.runs("config")
    name = config["design/header/logo_src"]
    assert name.startswith("default/sklepownia-logo-")
    assert (config["design/header/logo_width"], config["design/header/logo_height"]) == ("240", "60")
    assert config["design/email/logo"] == name
    media = magento.MEDIA_PATH
    assert set(files_put(mage.provisioner)) == {f"{media}/logo/{name}", f"{media}/email/logo/{name}"}
    assert [keep for _, _, keep in dropped(mage.shell)] == [name.removeprefix("default/")] * 2

    mage.provisioner.set_logo(shop, None)

    assert set(mage.shell.runs("config")[-1].values()) == {""}


def test_magento_icon(mage, shop):  # noqa: F811
    mage.provisioner.set_icon(shop, png(size=(512, 512)))
    mage.provisioner.set_icon(shop, None)

    given, removed = mage.shell.runs("config")
    assert given["design/head/shortcut_icon"].startswith("default/sklepownia-icon-")
    assert removed == {"design/head/shortcut_icon": ""}


def magento_footer(monkeypatch, value):
    monkeypatch.setattr(
        magento.MagentoProvisioner, "_sql",
        lambda self, query, **options: json.dumps({"path": magento.FOOTER_PATH, "value": value}),
    )


def test_magento_company_line_follows_the_owner_s_own_footer(mage, shop, monkeypatch):  # noqa: F811
    magento_footer(monkeypatch, '<p>Własne</p><div class="sklepownia-company" style="x">Stare</div>')
    company = {"street": "Prosta 1 & 2", "postal_code": "00-850", "city": "Warszawa", "phone": "600", "tax_id": "526"}

    mage.provisioner.apply_settings(
        shop, {"company": company}, test_magento.settings_values(company=company),
    )

    [config] = mage.shell.runs("config")
    assert config["general/store_information/merchant_vat_number"] == "526"
    footer = config["design/footer/absolute_footer"]
    assert footer.startswith('<p>Własne</p><div class="sklepownia-company"')
    assert "Palarnia | Prosta 1 &amp; 2, 00-850 Warszawa | tel. 600 | NIP 526</div>" in footer
    assert "Stare" not in footer


def test_magento_the_line_goes_with_the_company(mage, shop, monkeypatch):  # noqa: F811
    magento_footer(monkeypatch, '<div class="sklepownia-company" style="x">Stare</div>')

    mage.provisioner.apply_settings(shop, {"company": {"city": ""}}, test_magento.settings_values())

    [config] = mage.shell.runs("config")
    assert config["design/footer/absolute_footer"] == ""
