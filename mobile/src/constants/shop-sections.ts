/** Screens of the shop's stack that its menu leads to; the rest are details opened from them. */
const SECTION_ROUTES = new Set([
  'index',
  'orders',
  'products',
  'customers',
  'discounts',
  'sales',
  'team',
  'settings',
  'panel',
  'more',
]);

/** Whether the shop's stack screen `name` (e.g. "orders", not "orders/[orderId]") is reached from the menu. */
export function isSectionRoute(name: string) {
  return SECTION_ROUTES.has(name);
}
