import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';

import { Greeting } from '@/components/dashboard/greeting';
import { sectionHref } from '@/constants/shop-sections';
import { useAuth } from '@/context/auth';
import { formatToday } from '@/lib/format';
import { mockApi } from '@/testing/api';
import { shopDetail, shopSales } from '@/testing/fixtures';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));
jest.mock('@/context/auth', () => ({ useAuth: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  (useAuth as jest.Mock).mockReturnValue({ user: { first_name: 'Ola' } });
});

test('greets by name with the date and what waits, leading to the orders', async () => {
  mockApi({ 'GET /shops/7/sales/': shopSales({ to_handle: { new: 1, processing: 3 } }) });
  await render(<Greeting shop={shopDetail()} />);

  expect(screen.getByText('Dzień dobry, Ola')).toBeOnTheScreen();
  const waiting = await screen.findByRole('link', { name: 'Jedno nowe zamówienie czeka na potwierdzenie.' });
  expect(screen.getByText(`${formatToday()}. Jedno nowe zamówienie czeka na potwierdzenie.`)).toBeOnTheScreen();

  await fireEvent.press(waiting);
  expect(router.push).toHaveBeenCalledWith(sectionHref(7, 'orders'));
});

test('opens the shop and adds a product', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue();
  mockApi({ 'GET /shops/7/sales/': shopSales() });
  await render(<Greeting shop={shopDetail()} />);

  await fireEvent.press(screen.getByRole('button', { name: 'Otwórz sklep' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Dodaj produkt' }));

  expect(openURL).toHaveBeenCalledWith('http://palarnia.localhost:8080');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/shops/[id]/products/new', params: { id: '7' } });
});

test('nothing waiting is said plainly, without a link', async () => {
  mockApi({ 'GET /shops/7/sales/': shopSales({ to_handle: { new: 0, processing: 0 } }) });
  await render(<Greeting shop={shopDetail()} />);

  expect(await screen.findByText(`${formatToday()}. Nic nie czeka na obsłużenie.`)).toBeOnTheScreen();
  expect(screen.queryByRole('link')).toBeNull();
});

test('before the first read of the orders it says they are being read', async () => {
  mockApi({ 'GET /shops/7/sales/': shopSales({ synced_at: null, refreshing: true }) });
  await render(<Greeting shop={shopDetail()} />);

  expect(await screen.findByText(`${formatToday()}. Odczytujemy zamówienia ze sklepu…`)).toBeOnTheScreen();
});

test('without a first name just “Dzień dobry”; a test shop and the staff are marked', async () => {
  (useAuth as jest.Mock).mockReturnValue({ user: { first_name: '' } });
  mockApi({ 'GET /shops/7/sales/': shopSales() });
  await render(<Greeting shop={shopDetail({ is_test: true, role: 'staff' })} />);

  expect(screen.getByText('Dzień dobry')).toBeOnTheScreen();
  expect(screen.getByText('Testowy')).toBeOnTheScreen();
  expect(screen.getByText('Obsługujesz')).toBeOnTheScreen();
});

test('a shop that does not answer says so beside the greeting', async () => {
  mockApi({ 'GET /shops/7/sales/': shopSales() });
  await render(<Greeting shop={shopDetail({ down_since: '2026-11-30T09:00:00Z' })} />);

  expect(screen.getByText('Nie odpowiada')).toBeOnTheScreen();
});
