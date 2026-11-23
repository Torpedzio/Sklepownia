"""
The shop's product categories, read from and saved in the shop each time like its products (products.py). The app
changes their names and places in the tree; descriptions, pictures, order and visibility stay in the shop's panel.
"""

from dataclasses import dataclass

from . import history
from .models import ShopEvent
from .products import Category, _call
from .remote import NotInShop

# The longest name every platform takes.
MAX_NAME = 120
# PrestaShop refuses them, WooCommerce takes "<…>" for markup and drops it.
REFUSED_CHARACTERS = "<>;=#{}"

# What the app changes in a category, with the history's names for them.
FIELDS = {"name": "Nazwa", "parent": "Kategoria nadrzędna"}


@dataclass(frozen=True)
class TreeCategory(Category):
    # The id of the one it's in; None at the top.
    parent: str | None = None
    # As the shop counts them: WooCommerce only the visible ones right in it, the others with its subcategories'.
    products: int = 0


class CategoryGone(Exception):
    """The shop doesn't have this category (any more)."""


class ParentGone(Exception):
    pass


class ParentInside(Exception):
    """The category itself or one below it."""


class NameTaken(Exception):
    """By another one in the same place."""


class HasSubcategories(Exception):
    pass


def tree(categories):
    """`categories` (in the shop's order) depth first; the ones that lead to no top one are left out."""
    children = {}
    for category in categories:
        children.setdefault(category.parent, []).append(category)
    found = []

    def walk(parent):
        # Popped, so a category is never walked twice.
        for category in children.pop(parent, []):
            found.append(category)
            walk(category.id)

    walk(None)
    return tuple(found)


def read(shop):
    """TreeCategory depth first in the shop's order, without the root ones every product is in."""
    from .provisioning import get_provisioner

    return tree(_call("the categories", shop, get_provisioner(shop.platform).read_categories, shop))


def add(shop, name, parent, actor):
    """The categories read again, with the new one."""
    from .provisioning import get_provisioner

    _check_place(read(shop), None, name, parent)
    _call("a new category", shop, get_provisioner(shop.platform).create_category, shop, name, parent)
    history.record(shop, ShopEvent.Kind.CATEGORY_CREATED, actor, name=name)
    return read(shop)


def change(shop, category_id, changes, actor):
    """Saves `changes` ({field in FIELDS: value}), only what differs from the shop; the categories read again."""
    from .provisioning import get_provisioner

    categories = read(shop)
    category = _find(categories, category_id)
    changes = {field: value for field, value in changes.items() if value != getattr(category, field)}
    if not changes:
        return categories
    name = changes.get("name", category.name)
    _check_place(categories, category, name, changes.get("parent", category.parent))
    _in_shop("a category change", shop, get_provisioner(shop.platform).update_category, shop, category, changes)
    renamed = {"before": category.name} if "name" in changes else {}
    history.record(
        shop, ShopEvent.Kind.CATEGORY_UPDATED, actor, name=name,
        fields=[label for field, label in FIELDS.items() if field in changes], **renamed,
    )
    return read(shop)


def remove(shop, category_id, actor):
    """Its products stay in the shop, in their other categories; the categories read again."""
    from .provisioning import get_provisioner

    categories = read(shop)
    category = _find(categories, category_id)
    if any(other.parent == category.id for other in categories):
        raise HasSubcategories()
    _in_shop("a category deletion", shop, get_provisioner(shop.platform).delete_category, shop, category)
    history.record(shop, ShopEvent.Kind.CATEGORY_DELETED, actor, name=category.name)
    return read(shop)


def _in_shop(what, shop, function, *args):
    try:
        _call(what, shop, function, *args)
    except NotInShop:
        # Deleted in the panel since it was read.
        raise CategoryGone() from None


def _find(categories, category_id):
    for category in categories:
        if category.id == category_id:
            return category
    raise CategoryGone()


def _check_place(categories, category, name, parent):
    """Checked here, as PrestaShop saves even a category put inside itself."""
    parents = {other.id: other.parent for other in categories}
    if parent is not None and parent not in parents:
        raise ParentGone()
    above = parent
    while category is not None and above is not None:
        if above == category.id:
            raise ParentInside()
        above = parents[above]
    for other in categories:
        if other != category and other.parent == parent and other.name.casefold() == name.casefold():
            raise NameTaken()
