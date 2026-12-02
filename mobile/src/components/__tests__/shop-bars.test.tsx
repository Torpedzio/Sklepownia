import { fireEvent, render, screen } from '@testing-library/react-native';
import { router, usePathname } from 'expo-router';

import { ShopTabBar, ShopTopBar } from '@/components/shop-bars';
import { sectionHref } from '@/constants/shop-sections';
import { mockApi } from '@/testing/api';
import { shopDetail, shopSales } from '@/testing/fixtures';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  (usePathname as jest.Mock).mockReturnValue('/shops/7');
});

function shopWith(shop: Parameters<typeof shopDetail>[0] = {}) {
  mockApi({
    'GET /shops/7/': shopDetail(shop),
    'GET /shops/7/sales/': shopSales({ to_handle: { new: 2, processing: 0 } }),
  });
}

const tabs = () => screen.getAllByRole('tab').map((tab) => tab.props.accessibilityLabel);

test('the owner of a running shop has the dashboard, orders with the new ones counted, products and more', async () => {
  shopWith();
  await render(<ShopTabBar shopId="7" />);

  await screen.findByRole('tab', { name: 'Zamówienia, 2 nowe' });
  expect(tabs()).toEqual(['Pulpit', 'Zamówienia, 2 nowe', 'Produkty', 'Więcej']);
  expect(screen.getByRole('tab', { name: 'Pulpit' })).toBeSelected();
});

test('a shop being set up has the dashboard and more', async () => {
  shopWith({ status: 'provisioning' });
  await render(<ShopTabBar shopId="7" />);
  await screen.findByRole('tab', { name: 'Pulpit' });

  expect(tabs()).toEqual(['Pulpit', 'Więcej']);
});

test.each(['/shops/7/more', '/shops/7/customers', '/shops/7/panel'])('on %s, “Więcej” is marked', async (pathname) => {
  (usePathname as jest.Mock).mockReturnValue(pathname);
  shopWith();
  await render(<ShopTabBar shopId="7" />);

  expect(await screen.findByRole('tab', { name: 'Więcej' })).toBeSelected();
});

test('a form or a detail has no bar, so it doesn’t ride above the keyboard', async () => {
  (usePathname as jest.Mock).mockReturnValue('/shops/7/products/new');
  shopWith();
  await render(<ShopTabBar shopId="7" />);

  expect(screen.queryByTestId('shop-tab-bar')).toBeNull();
});

test('from the dashboard a section opens over it', async () => {
  shopWith();
  await render(<ShopTabBar shopId="7" />);

  await fireEvent.press(await screen.findByRole('tab', { name: 'Produkty' }));

  expect(router.push).toHaveBeenCalledWith(sectionHref(7, 'products'));
});

test('from one section the next takes its place, so going back leads to the dashboard', async () => {
  (usePathname as jest.Mock).mockReturnValue('/shops/7/orders');
  shopWith();
  await render(<ShopTabBar shopId="7" />);

  await fireEvent.press(await screen.findByRole('tab', { name: 'Więcej' }));

  expect(router.dismissTo).toHaveBeenCalledWith(sectionHref(7, 'more'));
  expect(router.push).not.toHaveBeenCalled();
});

test('the dashboard is returned to, not opened again', async () => {
  (usePathname as jest.Mock).mockReturnValue('/shops/7/orders');
  shopWith();
  await render(<ShopTabBar shopId="7" />);

  await fireEvent.press(await screen.findByRole('tab', { name: 'Pulpit' }));

  expect(router.dismissTo).toHaveBeenCalledWith(sectionHref(7, 'index'));
});

test('the current section stays as it is', async () => {
  (usePathname as jest.Mock).mockReturnValue('/shops/7/products');
  shopWith();
  await render(<ShopTabBar shopId="7" />);

  await fireEvent.press(await screen.findByRole('tab', { name: 'Produkty' }));

  expect(router.push).not.toHaveBeenCalled();
  expect(router.dismissTo).not.toHaveBeenCalled();
});

test('the top bar switches shops', async () => {
  shopWith();
  await render(<ShopTopBar shopId="7" />);

  expect(await screen.findByRole('button', { name: 'Zmień sklep. Wybrany: Palarnia, Aktywny' })).toBeOnTheScreen();
});
