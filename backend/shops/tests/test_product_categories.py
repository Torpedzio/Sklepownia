import pytest

from shops import history, product_categories
from shops.models import Shop, ShopEvent
from shops.platforms.magento import MagentoProvisioner
from shops.platforms.prestashop import PrestaShopProvisioner
from shops.platforms.woocommerce import WooCommerceProvisioner
from shops.product_categories import TreeCategory, tree
from shops.remote import NotInShop, ShopApiError, ShopUnavailable
from shops.tests.test_orders import Api
from shops.tests.test_products import (  # noqa: F401 (fixtures)
    PRESTA_BODIES, WOO_PRODUCT, platform_shop, products_path, shop, staff_client_for, with_api,
)

pytestmark = pytest.mark.django_db


def categories_path(shop, id=""):
    return products_path(shop, f"categories/{id and f'{id}/'}")


def names(response):
    return [(category["name"], category["parent"]) for category in response.data["categories"]]


def events(shop):
    return [
        (event.kind, history.detail(event))
        for event in shop.events.filter(kind__startswith="category_").order_by("pk")
    ]


# --- reading ---


def test_the_categories_as_a_tree_with_their_products(auth_client, shop):
    response = auth_client.get(categories_path(shop))

    assert response.status_code == 200
    assert response.data["categories"] == [
        {"id": "1", "name": "Prezenty", "parent": None, "products": 20},
        {"id": "2", "name": "Dom", "parent": None, "products": 20},
        {"id": "3", "name": "Kuchnia", "parent": "2", "products": 20},
    ]


def test_the_tree_is_depth_first_without_what_leads_to_no_top():
    rows = [
        TreeCategory("6", "Herbata"), TreeCategory("7", "Ziarnista", parent="5"), TreeCategory("5", "Kawa"),
        # A loop PrestaShop lets in, and one below a category that isn't listed.
        TreeCategory("8", "A", parent="9"), TreeCategory("9", "B", parent="8"), TreeCategory("10", "C", parent="99"),
    ]

    assert [category.id for category in tree(rows)] == ["6", "5", "7"]


# --- adding, changing and deleting ---


def test_the_staff_adds_one_at_the_top_and_one_inside(auth_client, shop):
    staff = staff_client_for(shop)
    top = staff.post(categories_path(shop), {"name": "  Nowości "}, format="json")
    inside = staff.post(categories_path(shop), {"name": "Filiżanki", "parent": "3"}, format="json")

    assert (top.status_code, inside.status_code) == (201, 201)
    assert names(inside) == [
        ("Prezenty", None), ("Dom", None), ("Kuchnia", "2"), ("Filiżanki", "3"), ("Nowości", None),
    ]
    assert events(shop) == [("category_created", "Nowości"), ("category_created", "Filiżanki")]
    assert shop.events.filter(kind=ShopEvent.Kind.CATEGORY_CREATED).first().actor.email == "pomocnik@example.com"


def test_a_name_is_unique_in_its_place_only(auth_client, shop):
    taken = auth_client.post(categories_path(shop), {"name": "dom"}, format="json")
    elsewhere = auth_client.post(categories_path(shop), {"name": "Dom", "parent": "1"}, format="json")

    assert taken.status_code == 400 and "name" in taken.data
    assert elsewhere.status_code == 201


@pytest.mark.parametrize("body, field", [
    ({}, "name"), ({"name": "  "}, "name"), ({"name": "x" * 121}, "name"), ({"name": "Kawa <b>"}, "name"),
    ({"name": "Kawa", "parent": "x"}, "parent"), ({"name": "Kawa", "parent": "99"}, "parent"),
])
def test_wrong_fields_are_refused(auth_client, shop, body, field):
    response = auth_client.post(categories_path(shop), body, format="json")

    assert response.status_code == 400
    assert list(response.data) == [field]


def test_renaming_and_moving_are_recorded(auth_client, shop):
    renamed = auth_client.patch(categories_path(shop, "1"), {"name": "Upominki"}, format="json")
    moved = auth_client.patch(categories_path(shop, "3"), {"parent": "1", "name": "Kuchnia"}, format="json")
    both = auth_client.patch(categories_path(shop, "3"), {"parent": None, "name": "Do kuchni"}, format="json")

    assert names(renamed)[0] == ("Upominki", None)
    assert names(moved) == [("Upominki", None), ("Kuchnia", "1"), ("Dom", None)]
    assert names(both) == [("Upominki", None), ("Dom", None), ("Do kuchni", None)]
    assert events(shop) == [
        ("category_updated", "Prezenty → Upominki"),
        ("category_updated", "Kuchnia: Kategoria nadrzędna"),
        ("category_updated", "Kuchnia → Do kuchni: Kategoria nadrzędna"),
    ]


