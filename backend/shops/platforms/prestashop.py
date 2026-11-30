"""PrestaShop: the official image, installed with its CLI installer and configured by PHP run inside the shop."""

import base64
import json
import logging
import re
import secrets
import string
from datetime import datetime
from decimal import Decimal
from pathlib import Path

from django.conf import settings

from .. import pictures
from ..categories import category_names
from ..choices import COUNTRY_TIMEZONES
from ..models import ShopTemplate
from ..orders import (
    Order, OrderDetail, OrderLine, Status as OrderStatus, actions_for, amount, customer_label, from_timestamp,
    full_name, quantity,
)
from ..shop_settings import OPERATORS
from . import Platform
from ..provisioning import packages
from ..provisioning.base import ProductCount, ProvisioningError
from ..provisioning.container import (
    FILES_PATH, CommandError, ContainerProvisioner, container_name, db_name, mail_relay,
)
from ..provisioning.packages import Package
from ..remote import KEY_NAME, ShopApiError
from ..remote.prestashop import PrestaShopApi
from .prestashop_customers import PrestaShopCustomers, _address, _zone_named
from .prestashop_discounts import PrestaShopDiscounts
from .prestashop_products import PrestaShopProducts, _first, _rows

logger = logging.getLogger(__name__)

SAMPLE_PRODUCT_CATEGORIES = 3
SAMPLE_PRODUCTS_PER_CATEGORY = 2
TABLE_PREFIX = "ps_"

# Output after this marker is the result, so notices PrestaShop might print before it don't break parsing.
OUTPUT_MARKER = "@@sklepownia@@"
# Ids of the sample products, so they can be removed without touching the owner's (and with no visible marker).
SAMPLE_PRODUCTS_KEY = "SKLEPOWNIA_SAMPLE_PRODUCTS"

# No auto-install: install_prestashop runs the installer itself, with the shop's settings.
CONTAINER_ENV = {"PS_INSTALL_AUTO": "0", "PS_DEV_MODE": "0", "PS_DEMO_MODE": "0", "PS_ERASE_DB": "0"}

# Installer language codes for our WordPress-style locales.
LANGUAGES = {"pl_PL": "pl", "en_US": "en", "de_DE": "de"}

# The localization/ pack that brings each currency's name, symbol and format.
CURRENCY_LOCALIZATION = {"PLN": "pl", "EUR": "de", "USD": "us", "GBP": "gb"}

# Payment modules the app turns on and off; cheques are switched off for good.
WIRE_MODULE = "ps_wirepayment"
COD_MODULE = "ps_cashondelivery"
CHEQUE_MODULE = "ps_checkpayment"
# Our module that sends the shop's e-mail from the platform's address (see MAIL_PHP).
MAIL_MODULE = "sklepowniamail"
MAIL_MODULE_FILE = Path(__file__).parent / "files" / "prestashop" / MAIL_MODULE / f"{MAIL_MODULE}.php"
# Modules that fill a new shop's home page with demo slides and lorem ipsum.
DEMO_MODULES = ["ps_imageslider", "ps_customtext", "ps_banner"]
REVIEWS_MODULE = "productcomments"
# {"courier"|"free"|"pickup": carrier reference} of the carriers the app sets.
CARRIERS_KEY = "SKLEPOWNIA_CARRIERS"
# What customers see, in the shop's language: (name, delivery note).
CARRIER_TITLES = {
    "pl_PL": {
        "courier": ("Kurier", "Przesyłka kurierska"), "free": ("Darmowa dostawa", "Przesyłka kurierska bez opłat"),
        "pickup": ("Odbiór osobisty", "Odbiór w sklepie"),
    },
    "en_US": {
        "courier": ("Courier", "Courier delivery"), "free": ("Free shipping", "Courier delivery at no cost"),
        "pickup": ("Local pickup", "Pick up in store"),
    },
    "de_DE": {
        "courier": ("Kurier", "Paketversand"), "free": ("Kostenloser Versand", "Paketversand ohne Kosten"),
        "pickup": ("Abholung", "Abholung im Geschäft"),
    },
}
# Prices up to this are one range.
MAX_PRICE = 999_999_999

# Installed the first time the owner turns the operator on.
ONLINE_PAYMENTS = {
    "przelewy24": Package(
        title="modułu Przelewy24",
        folder="przelewy24payment",
        version="1.2.1",
        url="https://www.przelewy24.pl/storage/app/media/do-pobrania/gotowe-wtyczki/prestashop/release/"
        "przelewy24_prestashop1.7.6-9_1.2.1_p24.zip",
        sha256="eaf261598e4a1eb85ddc88be8aabcafe3ab02c03841a236247266f02465d0df1",
    ),
    "payu": Package(
        title="modułu PayU",
        folder="payu",
        version="3.6.1",
        url="https://github.com/PayU-EMEA/plugin_prestashop/releases/download/v3.6.1/payu_prestashop_plugin_3.6.1.zip",
        sha256="1f66c1dcb26dedb37899eaf197a2262843233b49878fea4e7c702d328666b22e",
    ),
}

# Runs before every script: default shop, language and first employee as the context; `$d` is the data (see _php).
BOOTSTRAP_PHP = """
require '%(root)s/config/config.inc.php';
$context = Context::getContext();
$context->shop = new Shop((int) Configuration::get('PS_SHOP_DEFAULT'));
Shop::setContext(Shop::CONTEXT_SHOP, (int) $context->shop->id);
$context->language = new Language((int) Configuration::get('PS_LANG_DEFAULT'));
$context->employee = new Employee((int) Db::getInstance()->getValue(
    'SELECT id_employee FROM ' . _DB_PREFIX_ . 'employee WHERE id_profile = ' . (int) _PS_ADMIN_PROFILE_ . ' ORDER BY id_employee'
));
$names = function ($text) { $r = array(); foreach (Language::getIDs(false) as $id) { $r[$id] = $text; } return $r; };
function sklepownia_module($name, $enabled) {
    $module = Module::getInstanceByName($name);
    if (!$module) { return; }
    if ($enabled && !Module::isInstalled($name)) { $module->install(); }
    if (!Module::isInstalled($name)) { return; }
    if ($enabled) { $module->enable(); } else { $module->disable(); }
}
""" % {"root": FILES_PATH}

# Some services (currencies) need the Symfony kernel of the back office.
KERNEL_PHP = "global $kernel; $kernel = new AdminKernel('prod', false); $kernel->boot();"

# A key with every method on every resource, replacing the platform's earlier one.
WEBSERVICE_PHP = """
Configuration::updateValue('PS_WEBSERVICE', 1);
$old = Db::getInstance()->executeS('SELECT id_webservice_account FROM `' . _DB_PREFIX_ . 'webservice_account`'
    . " WHERE description = '" . pSQL($d['name']) . "'");
foreach ($old as $row) { (new WebserviceKey((int) $row['id_webservice_account']))->delete(); }
$key = new WebserviceKey();
$key->key = $d['key'];
$key->description = $d['name'];
$key->active = 1;
$key->add();
$methods = array_fill_keys(['GET', 'PUT', 'POST', 'PATCH', 'DELETE', 'HEAD'], 1);
$resources = array_keys(WebserviceRequest::getResources());
WebserviceKey::setPermissionForAccount($key->id, array_fill_keys($resources, $methods));
"""

ADMIN_PHP = """
$employee = $context->employee;
$employee->email = $d['email'];
$employee->passwd = PrestaShop\\PrestaShop\\Adapter\\ServiceLocator::get('\\\\PrestaShop\\\\PrestaShop\\\\Core\\\\Crypto\\\\Hashing')
    ->hash($d['password']);
$employee->update();
Db::getInstance()->delete('employee_session', 'id_employee = ' . (int) $employee->id);
"""

# Needs the kernel. A currency the shop lacks comes from a localization pack shipped with PrestaShop.
CURRENCY_PHP = """
$id = (int) Currency::getIdByIsoCode($d['currency'], 0, true);
if (!$id) {
    $pack = new LocalizationPack();
    $pack->loadLocalisationPack(file_get_contents(_PS_ROOT_DIR_ . '/localization/' . $d['currency_pack'] . '.xml'), array('currencies'), true);
    $id = (int) Currency::getIdByIsoCode($d['currency'], 0, true);
}
if ($id) {
    $currency = new Currency($id);
    if (!$currency->active) { $currency->active = 1; $currency->update(); }
    Configuration::updateValue('PS_CURRENCY_DEFAULT', $id);
}
"""

