import { act, fireEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import * as shopLayout from '@/app/shops/[id]/_layout';
import { mockApi } from '@/testing/api';
import { shopDetail, shopSales } from '@/testing/fixtures';

jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));

const SCREENS = [
  'index',
  'settings',
  'sales',
  'orders',
  'orders/[orderId]',
  'products',
  'products/new',
  'products/categories',
  'products/[productId]',
  'products/[productId]/edit',
  'customers',
  'customers/[customerId]',
  'discounts',
  'discounts/[discountId]',
  'panel',
  'team',
  'history',
  'more',
];

// The real layout (with its settings) over stand-in screens that only say which one is showing.
const routes = Object.fromEntries([
  ['shops/[id]/_layout', shopLayout],
  ...SCREENS.map((name) => [
    `shops/[id]/${name}`,
    function Stub() {
      return <Text>{name}</Text>;
    },
  ]),
]);

test('opened straight on an order, e.g. from a notification, going back shows the shop dashboard', async () => {
  mockApi({ 'GET /shops/7/': shopDetail(), 'GET /shops/7/sales/': shopSales() });
  await renderRouter(routes, { initialUrl: '/shops/7/orders/12' });
  expect(screen.getByText('orders/[orderId]')).toBeOnTheScreen();

  await act(() => router.back());

  expect(screen).toHavePathname('/shops/7');
  expect(screen.getByText('index')).toBeOnTheScreen();
});

test('on a phone, going from section to section by the bottom bar, going back shows the dashboard', async () => {
  mockApi({ 'GET /shops/7/': shopDetail(), 'GET /shops/7/sales/': shopSales() });
  await renderRouter(routes, { initialUrl: '/shops/7' });

  await fireEvent.press(await screen.findByRole('tab', { name: /^Zamówienia/ }));
  expect(screen).toHavePathname('/shops/7/orders');
  await fireEvent.press(screen.getByRole('tab', { name: 'Produkty' }));
  expect(screen).toHavePathname('/shops/7/products');
  await fireEvent.press(screen.getByRole('tab', { name: 'Więcej' }));
  expect(screen).toHavePathname('/shops/7/more');

  await act(() => router.back());

  expect(screen).toHavePathname('/shops/7');
});
