import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import { RecentOrders } from '@/components/dashboard/recent-orders';
import { sectionHref } from '@/constants/shop-sections';
import { Colors } from '@/constants/theme';
import type { ShopOrder } from '@/lib/types';
import { mockApi } from '@/testing/api';
import { shopSales } from '@/testing/fixtures';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));
let mockWindowWidth = 1440;
jest.mock('@/hooks/use-window-dimensions', () => ({
  useWindowDimensions: () => ({ width: mockWindowWidth, height: 900, scale: 1, fontScale: 1 }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockWindowWidth = 1440;
});

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function order(number: number, overrides: Partial<ShopOrder> = {}): ShopOrder {
  return {
    external_id: String(number),
    number: String(number),
    status: 'processing',
    status_display: 'W realizacji',
    total: '64.00',
    currency: 'PLN',
    items: 1,
    customer: `Klient ${number}`,
    placed_at: minutesAgo(60 * 24 * 3),
    ...overrides,
  };
}

const RECENT = [
  order(1042, {
    status: 'new',
    status_display: 'Nowe',
    total: '189.00',
    customer: 'Marta Wiśniewska',
    placed_at: minutesAgo(12),
  }),
  ...[1041, 1040, 1039, 1038, 1037, 1036].map((number) => order(number)),
];

const rows = () => screen.getAllByTestId(/^order-/);

test('on a wide screen the last five orders are a table, the new one marked', async () => {
  mockApi({ 'GET /shops/7/sales/': shopSales({ recent: RECENT }) });
  await render(<RecentOrders shopId={7} />);

  expect(await screen.findByText('Ostatnie zamówienia')).toBeOnTheScreen();
  for (const header of ['Numer', 'Klient', 'Kwota', 'Status', 'Kiedy']) {
    expect(screen.getByText(header)).toBeOnTheScreen();
  }
  expect(rows().map((row) => row.props.testID)).toEqual([
    'order-1042',
    'order-1041',
    'order-1040',
    'order-1039',
    'order-1038',
  ]);
  const fresh = screen.getByTestId('order-1042');
  expect(fresh).toHaveStyle({ backgroundColor: Colors.light.accentMuted });
  expect(within(fresh).getByText('#1042')).toBeOnTheScreen();
  expect(within(fresh).getByText('12 min temu')).toBeOnTheScreen();
  expect(within(fresh).getByText('Nowe')).toBeOnTheScreen();
  expect(screen.getByTestId('order-1041')).not.toHaveStyle({ backgroundColor: Colors.light.accentMuted });
});

test('on a phone they are a list, with long names cut to one line', async () => {
  mockWindowWidth = 390;
  mockApi({ 'GET /shops/7/sales/': shopSales({ recent: RECENT }) });
  await render(<RecentOrders shopId={7} />);

  expect(await screen.findByText('Marta Wiśniewska')).toHaveProp('numberOfLines', 1);
  expect(screen.queryByText('Numer')).toBeNull();
  expect(rows()).toHaveLength(5);
});

test('an order opens its details; all of them are a link away', async () => {
  mockApi({ 'GET /shops/7/sales/': shopSales({ recent: RECENT }) });
  await render(<RecentOrders shopId={7} />);

  await fireEvent.press(await screen.findByRole('button', { name: /^Zamówienie nr 1042, Nowe, 189,00/ }));
  expect(router.push).toHaveBeenCalledWith({
    pathname: '/shops/[id]/orders/[orderId]',
    params: { id: '7', orderId: '1042' },
  });

  await fireEvent.press(screen.getByRole('link', { name: 'Wszystkie zamówienia' }));
  expect(router.push).toHaveBeenCalledWith(sectionHref(7, 'orders'));
});

test('no orders yet says so', async () => {
  mockApi({ 'GET /shops/7/sales/': shopSales({ recent: [] }) });
  await render(<RecentOrders shopId={7} />);

  expect(await screen.findByText('Nie ma jeszcze zamówień.')).toBeOnTheScreen();
});

test('before the first read of the orders there is nothing', async () => {
  mockApi({ 'GET /shops/7/sales/': shopSales({ synced_at: null, recent: [] }) });
  const { toJSON } = await render(<RecentOrders shopId={7} />);

  expect(toJSON()).toBeNull();
});
