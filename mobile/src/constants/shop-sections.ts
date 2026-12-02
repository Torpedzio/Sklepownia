import type { Href } from 'expo-router';

import type { IconName } from '@/components/icon';
import type { Shop } from '@/lib/types';

export type ShopSectionKey =
  | 'index'
  | 'orders'
  | 'products'
  | 'customers'
  | 'discounts'
  | 'sales'
  | 'team'
  | 'settings';

export type ShopSection = { key: ShopSectionKey; title: string; icon: IconName };

const SECTIONS: (ShopSection & { ownerOnly?: boolean })[] = [
  { key: 'index', title: 'Pulpit', icon: 'dashboard' },
  { key: 'orders', title: 'Zamówienia', icon: 'orders' },
  { key: 'products', title: 'Produkty', icon: 'products' },
  { key: 'customers', title: 'Klienci', icon: 'customers' },
  { key: 'discounts', title: 'Rabaty', icon: 'percent' },
  { key: 'sales', title: 'Sprzedaż', icon: 'chart' },
  { key: 'team', title: 'Zespół', icon: 'team', ownerOnly: true },
  { key: 'settings', title: 'Ustawienia', icon: 'admin', ownerOnly: true },
];

/**
 * The shop's menu for the signed-in person. A shop that isn't running (still being set up, failed, suspended) or
 * hasn't loaded yet has only the dashboard; the team and the settings are the owner's.
 */
export function shopSections(shop: Pick<Shop, 'status' | 'role'> | undefined): ShopSection[] {
  if (shop?.status !== 'active') return SECTIONS.slice(0, 1);
  return SECTIONS.filter((section) => !section.ownerOnly || shop.role === 'owner').map(({ key, title, icon }) => ({
    key,
    title,
    icon,
  }));
}

export function sectionHref(shopId: number | string, key: ShopSectionKey | 'panel' | 'more'): Href {
  const params = { id: String(shopId) };
  return key === 'index' ? { pathname: '/shops/[id]', params } : { pathname: `/shops/[id]/${key}`, params };
}

/** Which item of the menu a screen of the shop belongs to: a detail to the section it's opened from. */
export function sectionOf(pathname: string): ShopSectionKey | 'panel' | 'more' {
  const part = pathname.split('/')[3];
  if (!part) return 'index';
  if (part === 'history') return 'team';
  if (part === 'panel' || part === 'more') return part;
  return SECTIONS.some((section) => section.key === part) ? (part as ShopSectionKey) : 'index';
}

/** Screens of the shop's stack that its menu leads to; the rest are details opened from them. */
const SECTION_ROUTES = new Set([...SECTIONS.map((section) => section.key), 'panel', 'more']);

/** Whether the shop's stack screen `name` (e.g. "orders", not "orders/[orderId]") is reached from the menu. */
export function isSectionRoute(name: string) {
  return SECTION_ROUTES.has(name);
}

/**
 * Whether the shop's stack draws a header over screen `name`: only over a detail in the app on a phone, for its back
 * arrow. Sections have the shop's menu or top bar instead; elsewhere `BackLink` leads back from the page.
 */
export function shopHeaderShown(name: string, { wide, web }: { wide: boolean; web: boolean }) {
  return !wide && !web && !isSectionRoute(name);
}

/** Whether a path of the shop is one of its sections (`isSectionRoute`), not a detail opened from one. */
export function isSectionPath(pathname: string) {
  const parts = pathname.split('/').slice(3).filter(Boolean);
  return parts.length === 0 || (parts.length === 1 && isSectionRoute(parts[0]));
}

export type TabKey = 'index' | 'orders' | 'products' | 'more';

const TAB_SECTIONS = ['index', 'orders', 'products'] as const;

/** The phone's bottom bar: the dashboard, orders and products as far as the person has them, then the rest. */
export function tabSections(sections: ShopSection[]): TabKey[] {
  return [...TAB_SECTIONS.filter((key) => sections.some((section) => section.key === key)), 'more'];
}
