import { isSectionRoute } from '@/constants/shop-sections';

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