CONFIGURE_SHOP_PHP = CURRENCY_PHP + """
foreach ($d['config'] as $key => $value) { Configuration::updateValue($key, $value); }
sklepownia_module('%(cheque)s', false);
sklepownia_module('%(wire)s', false);
sklepownia_module('%(cod)s', false);
// Demo content of the home page (slides, lorem ipsum, banner); the owner adds their own in the panel.
foreach ($d['demo_modules'] as $name) { sklepownia_module($name, false); }
echo "\\n%(marker)s" . Currency::getDefaultCurrency()->iso_code;
""" % {"cheque": CHEQUE_MODULE, "wire": WIRE_MODULE, "cod": COD_MODULE, "marker": OUTPUT_MARKER}

CATEGORIES_PHP = """
$lang = (int) $context->language->id;
$home = (int) Configuration::get('PS_HOME_CATEGORY');
$ids = array();
foreach ($d['names'] as $name) {
    $found = Category::searchByNameAndParentCategoryId($lang, $name, $home);
    if ($found) { $ids[] = (int) $found['id_category']; continue; }
    $category = new Category();
    $category->name = $names($name);
    $category->link_rewrite = $names(Tools::str2url($name));
    $category->id_parent = $home;
    $category->active = 1;
    $category->add();
    $ids[] = (int) $category->id;
}
$samples = array();
$has_products = (int) Db::getInstance()->getValue('SELECT COUNT(*) FROM ' . _DB_PREFIX_ . 'product') > 0;
if ($d['samples'] && !$has_products) {
    $number = 1;
    foreach (array_slice($ids, 0, $d['sample_categories']) as $category_id) {
        for ($i = 0; $i < $d['per_category']; $i++) {
            $name = 'Przykładowy produkt ' . $number;
            $product = new Product();
            $product->name = $names($name);
            $product->link_rewrite = $names(Tools::str2url($name));
            $product->description = $names($d['description']);
            $product->price = $number * 25 + 24.99;
            $product->id_category_default = $category_id;
            $product->active = 1;
            $product->visibility = 'both';
            $product->add();
            // On the home category too, so the home page shows them.
            $product->addToCategories(array($home, $category_id));
            StockAvailable::setQuantity($product->id, 0, 100);
            $samples[] = (int) $product->id;
            $number++;
        }
    }
    Configuration::updateValue('%(samples)s', json_encode($samples));
}
echo "\\n%(marker)s" . json_encode($ids);
""" % {"samples": SAMPLE_PRODUCTS_KEY, "marker": OUTPUT_MARKER}

NAVIGATION_PHP = """
$db = Db::getInstance();
$home = (int) Configuration::get('PS_HOME_CATEGORY');
$items = array();
foreach (Category::getChildren($home, (int) $context->language->id, true) as $category) {
    $items[] = 'CAT' . (int) $category['id_category'];
}
Configuration::updateValue('MOD_BLOCKTOPMENU_ITEMS', implode(',', $items));
$facets = Module::getInstanceByName('ps_facetedsearch');
if ($facets && Module::isInstalled('ps_facetedsearch')) {
    // The module's own default template only covers products with combinations, so ours is made here:
    // categories, price and availability on the home page, every category and the product listings.
    if (!(int) $db->getValue('SELECT COUNT(*) FROM ' . _DB_PREFIX_ . 'layered_filter')) {
        $checkbox = array('filter_type' => 0, 'filter_show_limit' => 0);
        $controllers = array_values(array_diff(array_keys($facets->getSupportedControllers()), array('search')));
        $categories = array_map('intval', array_column($db->executeS(
            'SELECT id_category FROM ' . _DB_PREFIX_ . 'category WHERE id_category != ' . (int) Configuration::get('PS_ROOT_CATEGORY')
        ), 'id_category'));
        $filters = array(
            'categories' => $categories,
            'controllers' => $controllers,
            'shop_list' => Shop::getShops(false, null, true),
            'layered_selection_subcategories' => $checkbox,
            'layered_selection_price_slider' => $checkbox,
            'layered_selection_stock' => $checkbox,
        );
        $db->insert('layered_filter', array(
            'name' => pSQL($d['template_name']),
            'filters' => pSQL(serialize($filters)),
            'n_categories' => count($categories),
            'date_add' => date('Y-m-d H:i:s'),
        ));
        $id = (int) $db->Insert_ID();
        foreach (Shop::getShops(false, null, true) as $shop_id) {
            $db->insert('layered_filter_shop', array('id_layered_filter' => $id, 'id_shop' => (int) $shop_id));
        }
    }
    $facets->buildLayeredCategories();
    $facets->fullPricesIndexProcess();
}
Tools::clearAllCache();
"""

THEME_PHP = """
// A theme turns its modules on, also the demo ones off in this shop.
$off = array_filter($d['demo_modules'], function ($name) {
    return !Module::isInstalled($name) || !Module::isEnabled($name);
});
$manager = (new PrestaShop\\PrestaShop\\Core\\Addon\\Theme\\ThemeManagerBuilder($context, Db::getInstance()))->build();
if ($context->shop->theme_name !== $d['theme'] && !$manager->enable($d['theme'])) {
    throw new Exception('Theme ' . $d['theme'] . ' could not be enabled');
}
foreach ($off as $name) { sklepownia_module($name, false); }
Tools::clearSf2Cache();
Tools::clearAllCache();
"""

# For the default currency (both operators keep an account per currency). Keys are only checked, not read.
ONLINE_PAYMENTS_PHP = """
function sklepownia_online_payments($installed) {
    $context = Context::getContext();
    $db = Db::getInstance();
    $currency = new Currency((int) Configuration::get('PS_CURRENCY_DEFAULT'));
    $przelewy24 = array(
        'active' => $installed('przelewy24payment'), 'sandbox' => false, 'merchant_id' => '', 'keys' => false,
    );
    if (Module::isInstalled('przelewy24payment')) {
        $account = $db->getRow('SELECT id_account, test_mode FROM ' . _DB_PREFIX_ . 'przelewy24_account'
            . ' WHERE id_shop = ' . (int) $context->shop->id . ' AND id_currency = ' . (int) $currency->id);
        if ($account) {
            $przelewy24['sandbox'] = (bool) $account['test_mode'];
            $credentials = $db->getRow('SELECT * FROM ' . _DB_PREFIX_ . 'przelewy24_credentials_config'
                . ' WHERE id_account = ' . (int) $account['id_account']
                . ' AND test_mode = ' . (int) $account['test_mode']);
            if ($credentials) {
                $przelewy24['merchant_id'] = (string) $credentials['id_merchant'];
                $przelewy24['keys'] = $credentials['salt'] !== '' && $credentials['api_key'] !== '';
            }
        }
    }
    $sandbox = (bool) Configuration::get('PAYU_SANDBOX');
    $payu_value = function ($name) use ($currency, $sandbox) {
        $values = Tools::unSerialize((string) Configuration::get(($sandbox ? 'SANDBOX_' : '') . $name));
        return is_array($values) && isset($values[$currency->iso_code]) ? (string) $values[$currency->iso_code] : '';
    };
    $payu = array(
        'active' => $installed('payu'),
        'sandbox' => $sandbox,
        'pos_id' => $payu_value('PAYU_MC_POS_ID'),
        'client_id' => $payu_value('PAYU_MC_OAUTH_CLIENT_ID'),
        'keys' => $payu_value('PAYU_MC_SIGNATURE_KEY') !== '' && $payu_value('PAYU_MC_OAUTH_CLIENT_SECRET') !== '',
    );
    return array('przelewy24' => $przelewy24, 'payu' => $payu);
}
"""

# Ours (and PrestaShop's own pickup) are kept by reference: editing one in the panel makes a new carrier with the same
# reference. A carrier has one price range: from `from` up, so free shipping is offered only above its amount.
CARRIERS_PHP = """
function sklepownia_carrier_references() {
    $refs = json_decode((string) Configuration::get('%(option)s'), true);
    if (!is_array($refs)) { $refs = array(); }
    if (!isset($refs['pickup'])) {
        $own = Carrier::getCarrierByReference(1);
        if ($own && $own->is_free && !$own->external_module_name) { $refs['pickup'] = 1; }
    }
    return $refs;
}
function sklepownia_carriers() {
    $result = array();
    foreach (sklepownia_carrier_references() as $key => $reference) {
        $carrier = Carrier::getCarrierByReference((int) $reference);
        if (!$carrier) { continue; }
        $range = Db::getInstance()->getRow('SELECT r.delimiter1, d.price FROM ' . _DB_PREFIX_ . 'range_price r'
            . ' JOIN ' . _DB_PREFIX_ . 'delivery d ON d.id_range_price = r.id_range_price'
            . ' WHERE r.id_carrier = ' . (int) $carrier->id . ' ORDER BY r.delimiter1');
        $result[$key] = array(
            'active' => (bool) $carrier->active,
            'from' => $range ? $range['delimiter1'] : null,
            'price' => $range ? $range['price'] : null,
        );
    }
    return $result;
}
""" % {"option": CARRIERS_KEY}

