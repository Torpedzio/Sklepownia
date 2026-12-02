import { fireEvent, render, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import ShopMoreScreen from '@/app/shops/[id]/more';
import { sectionHref } from '@/constants/shop-sections';
import { mockApi } from '@/testing/api';
import { shopDetail } from '@/testing/fixtures';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  (useLocalSearchParams as jest.Mock).mockReturnValue({ id: '7' });
});

async function renderMore(shop: Parameters<typeof shopDetail>[0] = {}) {
  mockApi({ 'GET /shops/7/': shopDetail(shop) });
  await render(<ShopMoreScreen />);
  await screen.findByRole('link', { name: 'Wszystkie sklepy' });
}

const rows = () => screen.getAllByRole('link').map((row) => row.props.accessibilityLabel);

test('the owner finds the sections the bar has no room for, then the panel, help and the account', async () => {
  await renderMore();

  expect(rows()).toEqual([
    'Klienci',
    'Rabaty',
    'Sprzedaż',
    'Zespół',
    'Ustawienia',
    'Panel WordPressa',
    'Pomoc',
    'Konto',
    'Wszystkie sklepy',
  ]);
});

test('the staff has no team, settings or panel', async () => {
  await renderMore({ role: 'staff' });

  expect(rows()).toEqual(['Klienci', 'Rabaty', 'Sprzedaż', 'Pomoc', 'Konto', 'Wszystkie sklepy']);
});

test('a shop being set up leaves help, the account and the list of shops', async () => {
  await renderMore({ status: 'provisioning' });

  expect(rows()).toEqual(['Pomoc', 'Konto', 'Wszystkie sklepy']);
});

test('each row leads to its place', async () => {
  await renderMore();

  await fireEvent.press(screen.getByRole('link', { name: 'Rabaty' }));
  await fireEvent.press(screen.getByRole('link', { name: 'Panel WordPressa' }));
  await fireEvent.press(screen.getByRole('link', { name: 'Pomoc' }));
  await fireEvent.press(screen.getByRole('link', { name: 'Konto' }));
  await fireEvent.press(screen.getByRole('link', { name: 'Wszystkie sklepy' }));

  expect(router.push).toHaveBeenCalledWith(sectionHref(7, 'discounts'));
  expect(router.push).toHaveBeenCalledWith(sectionHref(7, 'panel'));
  expect(router.push).toHaveBeenCalledWith('/help');
  expect(router.push).toHaveBeenCalledWith('/account');
  expect(router.replace).toHaveBeenCalledWith('/shops');
});
