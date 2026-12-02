import { fireEvent, render, screen } from '@testing-library/react-native';
import { router, usePathname } from 'expo-router';

import { ShopSidebar } from '@/components/shop-sidebar';
import { sectionHref } from '@/constants/shop-sections';
import { useAuth } from '@/context/auth';
import { mockApi } from '@/testing/api';
import { shopDetail, shopSales } from '@/testing/fixtures';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));
jest.mock('@/context/auth', () => ({ useAuth: jest.fn() }));

const OLA = { first_name: 'Ola', last_name: 'Nowak', email: 'ola@example.com', plan: 'Standard' };

beforeEach(() => {
  jest.clearAllMocks();
  (usePathname as jest.Mock).mockReturnValue('/shops/7/orders/12');
  (useAuth as jest.Mock).mockReturnValue({ user: OLA });
});

function shopWith({ newOrders = 1, ...shop }: Parameters<typeof shopDetail>[0] & { newOrders?: number } = {}) {
  return mockApi({
    'GET /shops/7/': shopDetail(shop),
    'GET /shops/7/sales/': shopSales({ to_handle: { new: newOrders, processing: 0 } }),
  });
}

async function renderSidebar() {
  await render(<ShopSidebar shopId="7" />);
  await screen.findByText('Palarnia');
}

test('the current section is marked', async () => {
  shopWith();
  await renderSidebar();

  expect(screen.getByRole('link', { name: /^Zamówienia/ })).toBeSelected();
  expect(screen.getByRole('link', { name: 'Pulpit' })).not.toBeSelected();
});

test.each([
  [3, 'Zamówienia, 3 nowe'],
  [5, 'Zamówienia, 5 nowych'],
])('%i new orders are counted', async (count, label) => {
  shopWith({ newOrders: count });
  await renderSidebar();

  expect(await screen.findByRole('link', { name: label })).toBeOnTheScreen();
  expect(screen.getByText(String(count))).toBeOnTheScreen();
});

test('without new orders there is no count', async () => {
  const api = shopWith({ newOrders: 0 });
  await renderSidebar();
  await screen.findByRole('link', { name: 'Zamówienia' });

  expect(api.calls.map((call) => call.key)).toContain('GET /shops/7/sales/');
  expect(screen.queryByText('0')).toBeNull();
});

test('the staff sees no team, settings or panel', async () => {
  shopWith({ role: 'staff' });
  await renderSidebar();

  expect(screen.getByRole('link', { name: 'Rabaty' })).toBeOnTheScreen();
  expect(screen.queryByRole('link', { name: 'Zespół' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Ustawienia' })).toBeNull();
  expect(screen.queryByText('Panel WordPressa')).toBeNull();
});

test('the owner gets a quiet link to the panel', async () => {
  shopWith();
  await renderSidebar();

  await fireEvent.press(screen.getByRole('link', { name: 'Panel WordPressa' }));

  expect(router.push).toHaveBeenCalledWith({ pathname: '/shops/[id]/panel', params: { id: '7' } });
});

test('while the shop loads, only the dashboard', async () => {
  const api = mockApi({ 'GET /shops/7/': () => new Promise(() => {}) });
  await render(<ShopSidebar shopId="7" />);

  expect(screen.getByRole('link', { name: 'Pulpit' })).toBeOnTheScreen();
  expect(screen.queryByRole('link', { name: /^Zamówienia/ })).toBeNull();
  expect(screen.queryByText('Panel WordPressa')).toBeNull();
  expect(api.calls.map((call) => call.key)).toEqual(['GET /shops/7/']);
});

test('a section leads to its screen', async () => {
  shopWith();
  await renderSidebar();

  await fireEvent.press(screen.getByRole('link', { name: 'Produkty' }));

  expect(router.push).toHaveBeenCalledWith(sectionHref(7, 'products'));
});

test('help and the list of shops are at hand', async () => {
  shopWith();
  await renderSidebar();

  await fireEvent.press(screen.getByRole('link', { name: 'Pomoc' }));
  await fireEvent.press(screen.getByRole('link', { name: 'Moje sklepy' }));

  expect(router.push).toHaveBeenCalledWith('/help');
  expect(router.push).toHaveBeenCalledWith('/shops');
});

test('the account row names the person and their plan', async () => {
  shopWith();
  await renderSidebar();

  expect(screen.getByText('Ola Nowak')).toBeOnTheScreen();
  expect(screen.getByText('Plan Standard')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('link', { name: /Konto/ }));
  expect(router.push).toHaveBeenCalledWith('/account');
});

test('without a name or a plan, the account row shows the e-mail', async () => {
  (useAuth as jest.Mock).mockReturnValue({ user: { ...OLA, first_name: '', last_name: '', plan: null } });
  shopWith();
  await renderSidebar();

  expect(screen.getByText('ola@example.com')).toBeOnTheScreen();
  expect(screen.getByText('Bez planu')).toBeOnTheScreen();
});
