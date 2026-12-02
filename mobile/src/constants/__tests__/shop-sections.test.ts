import { isSectionRoute, sectionHref, sectionOf, shopHeaderShown, shopSections } from '@/constants/shop-sections';

test.each([
  ['index', true],
  ['orders', true],
  ['products', true],
  ['customers', true],
  ['discounts', true],
  ['sales', true],
  ['team', true],
  ['settings', true],
  ['panel', true],
  ['more', true],
  ['orders/[orderId]', false],
  ['products/new', false],
  ['products/categories', false],
  ['products/[productId]', false],
  ['products/[productId]/edit', false],
  ['customers/[customerId]', false],
  ['discounts/[discountId]', false],
  ['history', false],
])('the shop screen %s is a section of the menu: %s', (name, section) => {
  expect(isSectionRoute(name)).toBe(section);
});

const keys = (shop: Parameters<typeof shopSections>[0]) => shopSections(shop).map((section) => section.key);

test('the owner of a running shop has every section, in the order of the menu', () => {
  expect(keys({ status: 'active', role: 'owner' })).toEqual([
    'index',
    'orders',
    'products',
    'customers',
    'discounts',
    'sales',
    'team',
    'settings',
  ]);
  expect(shopSections({ status: 'active', role: 'owner' }).map((section) => section.title)).toEqual([
    'Pulpit',
    'Zamówienia',
    'Produkty',
    'Klienci',
    'Rabaty',
    'Sprzedaż',
    'Zespół',
    'Ustawienia',
  ]);
});

test('the staff has no team or settings', () => {
  expect(keys({ status: 'active', role: 'staff' })).toEqual([
    'index',
    'orders',
    'products',
    'customers',
    'discounts',
    'sales',
  ]);
});

test.each(['pending', 'provisioning', 'failed', 'suspended'] as const)('a %s shop has only the dashboard', (status) => {
  expect(keys({ status, role: 'owner' })).toEqual(['index']);
});

test('while the shop loads, only the dashboard', () => {
  expect(keys(undefined)).toEqual(['index']);
});

test('a section leads to its screen of the shop', () => {
  expect(sectionHref(7, 'index')).toEqual({ pathname: '/shops/[id]', params: { id: '7' } });
  expect(sectionHref('7', 'orders')).toEqual({ pathname: '/shops/[id]/orders', params: { id: '7' } });
});

test.each([
  ['/shops/7', 'index'],
  ['/shops/7/orders', 'orders'],
  ['/shops/7/orders/12', 'orders'],
  ['/shops/7/products/categories', 'products'],
  ['/shops/7/products/3/edit', 'products'],
  ['/shops/7/history', 'team'],
  ['/shops/7/panel', 'panel'],
  ['/shops/7/more', 'more'],
])('%s belongs to %s', (pathname, key) => {
  expect(sectionOf(pathname)).toBe(key);
});

test.each([
  ['beside the menu, no screen has a header', { wide: true, web: false }, 'orders', false],
  ['beside the menu, no screen has a header', { wide: true, web: true }, 'orders/[orderId]', false],
  ['in the browser, details lead back from the page', { wide: false, web: true }, 'orders/[orderId]', false],
  ['in the app on a phone, details keep the header', { wide: false, web: false }, 'orders/[orderId]', true],
  ['on a narrow window, sections keep the header for now', { wide: false, web: true }, 'orders', true],
])('%s: %o %s → %s', (_, where, name, shown) => {
  expect(shopHeaderShown(name, where)).toBe(shown);
});