SHIPPING_PHP = """
// $d: {carriers: {courier|free|pickup: {active, name, delay, from, price}}}; ours are kept by reference.
$db = Db::getInstance();
$refs = sklepownia_carrier_references();
$zone = (int) Country::getIdZone((int) Configuration::get('PS_COUNTRY_DEFAULT'));
// Payment modules allowed with any carrier, also those turned off for now, are allowed with ours.
$payments = array_map('intval', array_column($db->executeS('SELECT DISTINCT id_module FROM ' . _DB_PREFIX_ . 'module_carrier'), 'id_module'));
foreach (PaymentModule::getInstalledPaymentModules() as $module) { $payments[] = (int) $module['id_module']; }
$groups = array_map(function ($g) { return (int) $g['id_group']; }, Group::getGroups((int) $context->language->id));
foreach ($d['carriers'] as $key => $c) {
    $carrier = isset($refs[$key]) ? Carrier::getCarrierByReference((int) $refs[$key]) : false;
    if (!$carrier) {
        if (!$c['active']) { continue; }
        $carrier = new Carrier();
        $carrier->is_free = 0;
        $carrier->shipping_handling = 0;
        $carrier->shipping_method = Carrier::SHIPPING_METHOD_PRICE;
        // Outside its prices (free shipping below its amount) the carrier isn't offered.
        $carrier->range_behavior = 1;
    }
    $carrier->name = $c['name'];
    foreach (Language::getIDs(false) as $lang) { $carrier->delay[$lang] = $c['delay']; }
    $carrier->active = (int) $c['active'];
    if (!$carrier->id) {
        if (!$carrier->add()) { throw new Exception('Could not add the carrier ' . $key); }
        $carrier->setGroups($groups);
        foreach (array_unique($payments) as $module) {
            $db->insert('module_carrier', array(
                'id_module' => $module, 'id_shop' => (int) $context->shop->id, 'id_reference' => (int) $carrier->id,
            ), false, true, Db::INSERT_IGNORE);
        }
        $refs[$key] = (int) $carrier->id;
    } else {
        $carrier->update();
    }
    if ($key === 'pickup' || !$c['active']) { continue; }
    $id = (int) $carrier->id;
    $db->delete('delivery', 'id_carrier = ' . $id);
    $db->delete('range_price', 'id_carrier = ' . $id);
    $db->delete('carrier_zone', 'id_carrier = ' . $id);
    $carrier->addZone($zone);
    $range = new RangePrice();
    $range->id_carrier = $id;
    $range->delimiter1 = (float) $c['from'];
    $range->delimiter2 = 999999999;
    $range->add();
    $db->update('delivery', array('price' => (float) $c['price']), 'id_carrier = ' . $id . ' AND id_range_price = ' . (int) $range->id);
}
Configuration::updateValue('%(option)s', json_encode($refs));
""" % {"option": CARRIERS_KEY}

SHOPPING_PHP = """
Configuration::updateValue('PS_GUEST_CHECKOUT_ENABLED', $d['guest_checkout'] ? 1 : 0);
Configuration::updateValue('PS_STOCK_MANAGEMENT', $d['manage_stock'] ? 1 : 0);
// The owner's e-mail about products running out (module ps_emailalerts).
Configuration::updateValue('MA_LAST_QTIES', (int) $d['low_stock']);
sklepownia_module('%(reviews)s', $d['reviews']);
Tools::clearSmartyCache();
""" % {"reviews": REVIEWS_MODULE}

# Prices are kept net: `gross` is how customers see them (each group's display method).
TAXES_PHP = """
Configuration::updateValue('PS_TAX', $d['enabled'] ? 1 : 0);
foreach (array('PS_UNIDENTIFIED_GROUP', 'PS_GUEST_GROUP', 'PS_CUSTOMER_GROUP') as $key) {
    $group = new Group((int) Configuration::get($key));
    if (Validate::isLoadedObject($group)) {
        $group->price_display_method = $d['gross'] ? 0 : 1;
        $group->update();
    }
}
Tools::clearSmartyCache();
"""

# Needs the kernel. The first switch to a language downloads its pack from PrestaShop (about 10 s); it adds the language
# with a copy of the current one's texts, which the pack translates where PrestaShop wrote them (e.g. order states).
# The previous language is turned off, so the shop doesn't offer both, but stays for switching back.
LANGUAGE_PHP = """
$id = (int) Language::getIdByIso($d['iso'], true);
if (!$id) {
    $result = Language::downloadAndInstallLanguagePack($d['iso'], _PS_VERSION_, null, true);
    $id = (int) Language::getIdByIso($d['iso'], true);
    if ($result !== true || !$id) {
        echo "\n%(marker)s" . json_encode(array('error' => $result));
        return;
    }
}
$language = new Language($id);
if (!$language->active) { $language->active = 1; $language->update(); }
$previous = (int) Configuration::get('PS_LANG_DEFAULT');
Configuration::updateValue('PS_LANG_DEFAULT', $id);
Configuration::updateValue('PS_LOCALE_LANGUAGE', $d['iso']);
if ($previous && $previous !== $id) {
    $old = new Language($previous);
    $old->active = 0;
    $old->update();
}
Tools::clearSmartyCache();
echo "\n%(marker)s" . json_encode(array('error' => null));
""" % {"marker": OUTPUT_MARKER}

# Customers order from it instead of the previous one (selling abroad is set in the panel); a country without tax rules
# gets those of its localization pack.
COUNTRY_PHP = """
$id = (int) Country::getByIso($d['country']);
$previous = (int) Configuration::get('PS_COUNTRY_DEFAULT');
if ($previous && $previous !== $id) {
    $old = new Country($previous);
    if ($old->active) { $old->active = 0; $old->update(); }
}
$country = new Country($id);
if (!$country->active) { $country->active = 1; $country->update(); }
$rules = (int) Db::getInstance()->getValue('SELECT COUNT(*) FROM ' . _DB_PREFIX_ . 'tax_rule WHERE id_country = ' . $id);
$file = _PS_ROOT_DIR_ . '/localization/' . strtolower($d['country']) . '.xml';
if (!$rules && is_file($file)) {
    (new LocalizationPack())->loadLocalisationPack(file_get_contents($file), array('taxes'), true);
}
Configuration::updateValue('PS_COUNTRY_DEFAULT', $id);
Configuration::updateValue('PS_SHOP_COUNTRY_ID', $id);
Configuration::updateValue('PS_LOCALE_COUNTRY', strtolower($d['country']));
Configuration::updateValue('PS_SHOP_COUNTRY', $country->name[(int) $context->language->id] ?? '');
"""

READ_SETTINGS_PHP = CARRIERS_PHP + ONLINE_PAYMENTS_PHP + """
$lang = (int) $context->language->id;
$meta = Meta::getMetaByPage('index', $lang);
$installed = function ($name) { return Module::isInstalled($name) && Module::isEnabled($name); };
echo "\\n%(marker)s" . json_encode(array(
    'name' => Configuration::get('PS_SHOP_NAME'),
    'description' => $meta ? $meta['description'] : '',
    'email' => Configuration::get('PS_SHOP_EMAIL'),
    'enabled' => (bool) Configuration::get('PS_SHOP_ENABLE'),
    'wire' => $installed('%(wire)s'),
    'wire_owner' => Configuration::get('BANK_WIRE_OWNER'),
    'wire_details' => Configuration::get('BANK_WIRE_DETAILS'),
    'wire_address' => Configuration::get('BANK_WIRE_ADDRESS'),
    'cod' => $installed('%(cod)s'),
    'theme' => $context->shop->theme_name,
    'company' => array(
        'street' => Configuration::get('PS_SHOP_ADDR1'),
        'postal_code' => Configuration::get('PS_SHOP_CODE'),
        'city' => Configuration::get('PS_SHOP_CITY'),
        'phone' => Configuration::get('PS_SHOP_PHONE'),
        'details' => Configuration::get('PS_SHOP_DETAILS'),
    ),
    'logo' => Configuration::get('PS_LOGO'),
    'icon' => Configuration::get('PS_FAVICON'),
    'guest_checkout' => (bool) Configuration::get('PS_GUEST_CHECKOUT_ENABLED'),
    'reviews' => $installed('%(reviews)s'),
    'manage_stock' => (bool) Configuration::get('PS_STOCK_MANAGEMENT'),
    'low_stock' => Configuration::get('MA_LAST_QTIES'),
    'shipping' => sklepownia_carriers(),
    'tax' => (bool) Configuration::get('PS_TAX'),
    'gross_prices' => !(new Group((int) Configuration::get('PS_CUSTOMER_GROUP')))->price_display_method,
    'locale' => $context->language->locale,
    'currency' => Currency::getDefaultCurrency()->iso_code,
    'country' => Country::getIsoById((int) Configuration::get('PS_COUNTRY_DEFAULT')),
    'timezone' => Configuration::get('PS_TIMEZONE'),
    'online' => sklepownia_online_payments($installed),
));
""" % {"wire": WIRE_MODULE, "cod": COD_MODULE, "marker": OUTPUT_MARKER, "reviews": REVIEWS_MODULE}

