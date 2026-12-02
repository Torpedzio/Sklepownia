/** "49,00 zł" for ("49.00", "PLN"), "50 zł" with `whole`. A code Intl doesn't take is written out as is. */
/** "zł" for PLN, "€" for EUR; the code when the device doesn't know it. */
export function currencySymbol(currency: string) {
  try {
    const parts = new Intl.NumberFormat('pl-PL', { style: 'currency', currency }).formatToParts(0);
    return parts.find((part) => part.type === 'currency')?.value ?? currency;
  } catch {
    return currency;
  }
}

export function formatMoney(amount: string | number, currency: string, { whole = false } = {}) {
  try {
    return new Intl.NumberFormat('pl-PL', {
      style: 'currency',
      currency,
      ...(whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
    }).format(Number(amount));
  } catch {
    return `${amount} ${currency}`.trim();
  }
}

/** "5 grudnia 2026". */
export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** "10:42" today, "18 listopada, 10:42" on another day. */
export function formatMoment(iso: string, now = new Date()) {
  const date = new Date(iso);
  const time = date.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) return time;
  return `${date.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })}, ${time}`;
}

/** "Poniedziałek, 30 listopada". */
export function formatToday(now = new Date()) {
  const text = now.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** "przed chwilą", "12 min temu", "3 godz. temu" (the same day), "wczoraj, 10:42", then as `formatMoment`. */
export function formatAgo(iso: string, now = new Date()) {
  const date = new Date(iso);
  const past = now.getTime() - date.getTime();
  if (past < MINUTE) return 'przed chwilą';
  if (past < HOUR) return `${Math.floor(past / MINUTE)} min temu`;
  if (date.toDateString() === now.toDateString()) return `${Math.floor(past / HOUR)} godz. temu`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return `wczoraj, ${date.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}`;
  }
  return formatMoment(iso, now);
}

/** A calendar day ("2026-11-18") as a local date, not midnight UTC. */
export function parseDay(day: string) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

/** "18 lis" for "2026-11-18". */
export function formatShortDay(day: string) {
  return parseDay(day).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
}

/** "śr., 18 listopada" for "2026-11-18". */
export function formatDay(day: string) {
  return parseDay(day).toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'long' });
}

/** "panel WordPressa" → "panelu WordPressa", for "w …". */
export function panelLocative(panelName: string | undefined) {
  return (panelName ?? 'panel sklepu').replace(/^panel\b/, 'panelu');
}

/** "panel WordPressa" → "Panel WordPressa", for a button. */
export function panelTitle(panelName: string) {
  return panelName.charAt(0).toUpperCase() + panelName.slice(1);
}

/** "980 kB", "48 MB", "1,2 GB". */
export function formatSize(bytes: number) {
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const digits = value < 10 && unit > 0 ? 1 : 0;
  return `${value.toLocaleString('pl-PL', { maximumFractionDigits: digits })} ${units[unit]}`;
}

/** `?a=1&b=2` from pairs, empty without them: React Native's URLSearchParams lacks most methods. */
export function queryString(pairs: [string, string][]) {
  if (!pairs.length) return '';
  return `?${pairs.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')}`;
}
