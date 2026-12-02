import { plural } from '@/lib/plural';
import type { SalesDay, SalesPeriod, ShopSales } from '@/lib/types';

/** "Dzień dobry, Ola"; without a name just "Dzień dobry". */
export function greeting(firstName: string) {
  const name = firstName.trim();
  return name ? `Dzień dobry, ${name}` : 'Dzień dobry';
}

/** One sentence on what waits for the shop's people: the new orders first, then those being handled. */
export function waitingSentence({ new: fresh, processing }: ShopSales['to_handle']) {
  if (fresh === 1) return 'Jedno nowe zamówienie czeka na potwierdzenie.';
  if (fresh > 1) {
    const words = plural(fresh, ['', 'nowe zamówienia czekają', 'nowych zamówień czeka']);
    return `${fresh} ${words} na potwierdzenie.`;
  }
  if (processing) return `${processing} ${plural(processing, ['zamówienie', 'zamówienia', 'zamówień'])} w realizacji.`;
  return 'Nic nie czeka na obsłużenie.';
}

/** Days added up, in grosze so the sums stay exact. */
export function sumDays(days: SalesDay[]): SalesPeriod {
  const orders = days.reduce((sum, day) => sum + day.orders, 0);
  const cents = days.reduce((sum, day) => sum + Math.round(Number(day.revenue) * 100), 0);
  return {
    orders,
    revenue: (cents / 100).toFixed(2),
    average: orders ? (cents / orders / 100).toFixed(2) : '0.00',
  };
}

/** The last `length` days (today is the last one) and as many days before them; days missing count as none. */
export function trailing(days: SalesDay[], length: number): [SalesPeriod, SalesPeriod] {
  const split = Math.max(0, days.length - length);
  return [sumDays(days.slice(split)), sumDays(days.slice(Math.max(0, split - length), split))];
}
