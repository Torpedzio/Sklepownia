import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import { SalesStrip } from '@/components/dashboard/sales-strip';
import { sectionHref } from '@/constants/shop-sections';
import type { SalesDay } from '@/lib/types';
import { mockApi } from '@/testing/api';
import { shopSales } from '@/testing/fixtures';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));

beforeEach(() => jest.clearAllMocks());

// Amounts carry a no-break space before „zł”.
const label = (element: { props: { accessibilityLabel?: string } }) =>
  element.props.accessibilityLabel?.replace(/\s/g, ' ');

// 30 days of 100 zł with 1 order; yesterday 200 zł, today 150 zł.
function days(): SalesDay[] {
  return Array.from({ length: 30 }, (_, index) => ({
    date: `2026-11-${String(index + 1).padStart(2, '0')}`,
    orders: 1,
    revenue: index === 29 ? '150.00' : index === 28 ? '200.00' : '100.00',
  }));
}

test('today, 7 and 30 days, each with its change', async () => {
  mockApi({
    'GET /shops/7/sales/': shopSales({
      daily: days(),
      today: { orders: 1, revenue: '150.00', average: '150.00' },
      last_7_days: { orders: 7, revenue: '850.00', average: '121.43' },
      last_30_days: { orders: 30, revenue: '3150.00', average: '105.00' },
      previous_30_days: { orders: 25, revenue: '2500.00', average: '100.00' },
    }),
  });
  await render(<SalesStrip shopId={7} />);

  const today = await screen.findByTestId('kpi-today');
  expect(within(today).getByText('Dziś')).toBeOnTheScreen();
  expect(within(today).getByText('150 zł')).toBeOnTheScreen();
  expect(within(today).getByText('1 zamówienie')).toBeOnTheScreen();
  expect(label(today)).toBe('Dziś: 150 zł, 1 zamówienie. −25% względem wczoraj');
  // The week before: days 17–23, 700 zł.
  expect(label(screen.getByTestId('kpi-week'))).toBe('7 dni: 850 zł, 7 zamówień. +21% względem poprzednich 7 dni');
  expect(label(screen.getByTestId('kpi-month'))).toBe(
    '30 dni: 3150 zł, 30 zamówień. +26% względem poprzednich 30 dni',
  );
  expect(screen.getByText('Przychód dzień po dniu')).toBeOnTheScreen();
});

test('leads to the sales details', async () => {
  mockApi({ 'GET /shops/7/sales/': shopSales() });
  await render(<SalesStrip shopId={7} />);

  await fireEvent.press(await screen.findByRole('link', { name: 'Szczegóły sprzedaży' }));

  expect(router.push).toHaveBeenCalledWith(sectionHref(7, 'sales'));
});

test('a shop without sales shows zeros and no percentages', async () => {
  const zero = { orders: 0, revenue: '0.00', average: '0.00' };
  mockApi({
    'GET /shops/7/sales/': shopSales({
      daily: days().map((day) => ({ ...day, orders: 0, revenue: '0.00' })),
      today: zero,
      last_7_days: zero,
      last_30_days: zero,
      previous_30_days: zero,
    }),
  });
  await render(<SalesStrip shopId={7} />);

  expect(label(await screen.findByTestId('kpi-today'))).toBe('Dziś: 0 zł, bez zamówień.');
  expect(screen.queryByText(/NaN|%/)).toBeNull();
});

test('before the first read it says the orders are being read', async () => {
  mockApi({ 'GET /shops/7/sales/': shopSales({ synced_at: null, refreshing: true }) });
  await render(<SalesStrip shopId={7} />);

  expect(await screen.findByText('Odczytujemy zamówienia ze sklepu…')).toBeOnTheScreen();
  expect(screen.queryByTestId('kpi-today')).toBeNull();
});

test('without the numbers there is nothing', async () => {
  mockApi({ 'GET /shops/7/sales/': shopSales({ available: false }) });
  const { toJSON } = await render(<SalesStrip shopId={7} />);

  expect(toJSON()).toBeNull();
});