def test_nothing_changed_saves_nothing(auth_client, shop, settings):
    settings.FAKE_PROVISIONER_FAIL_AT_STEP = "update_category"
    response = auth_client.patch(categories_path(shop, "3"), {"name": "Kuchnia", "parent": "2"}, format="json")

    assert response.status_code == 200
    assert events(shop) == []


def test_a_category_never_lands_inside_itself(auth_client, shop):
    itself = auth_client.patch(categories_path(shop, "2"), {"parent": "2"}, format="json")
    below = auth_client.patch(categories_path(shop, "2"), {"parent": "3"}, format="json")
    gone = auth_client.patch(categories_path(shop, "2"), {"parent": "99"}, format="json")

    for response in (itself, below, gone):
        assert response.status_code == 400 and "parent" in response.data


def test_moving_where_the_name_is_taken(auth_client, shop):
    auth_client.post(categories_path(shop), {"name": "Kuchnia"}, format="json")
    response = auth_client.patch(categories_path(shop, "3"), {"parent": None}, format="json")

    assert response.status_code == 400 and "name" in response.data


def test_only_the_owner_deletes_one_without_subcategories(auth_client, shop):
    assert staff_client_for(shop).delete(categories_path(shop, "3")).status_code == 403
    assert auth_client.delete(categories_path(shop, "2")).status_code == 409

    response = auth_client.delete(categories_path(shop, "3"))

    assert response.status_code == 200
    assert names(response) == [("Prezenty", None), ("Dom", None)]
    assert events(shop) == [("category_deleted", "Kuchnia")]
    product = auth_client.get(products_path(shop, "40/")).data
    assert [category["id"] for category in product["categories"]] == ["2"]


def test_a_missing_category_is_a_404(auth_client, shop):
    assert auth_client.patch(categories_path(shop, "99"), {"name": "X"}, format="json").status_code == 404
    assert auth_client.delete(categories_path(shop, "99")).status_code == 404


def test_one_deleted_in_the_panel_meanwhile_is_a_404(auth_client, shop, monkeypatch):
    from shops.provisioning.fake import FakeProvisioner

    def gone(self, shop, category):
        raise NotInShop("Nie ma tego w sklepie.")

    monkeypatch.setattr(FakeProvisioner, "delete_category", gone)
    response = auth_client.delete(categories_path(shop, "1"))

    assert response.status_code == 404
    assert "kategorii" in response.data["detail"]


@pytest.mark.parametrize("step, call", [
    ("create_category", lambda client, shop: client.post(categories_path(shop), {"name": "X"}, format="json")),
    ("update_category", lambda client, shop: client.patch(categories_path(shop, "1"), {"name": "X"}, format="json")),
    ("delete_category", lambda client, shop: client.delete(categories_path(shop, "1"))),
])
def test_a_refusal_by_the_shop_is_a_503_without_history(auth_client, shop, settings, step, call):
    settings.FAKE_PROVISIONER_FAIL_AT_STEP = step

    assert call(auth_client, shop).status_code == 503
    assert events(shop) == []


def test_writes_need_a_running_shop(auth_client, shop):
    shop.status = Shop.Status.SUSPENDED
    shop.save()

    assert auth_client.post(categories_path(shop), {"name": "X"}, format="json").status_code == 409
    assert auth_client.patch(categories_path(shop, "1"), {"name": "X"}, format="json").status_code == 409
    assert auth_client.delete(categories_path(shop, "1")).status_code == 409


# --- per platform, against a stand-in for the shop's API ---


def test_woocommerce_categories(platform_shop):
    first = [{"id": id, "name": f"K{id}", "parent": 0, "count": 1} for id in range(1, 101)]
    second = [{"id": 101, "name": "Kawa &amp; herbata", "parent": 1, "count": 0},
              {"id": 102, "name": "Bez góry", "parent": 999, "count": 0}]
    provisioner, api = with_api(WooCommerceProvisioner, {})
    pages = []

    def get(path, params):
        pages.append(params["page"])
        assert params["hide_empty"] is False
        return first if params["page"] == 1 else second

    api.get = get
    found = provisioner.read_categories(platform_shop)

    assert pages == [1, 2]
    assert found[0] == TreeCategory("1", "K1", parent=None, products=1)
    assert found[100:] == (
        TreeCategory("101", "Kawa & herbata", parent="1"), TreeCategory("102", "Bez góry"),
    )


def test_woocommerce_a_product_s_category_name_is_unescaped(platform_shop):
    row = {**WOO_PRODUCT, "categories": [{"id": 16, "name": "Kawa &amp; herbata"}]}
    provisioner, _ = with_api(WooCommerceProvisioner, {"products/31": row})

    assert provisioner.read_product(platform_shop, "31").categories[0].name == "Kawa & herbata"