GENERAL_PHP = """
Configuration::updateValue('PS_SHOP_NAME', $d['name']);
Configuration::updateValue('PS_SHOP_EMAIL', $d['email']);
$lang = (int) $context->language->id;
$found = Meta::getMetaByPage('index', $lang);
if ($found) {
    $meta = new Meta((int) $found['id_meta']);
    $meta->description[$lang] = $d['description'];
    $meta->update();
}
"""


# The shop's address in the footer, e-mails and invoices. The tax number is a line of the details ("registration
# number" in the panel), whose other lines stay.
COMPANY_PHP = """
$country = new Country((int) Configuration::get('PS_COUNTRY_DEFAULT'), (int) $context->language->id);
foreach (array(
    'PS_SHOP_ADDR1' => $d['street'], 'PS_SHOP_CODE' => $d['postal_code'], 'PS_SHOP_CITY' => $d['city'],
    'PS_SHOP_PHONE' => $d['phone'], 'PS_SHOP_DETAILS' => $d['details'],
    'PS_SHOP_COUNTRY_ID' => (int) $country->id, 'PS_SHOP_COUNTRY' => $country->name,
) as $key => $value) { Configuration::updateValue($key, $value); }
Tools::clearSmartyCache();
"""

# PrestaShop's own pictures; a shop without a logo has no header to click, so ours is replaced with these.
DEFAULT_LOGO = "logo.png"
DEFAULT_ICON = "favicon.ico"
IMG_PATH = f"{FILES_PATH}/img"

PICTURES_PHP = """
foreach ($d as $key => $value) {
    if ($value === null) { Configuration::deleteByName($key); } else { Configuration::updateValue($key, $value); }
}
// Part of the pictures' addresses, so browsers get the new ones.
Configuration::updateValue('PS_IMG_UPDATE_TIME', time());
Tools::clearSmartyCache();
"""

# Unpacks a module's checked archive (see _install_module) and installs it; PrestaShop turns it on.
INSTALL_MODULE_PHP = """
$zip = new ZipArchive();
if ($zip->open($d['zip']) !== true || !$zip->extractTo(_PS_MODULE_DIR_)) {
    throw new Exception('Could not unpack ' . $d['zip']);
}
$zip->close();
$module = Module::getInstanceByName($d['name']);
if (!$module) { throw new Exception('Module ' . $d['name'] . ' not found after unpacking'); }
if (!Module::isInstalled($d['name']) && !$module->install()) {
    throw new Exception('Module ' . $d['name'] . ' did not install: ' . implode(' ', $module->getErrors()));
}
"""

# The default currency's account (test or live). Keys only when given. The merchant id doubles as the shop id:
# Przelewy24 gives a merchant's first shop the merchant's id.
PRZELEWY24_ACCOUNT_PHP = """
$db = Db::getInstance();
$table = _DB_PREFIX_ . 'przelewy24_account';
$find = function () use ($db, $table, $context) {
    return (int) $db->getValue('SELECT id_account FROM ' . $table . ' WHERE id_shop = ' . (int) $context->shop->id
        . ' AND id_currency = ' . (int) Configuration::get('PS_CURRENCY_DEFAULT'));
};
$account = $find();
if (!$account) {
    // A currency added after the module was installed: the module makes the missing accounts itself.
    Module::getInstanceByName('przelewy24payment');
    Przelewy24\\Model\\Przlewy24AccountModel::fillAccount();
    $account = $find();
}
if (!$account) { throw new Exception('No Przelewy24 account for the default currency'); }
$test = $d['sandbox'] ? 1 : 0;
$fields = array('id_merchant' => pSQL($d['merchant_id']), 'shop_id' => pSQL($d['merchant_id']));
if (isset($d['crc_key'])) { $fields['salt'] = pSQL($d['crc_key']); }
if (isset($d['api_key'])) { $fields['api_key'] = pSQL($d['api_key']); }
$where = 'id_account = ' . $account . ' AND test_mode = ' . $test;
if ($db->getValue('SELECT COUNT(*) FROM ' . _DB_PREFIX_ . 'przelewy24_credentials_config WHERE ' . $where)) {
    $db->update('przelewy24_credentials_config', $fields, $where);
} else {
    $db->insert('przelewy24_credentials_config', array_merge(
        array('id_account' => $account, 'test_mode' => $test, 'salt' => '', 'api_key' => ''), $fields
    ));
}
$db->update('przelewy24_account', array('test_mode' => $test), 'id_account = ' . $account);
"""

# PayU keeps serialized per-currency values (SANDBOX_ prefix in test mode); only the default currency's change. A new
# install turns off the installments promotion (it calls PayU on product pages) and separate installments.
PAYU_ACCOUNT_PHP = """
$iso = (new Currency((int) Configuration::get('PS_CURRENCY_DEFAULT')))->iso_code;
$prefix = $d['sandbox'] ? 'SANDBOX_' : '';
$set = function ($name, $value) use ($iso, $prefix) {
    $values = Tools::unSerialize((string) Configuration::get($prefix . $name));
    if (!is_array($values)) { $values = array(); }
    $values[$iso] = $value;
    Configuration::updateValue($prefix . $name, serialize($values));
};
Configuration::updateValue('PAYU_SANDBOX', $d['sandbox'] ? 1 : 0);
$set('PAYU_MC_POS_ID', $d['pos_id']);
$set('PAYU_MC_OAUTH_CLIENT_ID', $d['client_id']);
if (isset($d['md5_key'])) { $set('PAYU_MC_SIGNATURE_KEY', $d['md5_key']); }
if (isset($d['client_secret'])) { $set('PAYU_MC_OAUTH_CLIENT_SECRET', $d['client_secret']); }
if ($d['fresh']) {
    foreach (array('CART', 'SUMMARY', 'PRODUCT') as $place) {
        Configuration::updateValue('PAYU_PROMOTE_CREDIT_' . $place, 0);
    }
    Configuration::updateValue('PAYU_SEPARATE_INSTALLMENTS', 0);
}
"""

PAYMENTS_PHP = """
Configuration::updateValue('BANK_WIRE_OWNER', $d['owner']);
Configuration::updateValue('BANK_WIRE_DETAILS', $d['details']);
Configuration::updateValue('BANK_WIRE_ADDRESS', $d['address']);
sklepownia_module('%(wire)s', $d['wire']);
sklepownia_module('%(cod)s', $d['cod']);
""" % {"wire": WIRE_MODULE, "cod": COD_MODULE}

# Hummingbird resets the numbering of ordered lists, which the terms' paragraphs are made of.
NUMBERED_LIST = '<ol style="list-style-type: decimal; padding-left: 2em;">'

# The terms take the CMS page accepted at checkout (PrestaShop's own at first), the privacy policy a page of ours,
# also linked in the footer next to the terms.
DOCUMENTS_PHP = """
$ids = array(
    'terms' => (int) Configuration::get('PS_CONDITIONS_CMS_ID'),
    'privacy' => (int) Configuration::get('%(privacy)s'),
);
$link = new Link();
$urls = array();
foreach ($d['documents'] as $document) {
    $cms = new CMS($ids[$document['key']] ?: null);
    if (!Validate::isLoadedObject($cms)) {
        $cms = new CMS();
        $cms->id_cms_category = 1;
    }
    $cms->meta_title = $names($document['title']);
    $cms->head_seo_title = $names($document['title']);
    $cms->content = $names($document['html']);
    $cms->link_rewrite = $names($document['slug']);
    $cms->active = 1;
    $cms->indexation = 1;
    $cms->save();
    $ids[$document['key']] = (int) $cms->id;
    $urls[$document['key']] = $link->getCMSLink($cms, null, null, (int) $context->language->id);
}
Configuration::updateValue('PS_CONDITIONS', 1);
Configuration::updateValue('PS_CONDITIONS_CMS_ID', $ids['terms']);
Configuration::updateValue('%(privacy)s', $ids['privacy']);
// The footer's link block with the terms (ps_linklist) gets the privacy policy too.
$table = _DB_PREFIX_ . 'link_block';
if (Db::getInstance()->executeS("SHOW TABLES LIKE '" . pSQL($table) . "'")) {
    foreach (Db::getInstance()->executeS('SELECT id_link_block, content FROM ' . $table) as $block) {
        $content = json_decode($block['content'], true);
        $pages = array_map('intval', array_filter((array) ($content['cms'] ?? array())));
        if (!in_array($ids['terms'], $pages, true) || in_array($ids['privacy'], $pages, true)) { continue; }
        $content['cms'] = array_map('strval', array_merge($pages, array($ids['privacy'])));
        Db::getInstance()->update('link_block', array('content' => pSQL(json_encode($content))),
            'id_link_block = ' . (int) $block['id_link_block']);
    }
}
Tools::clearSmartyCache();
echo "\n%(marker)s" . json_encode($urls);
""" % {"privacy": "SKLEPOWNIA_PRIVACY_CMS_ID", "marker": OUTPUT_MARKER}

