import { greeting, sumDays, trailing, waitingSentence } from '@/lib/dashboard';
import type { SalesDay } from '@/lib/types';

describe('waitingSentence', () => {
  test.each([
    [{ new: 1, processing: 0 }, 'Jedno nowe zamówienie czeka na potwierdzenie.'],
    [{ new: 3, processing: 4 }, '3 nowe zamówienia czekają na potwierdzenie.'],
    [{ new: 5, processing: 0 }, '5 nowych zamówień czeka na potwierdzenie.'],
    [{ new: 22, processing: 0 }, '22 nowe zamówienia czekają na potwierdzenie.'],
    [{ new: 0, processing: 1 }, '1 zamówienie w realizacji.'],
    [{ new: 0, processing: 2 }, '2 zamówienia w realizacji.'],
    [{ new: 0, processing: 0 }, 'Nic nie czeka na obsłużenie.'],
  ])('%j', (toHandle, sentence) => {
    expect(waitingSentence(toHandle)).toBe(sentence);
  });
});

test('the greeting uses the first name when there is one', () => {
  expect(greeting('Ola')).toBe('Dzień dobry, Ola');
  expect(greeting('  ')).toBe('Dzień dobry');
});

const day = (date: string, revenue: string, orders = 1): SalesDay => ({ date, revenue, orders });

test('days add up to a period', () => {
  expect(sumDays([day('2026-11-01', '10.50'), day('2026-11-02', '4.25', 2)])).toEqual({
    orders: 3,
    revenue: '14.75',
    average: '4.92',
  });
  expect(sumDays([])).toEqual({ orders: 0, revenue: '0.00', average: '0.00' });
});

test('the last days are set against as many days before them', () => {
  const days = Array.from({ length: 30 }, (_, index) => day(`2026-11-${String(index + 1).padStart(2, '0')}`, '1.00'));
  days[29] = day('2026-11-30', '5.00');
  days[28] = day('2026-11-29', '3.00');

  expect(trailing(days, 1)).toEqual([sumDays([days[29]]), sumDays([days[28]])]);
  const [week, before] = trailing(days, 7);
  expect([week.revenue, week.orders, before.revenue, before.orders]).toEqual(['13.00', 7, '7.00', 7]);
});

test('missing days before the first one count as none', () => {
  const [now, before] = trailing([day('2026-11-30', '8.00')], 7);

  expect([now.revenue, before.revenue, before.orders]).toEqual(['8.00', '0.00', 0]);
});