def test_woocommerce_writes(platform_shop):
    provisioner, api = with_api(WooCommerceProvisioner, {})
    category = TreeCategory("16", "Kawa")

    provisioner.create_category(platform_shop, "Kawa", None)
    provisioner.create_category(platform_shop, "Ziarnista", "16")
    provisioner.update_category(platform_shop, category, {"name": "Kawy"})
    provisioner.update_category(platform_shop, category, {"parent": None})
    provisioner.delete_category(platform_shop, category)

    assert api.writes == [
        ("POST", "products/categories", {"name": "Kawa", "parent": 0}),
        ("POST", "products/categories", {"name": "Ziarnista", "parent": 16}),
        ("PUT", "products/categories/16", {"name": "Kawy"}),
        ("PUT", "products/categories/16", {"parent": 0}),
        ("DELETE", "products/categories/16", None),
    ]


class PrestaApi(Api):
    """The menu's setting and the products pointing at a category as their main one, besides the usual bodies."""

    menu = [{"id": 70, "value": "CAT3,CAT5"}]
    in_category = []

    def get(self, path, params=None):
        params = params or {}
        if path == "configurations" and params.get("filter[name]") == "[MOD_BLOCKTOPMENU_ITEMS]":
            return {"configurations": self.menu}
        if path == "products":
            return {"products": [{"id": id} for id in self.in_category]}
        return super().get(path, params)


@pytest.fixture
def presta(platform_shop):
    provisioner = PrestaShopProvisioner()
    api = PrestaApi(PRESTA_BODIES, {"categories": {"category": {"id": "9"}}})
    provisioner.api = lambda shop: api
    return provisioner, api


def menu_writes(api):
    return [write[2]["configuration"]["value"] for write in api.writes if write[1] == "configurations/70"]


def test_prestashop_categories_below_home(platform_shop):
    provisioner, _ = with_api(PrestaShopProvisioner, {**PRESTA_BODIES, "categories": {"categories": [
        {"id": 1, "name": "Root", "id_parent": 0, "position": 0, "nb_products_recursive": "-1"},
        {"id": 2, "name": "Strona główna", "id_parent": 1, "position": 0, "nb_products_recursive": "7"},
        {"id": 6, "name": "Herbata", "id_parent": 2, "position": 1, "nb_products_recursive": "-1"},
        {"id": 5, "name": "Kawa", "id_parent": 2, "position": 0, "nb_products_recursive": "4"},
        {"id": 7, "name": "Ziarnista", "id_parent": 5, "position": 0, "nb_products_recursive": "2"},
    ]}})

    assert product_categories.tree(provisioner.read_categories(platform_shop)) == (
        TreeCategory("5", "Kawa", products=4), TreeCategory("7", "Ziarnista", parent="5", products=2),
        TreeCategory("6", "Herbata"),
    )


def test_prestashop_a_new_top_category_goes_to_the_menu_which_is_then_refreshed(presta, platform_shop):
    provisioner, api = presta
    provisioner.create_category(platform_shop, "Łyżki", None)

    created, menu, refresh = api.writes
    assert created == ("POST", "categories", {"category": {
        "id_parent": "2", "active": 1, "name": {"1": "Łyżki"}, "link_rewrite": {"1": "lyzki"},
    }})
    assert menu[2]["configuration"]["value"] == "CAT3,CAT5,CAT9"
    # The webservice refuses the setting's own 0000-00-00.
    assert menu[2]["configuration"]["date_add"].startswith("20")
    assert refresh == ("PATCH", "categories/9", {"category": {"id": 9, "active": 1}})


def test_prestashop_a_new_subcategory_leaves_the_menu(presta, platform_shop):
    provisioner, api = presta
    provisioner.create_category(platform_shop, "Ziarnista", "5")

    assert [write[1] for write in api.writes] == ["categories"]
    assert api.writes[0][2]["category"]["id_parent"] == "5"


def test_prestashop_a_move_takes_it_out_of_the_menu_or_puts_it_there(presta, platform_shop):
    provisioner, api = presta
    provisioner.update_category(platform_shop, TreeCategory("5", "Kawa"), {"name": "Kawy"})
    provisioner.update_category(platform_shop, TreeCategory("5", "Kawy"), {"parent": "3"})
    provisioner.update_category(platform_shop, TreeCategory("7", "Ziarnista", parent="5"), {"parent": None})

    assert menu_writes(api) == ["CAT3", "CAT3,CAT5,CAT7"]
    assert [write[2]["category"] for write in api.writes if write[1].startswith("categories/")] == [
        {"id": 5, "name": {"1": "Kawy"}}, {"id": 5, "id_parent": "3"}, {"id": 7, "id_parent": "2"},
    ]
    # The menu first: saving the category refreshes it.
    assert api.writes[-2][1] == "configurations/70"