# PrestaShop sends through the relay, without logging in; the module sets the sender. 2 is Mail::METHOD_SMTP.
MAIL_PHP = """
Configuration::updateValue('PS_MAIL_METHOD', 2);
Configuration::updateValue('PS_MAIL_SERVER', $d['host']);
Configuration::updateValue('PS_MAIL_SMTP_PORT', (int) $d['port']);
Configuration::updateValue('PS_MAIL_SMTP_ENCRYPTION', 'off');
Configuration::updateValue('PS_MAIL_USER', '');
Configuration::updateValue('PS_MAIL_PASSWD', '');
Configuration::updateValue('SKLEPOWNIA_MAIL_FROM', $d['sender']);
sklepownia_module('%(module)s', true);
$module = Module::getInstanceByName('%(module)s');
// An installation cut short by an error leaves the module installed without its hook, and installing is skipped later.
if ($module && Module::isEnabled('%(module)s') && !$module->isRegisteredInHook('actionEmailSendBefore')) {
    $module->registerHook('actionEmailSendBefore');
}
$ready = $module && Module::isEnabled('%(module)s') && $module->isRegisteredInHook('actionEmailSendBefore');
echo "\\n%(marker)s" . ($ready ? 'enabled' : 'disabled');
""" % {"module": MAIL_MODULE, "marker": OUTPUT_MARKER}

REMOVE_SAMPLE_PRODUCTS_PHP = """
$removed = 0;
foreach ((array) json_decode((string) Configuration::get('%(samples)s'), true) as $id) {
    $product = new Product((int) $id);
    if (Validate::isLoadedObject($product) && $product->delete()) { $removed++; }
}
Configuration::updateValue('%(samples)s', '[]');
echo "\\n%(marker)s" . $removed;
""" % {"samples": SAMPLE_PRODUCTS_KEY, "marker": OUTPUT_MARKER}

# Samples: products whose ids were kept at setup and that still exist.
COUNT_PRODUCTS_PHP = """
$samples = array_map('intval', (array) json_decode((string) Configuration::get('%(samples)s'), true));
$db = Db::getInstance();
$total = (int) $db->getValue('SELECT COUNT(*) FROM ' . _DB_PREFIX_ . 'product');
$left = $samples ? (int) $db->getValue(
    'SELECT COUNT(*) FROM ' . _DB_PREFIX_ . 'product WHERE id_product IN (' . implode(',', $samples) . ')'
) : 0;
echo "\\n%(marker)s" . json_encode(array('products' => $total - $left, 'samples' => $left));
""" % {"samples": SAMPLE_PRODUCTS_KEY, "marker": OUTPUT_MARKER}

# Dates are stored in the shop's time zone (PHP's default after config.inc.php), so timestamps are made here. State
# flags say how far an order got; cancelled means the configured cancelled, refund or payment error state.
READ_ORDERS_PHP = """
$tz = new DateTimeZone(date_default_timezone_get());
$since = (new DateTime('@' . (int) $d['since']))->setTimezone($tz)->format('Y-m-d H:i:s');
$cancelled = array_map('intval', array(
    Configuration::get('PS_OS_CANCELED'), Configuration::get('PS_OS_REFUND'), Configuration::get('PS_OS_ERROR'),
));
$p = _DB_PREFIX_;
$rows = Db::getInstance()->executeS(
    "SELECT o.id_order, o.reference, o.current_state, o.total_paid_tax_incl, o.date_add, o.date_upd,"
    . " c.iso_code, cu.firstname, cu.lastname, os.paid, os.shipped, os.delivery,"
    . " (SELECT COALESCE(SUM(od.product_quantity), 0) FROM {$p}order_detail od WHERE od.id_order = o.id_order) AS items"
    . " FROM {$p}orders o"
    . " LEFT JOIN {$p}currency c ON c.id_currency = o.id_currency"
    . " LEFT JOIN {$p}customer cu ON cu.id_customer = o.id_customer"
    . " LEFT JOIN {$p}order_state os ON os.id_order_state = o.current_state"
    . " WHERE o.date_upd >= '" . pSQL($since) . "'"
    . " ORDER BY o.date_upd, o.id_order LIMIT " . (int) $d['limit']
) ?: array();
$stamp = function ($value) use ($tz) { return (new DateTime($value, $tz))->getTimestamp(); };
$out = array();
foreach ($rows as $r) {
    if (in_array((int) $r['current_state'], $cancelled, true)) { $status = 'cancelled'; }
    elseif ($r['shipped'] || $r['delivery']) { $status = 'completed'; }
    elseif ($r['paid']) { $status = 'processing'; }
    else { $status = 'new'; }
    $out[] = array(
        'id' => (string) $r['id_order'],
        'number' => (string) $r['reference'],
        'status' => $status,
        'total' => (string) $r['total_paid_tax_incl'],
        'currency' => (string) $r['iso_code'],
        'items' => (int) $r['items'],
        'first_name' => (string) $r['firstname'],
        'last_name' => (string) $r['lastname'],
        'created' => $stamp($r['date_add']),
        'modified' => $stamp($r['date_upd']),
    );
}
echo "\n%(marker)s" . json_encode($out);
""" % {"marker": OUTPUT_MARKER}

ADDRESS_PHP = """
$row = Db::getInstance()->getRow('SELECT id_shop_url, domain FROM ' . _DB_PREFIX_ . 'shop_url WHERE main = 1');
if ($row['domain'] !== $d['domain']) {
    Db::getInstance()->update('shop_url', array('domain' => pSQL($d['domain']), 'domain_ssl' => pSQL($d['domain'])),
        'id_shop_url = ' . (int) $row['id_shop_url']);
    Configuration::updateGlobalValue('PS_SHOP_DOMAIN', $d['domain']);
    Configuration::updateGlobalValue('PS_SHOP_DOMAIN_SSL', $d['domain']);
    Tools::generateHtaccess();
    Tools::clearAllCache();
}
echo "\\n%(marker)s" . $row['domain'];
""" % {"marker": OUTPUT_MARKER}


