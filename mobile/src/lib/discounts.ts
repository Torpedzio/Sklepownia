import type { ThemeColor } from '@/constants/theme';
import { formatDate, formatMoney, parseDay } from '@/lib/format';
import { plural } from '@/lib/plural';
import type { Discount, DiscountState } from '@/lib/types';

export const DISCOUNT_STATES: Record<DiscountState, { label: string; color: ThemeColor; background: ThemeColor }> = {
  on: { label: 'Działa', color: 'success', background: 'primaryMuted' },
  off: { label: 'Wyłączony', color: 'textSecondary', background: 'surfaceMuted' },
  scheduled: { label: 'Zaplanowany', color: 'warning', background: 'accentMuted' },
  expired: { label: 'Po terminie', color: 'textSecondary', background: 'surfaceMuted' },
  used_up: { label: 'Wykorzystany', color: 'textSecondary', background: 'surfaceMuted' },
};

/** "−10%" or "−20,00 zł". */
export function discountValue({ kind, amount, currency }: Pick<Discount, 'kind' | 'amount' | 'currency'>) {
  if (amount === null || kind === 'other') return 'Zniżka ustawiona w panelu';
  if (kind === 'percent') return `−${Number(amount).toLocaleString('pl-PL')}%`;
  return `−${formatMoney(amount, currency)}`;
}

/** "−10% od 150,00 zł". */
export function discountOffer(discount: Discount) {
  const from = discount.minimum === null ? '' : ` od ${formatMoney(discount.minimum, discount.currency)}`;
  return discountValue(discount) + from;
}

/** "Użyty 3 razy", "Użyty 3 z 100 razy". */
export function discountUses({ used, limit }: Pick<Discount, 'used' | 'limit'>) {
  if (limit !== null) return `Użyty ${used} z ${limit} razy`;
  if (!used) return 'Jeszcze nieużyty';
  return `Użyty ${used} ${plural(used, ['raz', 'razy', 'razy'])}`;
}

/** "Od 5 grudnia 2026, do 31 grudnia 2026" for what's ahead or has a limit; empty without them. */
export function discountDates({ starts, ends, state }: Pick<Discount, 'starts' | 'ends' | 'state'>) {
  const from = starts && state === 'scheduled' ? `od ${formatDay(starts)}` : '';
  const text = [from, ends ? `do ${formatDay(ends)}` : ''].filter(Boolean).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const formatDay = (day: string) => formatDate(parseDay(day).toISOString());

/** "31.12.2026" for "2026-12-31". */
export function typedDay(day: string) {
  return day.split('-').reverse().join('.');
}

/** "2026-12-31" for "31.12.2026" (also with "/", "-", spaces, or the year first); null when there's no such day. */
export function readDay(text: string) {
  const parts = text.trim().split(/[.\-/\s]+/);
  if (parts.length !== 3 || !parts.every((part) => /^\d+$/.test(part))) return null;
  const [day, month, year] = parts[0].length === 4 ? [parts[2], parts[1], parts[0]] : parts;
  if (year.length !== 4) return null;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = parseDay(iso);
  return isoDay(date) === iso ? iso : null;
}

/** The day `days` from now, as "2026-12-31". */
export function dayAhead(days: number, now = new Date()) {
  return isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
}

function isoDay(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
