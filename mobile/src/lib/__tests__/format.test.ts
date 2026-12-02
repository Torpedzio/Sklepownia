import { formatAgo, formatMoment, formatToday } from '@/lib/format';

test('a moment today is just the time, on another day the date too', () => {
  const now = new Date(2026, 10, 19, 15, 0);

  expect(formatMoment(new Date(2026, 10, 19, 9, 5).toISOString(), now)).toBe('09:05');
  expect(formatMoment(new Date(2026, 10, 18, 22, 30).toISOString(), now)).toBe('18 listopada, 22:30');
});

test('today reads as the weekday and the date', () => {
  expect(formatToday(new Date(2026, 10, 30, 8, 0))).toBe('Poniedziałek, 30 listopada');
});

describe('formatAgo', () => {
  const now = new Date(2026, 10, 19, 15, 0);
  const at = (...parts: [number, number, number, number, number, number?]) => new Date(...parts).toISOString();

  test.each([
    [at(2026, 10, 19, 14, 59, 40), 'przed chwilą'],
    [at(2026, 10, 19, 14, 48), '12 min temu'],
    [at(2026, 10, 19, 12, 0), '3 godz. temu'],
    [at(2026, 10, 19, 0, 30), '14 godz. temu'],
    [at(2026, 10, 18, 10, 42), 'wczoraj, 10:42'],
    [at(2026, 10, 17, 22, 30), '17 listopada, 22:30'],
  ])('%s', (iso, text) => {
    expect(formatAgo(iso, now)).toBe(text);
  });
});