class PrestaShopProvisioner(PrestaShopProducts, PrestaShopCustomers, PrestaShopDiscounts, ContainerProvisioner):
    ENV_KEYS = tuple(CONTAINER_ENV)
    API = PrestaShopApi
    START_FAILED = "PrestaShop nie wystartował."
    # Symfony and Smarty caches, rebuilt on the first visit.
    BACKUP_EXCLUDES = ("var/cache",)

    def image(self):
        return settings.SHOPS_PRESTASHOP_IMAGE

    def container_environment(self, shop):
        return dict(CONTAINER_ENV)

    def ready_command(self):
        # The web server starts once the entrypoint has put the files in place; any answer will do.
        return ["curl", "-s", "-o", "/dev/null", "http://localhost/"]

    def default_admin_login(self, shop):
        # PrestaShop employees sign in with their e-mail address.
        return shop.config.contact_email

    def step_install_prestashop(self, shop):
        config = shop.config
        credentials = self._credentials(shop)
        if not credentials.admin_password:
            credentials.admin_login = config.contact_email
            credentials.admin_password = secrets.token_urlsafe(18)
            credentials.save(update_fields=["admin_login", "admin_password", "updated_at"])
        if not self._installed(shop):
            # A retry after a failed installation starts over: the installer clears the tables it finds.
            self._exec(container_name(shop), [
                "php", "-d", "memory_limit=-1", f"{FILES_PATH}/install/index_cli.php",
                f"--domain={_host(shop)}",
                f"--db_server={settings.SHOPS_DB_CONTAINER}",
                f"--db_name={db_name(shop)}",
                f"--db_user={db_name(shop)}",
                f"--db_password={credentials.db_password}",
                f"--prefix={TABLE_PREFIX}",
                f"--name={shop.name}",
                f"--language={LANGUAGES.get(config.language, 'en')}",
                f"--country={config.country.lower()}",
                f"--timezone={COUNTRY_TIMEZONES.get(config.country, 'UTC')}",
                "--firstname=Właściciel",
                "--lastname=Sklepu",
                f"--email={credentials.admin_login}",
                f"--password={credentials.admin_password}",
                f"--ssl={int(settings.SHOPS_URL_SCHEME == 'https')}",
                "--newsletter=0",
                "--send_email=0",
                "--fixtures=0",
                f"--theme={config.template.theme}",
            ], user="www-data")
        # The installer names the admin folder randomly, which keeps it hidden from bots.
        if not shop.admin_path:
            shop.admin_path = self._admin_folder(shop)
            shop.save(update_fields=["admin_path", "updated_at"])
        # Also for an install from an earlier attempt: the login is always what we stored.
        self._php(shop, ADMIN_PHP, {"email": credentials.admin_login, "password": credentials.admin_password})

    def step_configure_shop(self, shop):
        config = shop.config
        currency = self._php(shop, CONFIGURE_SHOP_PHP, {
            "currency": config.currency,
            "currency_pack": CURRENCY_LOCALIZATION.get(config.currency, "pl"),
            "demo_modules": DEMO_MODULES,
            "config": {
                "PS_SHOP_NAME": shop.name,
                "PS_SHOP_EMAIL": config.contact_email,
                "PS_SHOP_ENABLE": 1,
                "PS_GUEST_CHECKOUT_ENABLED": 1,
                "PS_STOCK_MANAGEMENT": 1,
                "PS_TIMEZONE": COUNTRY_TIMEZONES.get(config.country, "UTC"),
            },
        }, kernel=True)
        if currency != config.currency:
            raise ProvisioningError("Nie udało się ustawić waluty sklepu.")
        if config.description:
            self._php(shop, GENERAL_PHP, {
                "name": shop.name, "email": config.contact_email, "description": config.description,
            })
        # For order confirmations and the owner's new-order alerts.
        relay = mail_relay(shop)
        if relay is not None:
            self._configure_mail(shop, relay)

    def step_create_categories(self, shop):
        config = shop.config
        self._php(shop, CATEGORIES_PHP, {
            "names": category_names(config.industry, config.category_count),
            "samples": config.include_sample_products,
            "sample_categories": SAMPLE_PRODUCT_CATEGORIES,
            "per_category": SAMPLE_PRODUCTS_PER_CATEGORY,
            "description": "To jest przykładowy produkt. Zmień jego opis, zdjęcia i cenę w panelu sklepu.",
        })

    def step_configure_navigation(self, shop):
        self._php(shop, NAVIGATION_PHP, {"template_name": "ShopBuilder"})

    def step_generate_api_keys(self, shop):
        credentials = self._credentials(shop)
        credentials.api_key = "".join(secrets.choice(string.ascii_uppercase + string.digits) for _ in range(32))
        credentials.save(update_fields=["api_key", "updated_at"])
        self._php(shop, WEBSERVICE_PHP, {"key": credentials.api_key, "name": KEY_NAME})

    def step_health_check(self, shop):
        self._check_pages(shop, [
            ("strona sklepu", [self.proxy_url("/")]),
            ("panel sklepu", [self.proxy_url(f"/{shop.admin_path}/login")]),
        ])
        self._check_api(shop)

    # --- running shops ---

    def read_settings(self, shop):
        data = json.loads(self._php(shop, READ_SETTINGS_PHP))
        przelewy24, payu = data["online"]["przelewy24"], data["online"]["payu"]
        theme = ShopTemplate.objects.filter(platform=Platform.PRESTASHOP, theme=data["theme"]).first()
        return {
            "general": {
                "name": data["name"] or "",
                "description": data["description"] or "",
                "contact_email": data["email"] or "",
            },
            "company": {
                "street": data["company"]["street"] or "",
                "postal_code": data["company"]["postal_code"] or "",
                "city": data["company"]["city"] or "",
                "phone": data["company"]["phone"] or "",
                "tax_id": _tax_id(data["company"]["details"]),
            },
            "availability": {"is_open": data["enabled"]},
            "shopping": {
                "guest_checkout": data["guest_checkout"],
                # The checkout always has an optional password.
                "signup_at_checkout": True,
                "reviews": data["reviews"],
                "manage_stock": data["manage_stock"],
                **({"low_stock_threshold": int(data["low_stock"])} if str(data["low_stock"] or "").isdigit() else {}),
            },
            "shipping": _shipping(data["shipping"]),
            "taxes": {"enabled": data["tax"], "prices_include_tax": data["gross_prices"]},
            "region": {
                "language": (data["locale"] or "").replace("-", "_"),
                "currency": data["currency"] or "",
                "country": data["country"] or "",
                "timezone": data["timezone"] or "UTC",
            },
            "payments": {
                "bank_transfer_enabled": data["wire"],
                "bank_account_name": data["wire_owner"] or "",
                "bank_account_number": data["wire_details"] or "",
                "bank_name": data["wire_address"] or "",
                "cash_on_delivery_enabled": data["cod"],
                "przelewy24_enabled": przelewy24["active"],
                "przelewy24_sandbox": przelewy24["sandbox"],
                "przelewy24_merchant_id": przelewy24["merchant_id"],
                "przelewy24_keys_saved": przelewy24["keys"],
                "payu_enabled": payu["active"],
                "payu_sandbox": payu["sandbox"],
                "payu_pos_id": payu["pos_id"],
                "payu_client_id": payu["client_id"],
                "payu_keys_saved": payu["keys"],
            },
            **({"appearance": {"theme": theme.slug}} if theme else {}),
            "branding": {
                "logo_url": _picture_url(shop, data["logo"], DEFAULT_LOGO),
                "icon_url": _picture_url(shop, data["icon"], DEFAULT_ICON),
            },
        }

    def apply_settings(self, shop, changes, values):
        region = changes.get("region", {})
        if "language" in region:
            self._switch_language(shop, region["language"])
        # The new language has a copy of the previous one's texts, so ours are written in it again.
        if "general" in changes or "language" in region:
            general = values["general"]
            self._php(shop, GENERAL_PHP, {
                "name": general["name"], "email": general["contact_email"], "description": general["description"],
            })
        if "company" in changes or "language" in region:
            company = values["company"]
            details = json.loads(self._php(shop, READ_SETTINGS_PHP))["company"]["details"]
            self._php(shop, COMPANY_PHP, {
                **company, "details": _with_tax_id(details, company["tax_id"], values["region"]["language"]),
            })
        if "availability" in changes:
            self._php(shop, "Configuration::updateValue('PS_SHOP_ENABLE', $d['open'] ? 1 : 0);",
                      {"open": values["availability"]["is_open"]})
        if "payments" in changes:
            payments = values["payments"]
            self._php(shop, PAYMENTS_PHP, {
                "wire": payments["bank_transfer_enabled"],
                "cod": payments["cash_on_delivery_enabled"],
                "owner": payments["bank_account_name"],
                "details": payments["bank_account_number"],
                "address": payments["bank_name"],
            })
            self._apply_online_payments(shop, changes["payments"], payments)
        if "shopping" in changes:
            shopping = values["shopping"]
            self._php(shop, SHOPPING_PHP, {
                "guest_checkout": shopping["guest_checkout"], "reviews": shopping["reviews"],
                "manage_stock": shopping["manage_stock"], "low_stock": shopping["low_stock_threshold"],
            })
        if "taxes" in changes:
            taxes = values["taxes"]
            self._php(shop, TAXES_PHP, {"enabled": taxes["enabled"], "gross": taxes["prices_include_tax"]})
        if "currency" in region:
            self._php(shop, CURRENCY_PHP, {
                "currency": region["currency"], "currency_pack": CURRENCY_LOCALIZATION.get(region["currency"], "pl"),
            }, kernel=True)
        if "country" in region:
            self._php(shop, COUNTRY_PHP, {"country": region["country"]})
        if "timezone" in region:
            self._php(shop, "Configuration::updateValue('PS_TIMEZONE', $d['timezone']);", {"timezone": region["timezone"]})
        # Carriers deliver in the country's zone and are named in the shop's language.
        if "shipping" in changes or "country" in region or "language" in region:
            self._apply_shipping(shop, values)
        if "theme" in changes.get("appearance", {}):
            self._php(shop, THEME_PHP, {"theme": shop.config.template.theme, "demo_modules": DEMO_MODULES})

    def _switch_language(self, shop, language):
        result = json.loads(self._php(shop, LANGUAGE_PHP, {"iso": LANGUAGES.get(language, "en")}, kernel=True))
        if result["error"] is not None:
            logger.warning("Installing the language %s in shop %s failed: %s", language, shop.pk, result["error"])
            raise ProvisioningError("Nie udało się pobrać języka sklepu. Spróbuj ponownie za kilka minut.")

    def _apply_shipping(self, shop, values):
        shipping = values["shipping"]
        titles = CARRIER_TITLES.get(values["region"]["language"], CARRIER_TITLES["en_US"])
        carriers = {
            "courier": (shipping["courier_enabled"], 0, shipping["courier_cost"]),
            "free": (shipping["free_shipping_enabled"], shipping["free_shipping_min_amount"], 0),
            "pickup": (shipping["local_pickup_enabled"], 0, 0),
        }
        self._php(shop, CARRIERS_PHP + SHIPPING_PHP, {"carriers": {
            key: {"active": active, "name": titles[key][0], "delay": titles[key][1], "from": str(start),
                  "price": str(price)}
            for key, (active, start, price) in carriers.items()
        }})

    def set_logo(self, shop, picture):
        if not picture:
            self._use_pictures(shop, "sklepownia-logo", {
                "PS_LOGO": DEFAULT_LOGO, "PS_LOGO_MAIL": None, "PS_LOGO_INVOICE": None,
            }, {})
            return
        picture, version = bytes(picture), secrets.token_hex(4)
        # Themes fit the header's one; e-mails and invoices show it as big as it is.
        self._use_pictures(shop, "sklepownia-logo", {
            "PS_LOGO": f"sklepownia-logo-{version}.png",
            "PS_LOGO_MAIL": f"sklepownia-logo-{version}-mail.png",
            "PS_LOGO_INVOICE": f"sklepownia-logo-{version}-invoice.jpg",
        }, {
            "PS_LOGO": picture, "PS_LOGO_MAIL": pictures.shown(picture), "PS_LOGO_INVOICE": pictures.on_white(picture),
        })

    def set_icon(self, shop, picture):
        if not picture:
            self._use_pictures(shop, "sklepownia-icon", {"PS_FAVICON": DEFAULT_ICON}, {})
            return
        self._use_pictures(
            shop, "sklepownia-icon", {"PS_FAVICON": f"sklepownia-icon-{secrets.token_hex(4)}.ico"},
            {"PS_FAVICON": pictures.ico(bytes(picture))},
        )

    def _use_pictures(self, shop, prefix, names, contents):
        """`names`: {setting: file in img/}, `contents`: {setting: its bytes}; our earlier files are removed."""
        for key, content in contents.items():
            self._put_public_file(shop, IMG_PATH, names[key], content)
        self._php(shop, PICTURES_PHP, names)
        # Versions of one set share their beginning: prefix-<8 hex>.
        keep = next((name[:len(prefix) + 9] for key, name in names.items() if key in contents), "")
        self._drop_public_files(shop, IMG_PATH, f"{prefix}-", keep=keep)

    def publish_documents(self, shop, documents):
        return json.loads(self._php(shop, DOCUMENTS_PHP, {"documents": [
            {"key": document.key, "title": document.title, "slug": document.slug,
             "html": document.html.replace("<ol>", NUMBERED_LIST)}
            for document in documents
        ]}))

    def reset_admin_password(self, shop):
        credentials = self._credentials(shop)
        password = secrets.token_urlsafe(18)
        self.set_admin_password(shop, password)
        credentials.admin_password = password
        credentials.save(update_fields=["admin_password", "updated_at"])

    def set_admin_password(self, shop, password):
        # Also logs out whoever was signed in with the old one.
        self._php(shop, ADMIN_PHP, {"email": self._credentials(shop).admin_login, "password": password})

    def remove_sample_products(self, shop):
        return int(self._php(shop, REMOVE_SAMPLE_PRODUCTS_PHP))

    def count_products(self, shop):
        counted = json.loads(self._php(shop, COUNT_PRODUCTS_PHP))
        return ProductCount(products=int(counted["products"]), samples=int(counted["samples"]))

    def read_orders(self, shop, since, limit):
        rows = json.loads(self._php(shop, READ_ORDERS_PHP, {"since": int(since.timestamp()), "limit": limit}))
        return [
            Order(
                external_id=row["id"],
                number=row["number"] or row["id"],
                status=row["status"],
                total=Decimal(row["total"] or "0").quantize(Decimal("0.01")),
                currency=row["currency"] or shop.config.currency,
                items=row["items"],
                customer=customer_label(row["first_name"], row["last_name"]),
                placed_at=from_timestamp(row["created"]),
                changed_at=from_timestamp(row["modified"]),
            )
            for row in rows
        ]

    def read_order(self, shop, external_id):
        api = self.api(shop)
        order = api.get(f"orders/{int(external_id)}")["order"]
        config = _configuration(api)
        state = _first(api.get("order_states", {
            "filter[id]": f"[{int(order['current_state'])}]", "display": "[id,paid,shipped,delivery]",
        }), "order_states")
        address_ids = {int(order["id_address_delivery"]), int(order["id_address_invoice"])}
        addresses = {
            int(row["id"]): row
            for row in _rows(api.get("addresses", {"filter[id]": _ids(address_ids), "display": "full"}), "addresses")
        }
        countries = {
            int(row["id"]): row["iso_code"]
            for row in _rows(api.get("countries", {
                "filter[id]": _ids(int(row["id_country"]) for row in addresses.values()), "display": "[id,iso_code]",
            }), "countries")
        } if addresses else {}
        # The webservice leaves out a link that is 0, e.g. an order without a customer; an address may still have one.
        customer_id = order.get("id_customer") or next(
            (row.get("id_customer") for row in addresses.values() if int(row.get("id_customer") or 0)), 0,
        )
        customer = _first(api.get("customers", {
            "filter[id]": f"[{int(customer_id)}]", "display": "[id,email,firstname,lastname]",
        }), "customers") if int(customer_id or 0) else {}
        carrier = _first(api.get("carriers", {
            "filter[id]": f"[{int(order['id_carrier'])}]", "display": "[id,name]",
        }), "carriers") if int(order.get("id_carrier") or 0) else {}
        order_carrier = _first(api.get("order_carriers", {
            "filter[id_order]": f"[{int(order['id'])}]", "display": "[id,tracking_number]",
        }), "order_carriers")
        messages = _rows(api.get("messages", {
            "filter[id_order]": f"[{int(order['id'])}]", "filter[private]": "[0]", "display": "[id,message]",
        }), "messages")

        def address(address_id):
            row = addresses.get(int(address_id))
            return None if row is None else _address(row, countries)

        delivery, invoice = address(order["id_address_delivery"]), address(order["id_address_invoice"])
        rows = (order.get("associations") or {}).get("order_rows") or []
        zone = _zone_named(config.get("PS_TIMEZONE"))
        status = _order_status(order["current_state"], state, config)
        return OrderDetail(
            external_id=str(order["id"]),
            number=order.get("reference") or str(order["id"]),
            status=status,
            currency=self._currency(api, order) or shop.config.currency,
            products_total=amount(order.get("total_products_wt")),
            shipping_total=amount(order.get("total_shipping_tax_incl")),
            discount_total=amount(order.get("total_discounts_tax_incl")),
            total=amount(order.get("total_paid_tax_incl")),
            payment_method=order.get("payment") or "",
            shipping_method=carrier.get("name") or "",
            customer_name=full_name(customer.get("firstname"), customer.get("lastname")),
            email=customer.get("email") or "",
            phone=(delivery or invoice).phone if delivery or invoice else "",
            billing=invoice,
            shipping=delivery,
            lines=tuple(
                OrderLine(
                    name=row.get("product_name") or "",
                    sku=row.get("product_reference") or "",
                    quantity=quantity(row.get("product_quantity")),
                    price=amount(row.get("unit_price_tax_incl")),
                    total=amount(amount(row.get("unit_price_tax_incl")) * quantity(row.get("product_quantity"))),
                )
                for row in rows
            ),
            customer_note="\n\n".join(message["message"].strip() for message in messages if message.get("message")),
            placed_at=datetime.fromisoformat(order["date_add"]).replace(tzinfo=zone),
            tracking_number=order_carrier.get("tracking_number") or "",
            # The parcel goes with the order's own carrier.
            carrier=(carrier.get("name") or "") if order_carrier.get("tracking_number") else "",
            actions=actions_for(status),
        )

    def change_order(self, shop, order, action, *, tracking_number="", carrier=""):
        """The carrier typed in the app is left out: the parcel goes with the order's own carrier."""
        api = self.api(shop)
        config = _configuration(api)
        state = config.get(ACTION_STATES[action])
        if not state:
            raise ShopApiError("Sklep nie ma stanu zamówienia, który pasuje do tej zmiany.")
        if action == "mark_shipped" and tracking_number:
            # First, so the customer can follow the parcel when the "shipped" e-mail comes.
            row = _first(api.get("order_carriers", {
                "filter[id_order]": f"[{int(order.external_id)}]", "display": "full",
            }), "order_carriers")
            if row:
                api.send_xml("PUT", f"order_carriers/{int(row['id'])}", "order_carrier", {
                    **{name: row.get(name) for name in ORDER_CARRIER_FIELDS}, "tracking_number": tracking_number,
                })
        # sendemail: the customer gets the state's e-mail, as when it's changed in the panel.
        api.send_xml("POST", "order_histories", "order_history", {
            "id_order": int(order.external_id), "id_order_state": int(state),
        }, params={"sendemail": 1})

    @staticmethod
    def _currency(api, order):
        currency = _first(api.get("currencies", {
            "filter[id]": f"[{int(order['id_currency'])}]", "display": "[id,iso_code]",
        }), "currencies")
        return currency.get("iso_code") or ""

    def update_address(self, shop):
        if self._find_container(shop) is None:
            return None
        self.step_start_container(shop)
        previous = self._php(shop, ADDRESS_PHP, {"domain": _host(shop)})
        return f"{shop.url.split('://', 1)[0]}://{previous}"

    def _apply_online_payments(self, shop, changed, payments):
        """Install, configure and toggle the operators whose fields are in `changed`."""
        for key, package in ONLINE_PAYMENTS.items():
            if not any(field.startswith(f"{key}_") for field in changed):
                continue
            enabled = payments[f"{key}_enabled"]
            installed = self._php(
                shop, f'echo "\\n{OUTPUT_MARKER}" . (Module::isInstalled($d["name"]) ? "yes" : "no");',
                {"name": package.folder},
            ) == "yes"
            if not installed and not enabled:
                continue
            if not installed:
                self._install_module(shop, package)
            # Keys only when given: blank means the shop keeps its own.
            keys = {
                field.removeprefix(f"{key}_"): payments[field] for field in OPERATORS[key].keys if payments.get(field)
            }
            account = {"sandbox": payments[f"{key}_sandbox"], **keys}
            if key == "przelewy24":
                self._php(shop, PRZELEWY24_ACCOUNT_PHP, {**account, "merchant_id": payments["przelewy24_merchant_id"]})
            else:
                self._php(shop, PAYU_ACCOUNT_PHP, {
                    **account, "pos_id": payments["payu_pos_id"], "client_id": payments["payu_client_id"],
                    "fresh": not installed,
                })
            # Toggling a module may update its translations, which needs the back office's kernel.
            self._php(shop, "sklepownia_module($d['name'], $d['enabled']);",
                      {"name": package.folder, "enabled": enabled}, kernel=True)

    def _install_module(self, shop, package):
        path = f"/tmp/{package.filename}"
        self._upload(shop, path, packages.fetch(package))
        try:
            # Installing builds the module's tables and translations, which needs the back office's kernel.
            self._php(shop, INSTALL_MODULE_PHP, {"zip": path, "name": package.folder}, kernel=True)
        finally:
            self._exec(container_name(shop), ["rm", "-f", path])

    def _configure_mail(self, shop, relay):
        self._write_file(shop, f"{FILES_PATH}/modules/{MAIL_MODULE}/{MAIL_MODULE}.php", MAIL_MODULE_FILE.read_text())
        # Installing a module updates its translations, which needs the back office's kernel.
        if self._php(shop, MAIL_PHP, relay, kernel=True) != "enabled":
            raise CommandError(f"module {MAIL_MODULE} is not enabled on actionEmailSendBefore")

    def _installed(self, shop):
        try:
            self._exec(container_name(shop), ["test", "-f", f"{FILES_PATH}/app/config/parameters.php"])
        except CommandError:
            return False
        return True

    def _admin_folder(self, shop):
        folders = self._exec(container_name(shop), ["sh", "-c", f"cd {FILES_PATH} && ls -d admin*/"]).split()
        names = [folder.rstrip("/") for folder in folders if folder.rstrip("/") not in ("admin", "admin-api")]
        if len(names) != 1:
            raise ProvisioningError("Nie znaleziono panelu sklepu.")
        return names[0]

    def _php(self, shop, code, data=None, kernel=False):
        """Runs PHP inside PrestaShop with `data` available as `$d`; returns what it printed after OUTPUT_MARKER."""
        # Passed as base64, so no value can break out of the PHP string.
        encoded = base64.b64encode(json.dumps(data if data is not None else {}).encode()).decode()
        script = "\n".join([
            f"$d = json_decode(base64_decode('{encoded}'), true);",
            BOOTSTRAP_PHP,
            KERNEL_PHP if kernel else "",
            code,
        ])
        # As the web server's user, so files it writes (cache) stay readable for the shop.
        output = self._exec(container_name(shop), ["php", "-d", "memory_limit=512M", "-r", script], user="www-data")
        return output.rsplit(OUTPUT_MARKER, 1)[1] if OUTPUT_MARKER in output else output


