import { fireEvent, render, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Linking } from 'react-native';

import ShopPanelScreen from '@/app/shops/[id]/panel';
import { PanelGroups } from '@/constants/panel-tasks';
import { ShopGuides } from '@/constants/shop-guides';
import { NotificationsProvider } from '@/context/notifications';
import type { Platform, ShopDetail } from '@/lib/types';
import { mockApi } from '@/testing/api';
import { shopDetail } from '@/testing/fixtures';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));

const ADMIN = 'http://palarnia.localhost:8080/wp-admin/';
const MAGENTO = { platform: 'magento', platform_display: 'Magento', panel_name: 'panel Magento' } as const;
const PLATFORMS: Platform[] = ['woocommerce', 'prestashop', 'magento'];

async function open(shop: ShopDetail, section?: string, adminUrl = ADMIN) {
  (useLocalSearchParams as jest.Mock).mockReturnValue({ id: '7', section });
  const api = mockApi({
    'GET /shops/7/': shop,
    'GET /shops/7/admin-access/': { admin_url: adminUrl, sent_to: 'a@example.com' },
  });
  await render(<ShopPanelScreen />, { wrapper: NotificationsProvider });
  return { api };
}

beforeEach(() => jest.clearAllMocks());

test('the owner sees what is done in the panel and opens the right page of WordPress', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
  await open(shopDetail(), 'rabaty');

  expect(await screen.findByText('Panel WordPressa')).toBeTruthy();
  expect(screen.getByText(/co na razie robi się tylko w panelu WordPressa/)).toBeTruthy();
  await fireEvent.press(
    await screen.findByRole('button', { name: 'Darmowa dostawa z kodem: otwórz w panelu sklepu' }),
  );

  expect(openURL).toHaveBeenCalledWith(`${ADMIN}edit.php?post_type=shop_coupon`);
  expect(screen.queryByText(/Panel otwiera się na stronie startowej/)).toBeNull();
});

test('without a section it opens on the orders; the menu changes the part', async () => {
  await open(shopDetail());

  expect(await screen.findByText('Zmiana adresu w zamówieniu')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Klienci' }));

  expect(router.setParams).toHaveBeenCalledWith({ section: 'klienci' });
});

test('a Magento panel opens on its start page, with the way in the menu', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
  const url = 'http://palarnia.localhost:8080/admin_k3x9/';
  await open(shopDetail(MAGENTO), 'produkty', url);

  expect(await screen.findByText(/Panel otwiera się na stronie startowej/)).toBeTruthy();
  expect(screen.getAllByText('Katalog → Produkty').length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByRole('button', { name: 'Terminy promocji: otwórz w panelu sklepu' }));

  expect(openURL).toHaveBeenCalledWith(url);
});

test('login and password are in the manual settings', async () => {
  await open(shopDetail());

  await fireEvent.press(await screen.findByRole('button', { name: 'Login i hasło' }));

  expect(router.push).toHaveBeenCalledWith({
    pathname: '/shops/[id]/settings',
    params: { id: '7', section: 'reczne' },
  });
});

test('the staff reads how it is done and whom to ask, without the way into the panel', async () => {
  const { api } = await open(shopDetail({ role: 'staff' }), 'produkty');

  expect(await screen.findByText(/Do panelu ma dostęp właściciel: Anna Kowalska/)).toBeTruthy();
  expect(screen.getByText('Warianty, np. rozmiary i kolory')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /panel/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Login i hasło' })).toBeNull();
  expect(api.calls.map((call) => call.key)).toEqual(['GET /shops/7/']);
});

test('a suspended shop explains when the panel opens', async () => {
  await open(shopDetail({ status: 'suspended' }));

  expect(await screen.findByText('Panel otworzysz, gdy sklep będzie działał.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Otwórz panel sklepu' })).toBeNull();
});

describe.each(PLATFORMS)('%s', (platform) => {
  const tasks = PanelGroups.flatMap((group) => group.tasks[platform]);
  const tips = ShopGuides[platform].flatMap((guide) => guide.tips);

  test('every part says what to do and where', () => {
    for (const group of PanelGroups) expect(group.tasks[platform].length).toBeGreaterThan(0);
    for (const task of tasks) expect(Boolean(task.text && task.menu)).toBe(true);
  });

  test('only the WordPress panel has addresses of its pages', () => {
    for (const task of tasks) expect(Boolean(task.adminPath)).toBe(platform === 'woocommerce');
    for (const tip of tips) expect(Boolean(tip.adminPath)).toBe(platform === 'woocommerce' && !tip.app);
  });

  test('titles within a part are unique', () => {
    for (const group of PanelGroups) {
      const titles = group.tasks[platform].map((task) => task.title);
      expect(new Set(titles).size).toBe(titles.length);
    }
  });
});
