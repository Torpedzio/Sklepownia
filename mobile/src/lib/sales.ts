import type { ThemeColor } from '@/constants/theme';
import { plural } from '@/lib/plural';
import type { OrderStatus, SalesPeriod } from '@/lib/types';

// Poll interval while the platform reads the shop.
export const SALES_POLL_MS = 2500;

/** "1 zamówienie", "3 zamówienia", "5 zamówień". */
export function ordersLabel(count: number) {
  return `${count} ${plural(count, ['zamówienie', 'zamówienia', 'zamówień'])}`;
}

/** `percent` is signed ("+12%", "−5%", "0%"); null when there was nothing to compare with. */
export type RevenueChange = { direction: 'up' | 'down' | 'same'; percent: string | null; text: string };

/** What a period is set against, in the words of the change. */
export type Comparison = { versus: string; same: string; none: string };

export const LAST_30: Comparison = {
  versus: 'względem poprzednich 30 dni',
  same: 'Tyle samo co w poprzednich 30 dniach',
  none: 'W poprzednich 30 dniach bez sprzedaży',
};
export const LAST_7: Comparison = {
  versus: 'względem poprzednich 7 dni',
  same: 'Tyle samo co w poprzednich 7 dniach',
  none: 'W poprzednich 7 dniach bez sprzedaży',
};
export const YESTERDAY: Comparison = {
  versus: 'względem wczoraj',
  same: 'Tyle samo co wczoraj',
  none: 'Wczoraj bez sprzedaży',
};

/** A period vs the one before (by default the last 30 days vs the 30 before); null when neither had sales. */
export function revenueChange(
  current: SalesPeriod,
  previous: SalesPeriod,
  against: Comparison = LAST_30,
): RevenueChange | null {
  const now = Number(current.revenue);
  const before = Number(previous.revenue);
  if (!before) return now ? { direction: 'up', percent: null, text: against.none } : null;
  const percent = Math.round(((now - before) / before) * 100);
  if (!percent) return { direction: 'same', percent: '0%', text: against.same };
  // A real minus sign, as wide as the plus.
  const signed = percent > 0 ? `+${percent}%` : `\u2212${-percent}%`;
  return { direction: percent > 0 ? 'up' : 'down', percent: signed, text: `${signed} ${against.versus}` };
}

/** The biggest day rounded up to 1, 2, 2.5 or 5 × a power of ten, so the scale's top label is round. */
export function scaleTop(max: number) {
  if (max <= 0) return 0;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= max)!;
  return step * magnitude;
}

/** Orders waiting for the owner stand out; the rest recede. */
export const ORDER_STATUS_COLORS = {
  new: ['onAccent', 'accent'],
  processing: ['warning', 'warningMuted'],
  completed: ['textSecondary', 'surfaceMuted'],
  cancelled: ['danger', 'dangerMuted'],
  unfinished: ['textSecondary', 'surfaceMuted'],
} as const satisfies Record<OrderStatus, readonly [ThemeColor, ThemeColor]>;