TAX_ID_LABELS = {"pl_PL": "NIP", "de_DE": "USt-IdNr."}
TAX_ID_LINE = re.compile(r"^\s*(?:NIP|VAT|USt-IdNr\.)\s*:?\s*(\S+)\s*$", re.IGNORECASE)


def _tax_id(details):
    found = [match[1] for match in map(TAX_ID_LINE.match, (details or "").splitlines()) if match]
    return found[0] if found else ""


def _with_tax_id(details, tax_id, language):
    lines = [line for line in (details or "").splitlines() if line.strip() and not TAX_ID_LINE.match(line)]
    if tax_id:
        lines.insert(0, f"{TAX_ID_LABELS.get(language, 'VAT')}: {tax_id}")
    return "\n".join(lines)


def _shipping(carriers):
    """Prices of carriers the shop doesn't have (yet) stay as stored, so turning one on brings back its price."""
    courier, free, pickup = (carriers.get(key) or {} for key in ("courier", "free", "pickup"))
    values = {
        "courier_enabled": bool(courier.get("active")),
        "free_shipping_enabled": bool(free.get("active")),
        "local_pickup_enabled": bool(pickup.get("active")),
    }
    if courier.get("price") is not None:
        values["courier_cost"] = _money(courier["price"])
    if free.get("from") is not None:
        values["free_shipping_min_amount"] = _money(free["from"])
    return values


