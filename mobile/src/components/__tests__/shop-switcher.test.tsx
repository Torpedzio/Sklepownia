import { fireEvent, render, screen } from '@testing-library/react-native';
import { router, usePathname } from 'expo-router';

import { ShopSwitcher } from '@/components/shop-switcher';
import { sectionHref } from '@/constants/shop-sections';
import { mockApi } from '@/testing/api';
import { shopDetail } from '@/testing/fixtures';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));

const current = shopDetail();
const SHOPS = [
  current,
  shopDetail({ id: 9, name: 'Kwiaciarnia' }),
  shopDetail({ id: 10, name: 'Sklep Ani', role: 'staff' }),
  shopDetail({ id: 11, name: 'Nowy sklep', status: 'provisioning' }),
];

beforeEach(() => {
  jest.clearAllMocks();
  (usePathname as jest.Mock).mockReturnValue('/shops/7/team');
});

async function open() {
  const api = mockApi({ 'GET /shops/': [SHOPS] });
  await render(<ShopSwitcher shop={current} />);
  expect(api.calls).toEqual([]);
  await fireEvent.press(screen.getByRole('button', { name: 'Zmień sklep. Wybrany: Palarnia, Aktywny' }));
  await screen.findByText('Kwiaciarnia');
  return api;
}

test('the shops are listed once the switcher opens, the current one marked', async () => {
  const api = await open();

  expect(api.calls.map((call) => call.key)).toEqual(['GET /shops/']);
  expect(screen.getByRole('button', { name: /^Palarnia/ })).toBeSelected();
  expect(screen.getByRole('button', { name: /^Kwiaciarnia/ })).not.toBeSelected();
});

test('another shop opens on the same section', async () => {
  await open();

  await fireEvent.press(screen.getByRole('button', { name: /^Kwiaciarnia/ }));

  expect(router.replace).toHaveBeenCalledWith(sectionHref(9, 'team'));
});

test.each([
  ['the person is its staff', /^Sklep Ani/, 10],
  ['it is still being set up', /^Nowy sklep/, 11],
])('a shop without that section opens on its dashboard when %s', async (_, name, id) => {
  await open();

  await fireEvent.press(screen.getByRole('button', { name }));

  expect(router.replace).toHaveBeenCalledWith(sectionHref(id, 'index'));
});

test('the list of all shops is one press away', async () => {
  await open();

  await fireEvent.press(screen.getByRole('link', { name: 'Wszystkie sklepy' }));

  expect(router.replace).toHaveBeenCalledWith('/shops');
});

test('a long shop name stays on one line', async () => {
  await render(<ShopSwitcher shop={shopDetail({ name: 'Pracownia Ceramiki i Rękodzieła Oli z Krakowa' })} />);

  expect(screen.getByText('Pracownia Ceramiki i Rękodzieła Oli z Krakowa').props.numberOfLines).toBe(1);
});