def test_prestashop_products_of_a_deleted_main_category_get_the_home_one(presta, platform_shop):
    provisioner, api = presta
    api.in_category = list(range(1, 151))
    provisioner.delete_category(platform_shop, TreeCategory("5", "Kawa"))

    batches = [write[2]["product"] for write in api.writes if write[:2] == ("PATCH", "products")]
    assert [len(batch) for batch in batches] == [100, 50]
    assert batches[0][0] == {"id": 1, "id_category_default": "2"}
    assert menu_writes(api) == ["CAT3"]
    assert api.writes[-1] == ("DELETE", "categories/5", None)


def test_prestashop_a_menu_that_cannot_be_changed_does_not_stop_the_category(presta, platform_shop):
    provisioner, api = presta
    api.menu = []
    provisioner.create_category(platform_shop, "Łyżki", None)
    assert [write[1] for write in api.writes] == ["categories"]

    def refuse(path, params=None):
        if path == "configurations" and "MENU" in params["filter[name]"]:
            raise ShopApiError("Sklep zwrócił błąd 500.")
        return PrestaApi.get(api, path, params)

    api.get = refuse
    provisioner.delete_category(platform_shop, TreeCategory("5", "Kawa"))
    assert api.writes[-1] == ("DELETE", "categories/5", None)


def test_prestashop_several_rows_in_one_xml():
    from shops.remote.prestashop import PrestaShopApi

    api = object.__new__(PrestaShopApi)
    sent = {}
    api.request = lambda method, path, **kwargs: sent.update(kwargs)
    api.send_xml("PATCH", "products", "product", [{"id": 1}, {"id": 2}])

    assert b"<prestashop><product><id>1</id></product><product><id>2</id></product></prestashop>" in sent["data"]


def test_magento_categories_below_the_store_root(platform_shop):
    provisioner, _ = with_api(MagentoProvisioner, {"categories": {"id": 1, "level": 0, "children_data": [
        {"id": 2, "level": 1, "name": "Default Category", "product_count": 9, "children_data": [
            {"id": 3, "level": 2, "name": "Kawa", "product_count": 4, "children_data": [
                {"id": 5, "level": 3, "name": "Ziarnista", "product_count": 1}]},
            {"id": 4, "level": 2, "name": "Herbata", "children_data": []},
        ]},
    ]}})

    assert provisioner.read_categories(platform_shop) == (
        TreeCategory("3", "Kawa", products=4), TreeCategory("5", "Ziarnista", parent="3", products=1),
        TreeCategory("4", "Herbata"),
    )


def test_magento_writes(platform_shop):
    provisioner, api = with_api(MagentoProvisioner, {})
    category = TreeCategory("5", "Kawa")

    provisioner.create_category(platform_shop, "Kawa", None)
    provisioner.update_category(platform_shop, category, {"name": "Kawy", "parent": "3"})
    provisioner.update_category(platform_shop, category, {"parent": None})
    provisioner.delete_category(platform_shop, category)

    assert api.writes == [
        ("POST", "categories", {"category": {
            "name": "Kawa", "parent_id": 2, "is_active": True, "include_in_menu": True,
        }}),
        ("PUT", "categories/5/move", {"parentId": 3}),
        ("PUT", "categories/5", {"category": {"name": "Kawy"}}),
        ("PUT", "categories/5/move", {"parentId": 2}),
        ("DELETE", "categories/5", None),
    ]


def test_magento_a_taken_address_is_tried_once_more_with_another(platform_shop, monkeypatch):
    monkeypatch.setattr("shops.platforms.magento_products.secrets.token_hex", lambda size: "a1b2c3")
    provisioner, api = with_api(MagentoProvisioner, {})
    bodies = []

    def post(path, json=None):
        bodies.append(json["category"])
        if len(bodies) == 1:
            raise ShopApiError("Sklep zwrócił błąd: URL key for specified store already exists.")

    api.post = post
    provisioner.create_category(platform_shop, "Łyżki!", "3")

    assert bodies[1]["custom_attributes"] == [{"attribute_code": "url_key", "value": "lyzki-a1b2c3"}]

    def unreachable(path, json=None):
        bodies.append(json)
        raise ShopUnavailable("Nie da się połączyć ze sklepem.")

    api.post = unreachable
    with pytest.raises(ShopUnavailable):
        provisioner.create_category(platform_shop, "Łyżki", "3")
    assert len(bodies) == 3