def _money(value):
    return f"{Decimal(str(value)).quantize(Decimal('0.01'))}"


def _picture_url(shop, name, default):
    return f"{shop.url}/img/{name}" if name and name != default else ""


def _host(shop):
    """Without the scheme, with a non-default port: what PrestaShop stores."""
    return shop.url.split("://", 1)[1]


# Read with an order: the states that cancel it (as READ_ORDERS_PHP), those the app's actions set, and the zone its
# dates are in.
CANCELLED_STATES = ("PS_OS_CANCELED", "PS_OS_REFUND", "PS_OS_ERROR")
ACTION_STATES = {"mark_paid": "PS_OS_PAYMENT", "mark_shipped": "PS_OS_SHIPPING", "cancel": "PS_OS_CANCELED"}
ORDER_CONFIGURATION = (*CANCELLED_STATES, "PS_OS_PAYMENT", "PS_OS_SHIPPING", "PS_TIMEZONE")
# An order carrier is saved whole.
ORDER_CARRIER_FIELDS = (
    "id", "id_order", "id_carrier", "id_order_invoice", "weight", "shipping_cost_tax_excl", "shipping_cost_tax_incl",
    "tracking_number", "date_add",
)


def _configuration(api):
    return {
        row["name"]: row["value"]
        for row in _rows(api.get("configurations", {
            "filter[name]": f"[{'|'.join(ORDER_CONFIGURATION)}]", "display": "[name,value]",
        }), "configurations")
    }


def _order_status(state_id, state, config):
    cancelled = {config.get(name) for name in CANCELLED_STATES} - {None, ""}
    if str(state_id) in {str(value) for value in cancelled}:
        return OrderStatus.CANCELLED
    if _yes(state.get("shipped")) or _yes(state.get("delivery")):
        return OrderStatus.COMPLETED
    if _yes(state.get("paid")):
        return OrderStatus.PROCESSING
    return OrderStatus.NEW


def _yes(value):
    return str(value) == "1"


def _ids(ids):
    return "[" + "|".join(str(int(value)) for value in sorted(set(ids))) + "]"


