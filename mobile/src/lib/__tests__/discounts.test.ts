import { dayAhead, discountDates, discountOffer, discountUses, discountValue, readDay, typedDay } from '@/lib/discounts';
import type { Discount } from '@/lib/types';

const discount: Discount = {
  external_id: '1',
  code: 'LATO10',
  kind: 'percent',
  amount: '12.50',
  minimum: null,
  starts: null,
  ends: null,
  limit: null,
  per_customer: null,
  used: 0,
  active: true,
  state: 'on',
  advanced: false,
  currency: 'PLN',
};
const spaces = (text: string) => text.replace(/\s/g, ' ');

test('what a code gives', () => {
  expect(discountValue(discount)).toBe('−12,5%');
  expect(spaces(discountValue({ kind: 'amount', amount: '20.00', currency: 'PLN' }))).toBe('−20,00 zł');
  expect(discountValue({ kind: 'other', amount: null, currency: 'PLN' })).toBe('Zniżka ustawiona w panelu');
  expect(spaces(discountOffer({ ...discount, minimum: '150.00' }))).toBe('−12,5% od 150,00 zł');
});

test('how often it was used', () => {
  expect(discountUses(discount)).toBe('Jeszcze nieużyty');
  expect(discountUses({ used: 1, limit: null })).toBe('Użyty 1 raz');
  expect(discountUses({ used: 5, limit: null })).toBe('Użyty 5 razy');
  expect(discountUses({ used: 0, limit: 100 })).toBe('Użyty 0 z 100 razy');
});

test('when it works', () => {
  expect(discountDates(discount)).toBe('');
  expect(discountDates({ starts: '2026-11-22', ends: '2026-12-31', state: 'on' })).toBe('Do 31 grudnia 2026');
  expect(discountDates({ starts: '2026-12-05', ends: null, state: 'scheduled' })).toBe('Od 5 grudnia 2026');
});

test.each([
  ['31.12.2026', '2026-12-31'],
  [' 1.2.2027 ', '2027-02-01'],
  ['1/2/2027', '2027-02-01'],
  ['2026-12-31', '2026-12-31'],
  ['31.02.2027', null],
  ['31.12.26', null],
  ['jutro', null],
  ['', null],
])('reading the day "%s"', (text, day) => {
  expect(readDay(text)).toBe(day);
});

test('days for the form', () => {
  expect(typedDay('2026-12-01')).toBe('01.12.2026');
  expect(dayAhead(7, new Date(2026, 11, 28))).toBe('2027-01-04');
});
