import {
  isSectionPath,
  isSectionRoute,
  sectionHref,
  sectionOf,
  shopHeaderShown,
  shopSections,
  tabSections,
} from '@/constants/shop-sections';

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
  expect(sectionHref(7, 'more')).toEqual({ pathname: '/shops/[id]/more', params: { id: '7' } });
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
  ['on a narrow window, the shop’s top bar stands over sections', { wide: false, web: true }, 'orders', false],
  ['in the app on a phone, too', { wide: false, web: false }, 'index', false],
])('%s: %o %s → %s', (_, where, name, shown) => {
  expect(shopHeaderShown(name, where)).toBe(shown);
});

test.each([
  ['/shops/7', true],
  ['/shops/7/orders', true],
  ['/shops/7/more', true],
  ['/shops/7/panel', true],
  ['/shops/7/orders/12', false],
  ['/shops/7/products/new', false],
  ['/shops/7/history', false],
])('%s is a section, not a detail: %s', (pathname, section) => {
  expect(isSectionPath(pathname)).toBe(section);
});

test('the phone’s bar has the dashboard, orders, products and more, as far as the person has them', () => {
  const all = ['index', 'orders', 'products', 'more'];
  expect(tabSections(shopSections({ status: 'active', role: 'owner' }))).toEqual(all);
  expect(tabSections(shopSections({ status: 'active', role: 'staff' }))).toEqual(all);
  expect(tabSections(shopSections({ status: 'provisioning', role: 'owner' }))).toEqual(['index', 'more']);
});
