import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Linking } from 'react-native';

import ShopScreen from '@/app/shops/[id]';
import { Fonts } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { NotificationsProvider } from '@/context/notifications';
import { ApiError } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import type { ShopDetail } from '@/lib/types';
import { mockApi, type Routes } from '@/testing/api';
import { shopChecklist, shopDetail, shopSales, shopSettings } from '@/testing/fixtures';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));
jest.mock('@/lib/confirm', () => ({ confirm: jest.fn(async () => true) }));
jest.mock('@/context/auth', () => ({ useAuth: jest.fn() }));

const SHOP = 'GET /shops/7/';

async function open(shop: ShopDetail | ShopDetail[], routes: Routes = {}) {
  (useLocalSearchParams as jest.Mock).mockReturnValue({ id: '7' });
  const api = mockApi({ [SHOP]: Array.isArray(shop) ? shop : [shop], ...routes });
  await render(<ShopScreen />, { wrapper: NotificationsProvider });
  return { api };
}

beforeEach(() => {
  jest.clearAllMocks();
  (useAuth as jest.Mock).mockReturnValue({ user: { first_name: 'Ola' } });
});

test('a running shop shows its settings at a glance and what is missing', async () => {
  await open(shopDetail(), { 'GET /shops/7/settings/': shopSettings() });

  expect(await screen.findByText('Ustawienia w skrócie')).toBeTruthy();
  expect(
    screen.getByText('Zanim ogłosisz sklep, ustaw płatności i wysyłkę. Bez tego klienci nie złożą zamówienia.'),
  ).toBeTruthy();
  expect(screen.getByText('Brak. Klienci nie mają jak zapłacić.')).toBeTruthy();
  // The receipt keeps the record of the setup.
  expect(screen.getByText('Zakładanie sklepu')).toBeTruthy();
});

test('the shop address is set in the monospace font, so dots and digits stay apart', async () => {
  await open(shopDetail({ status: 'failed' }));

  expect(await screen.findByText('http://palarnia.localhost:8080')).toHaveStyle({ fontFamily: Fonts.mono });
});

test('a shop ready to sell says so', async () => {
  const ready = shopSettings({
    payments: { cash_on_delivery_enabled: true },
    shipping: { local_pickup_enabled: true },
  });
  await open(shopDetail(), { 'GET /shops/7/settings/': ready });

  expect(await screen.findByText(/Klienci mogą już kupować/)).toBeTruthy();
});

test('a closed shop says customers cannot see it', async () => {
  await open(shopDetail(), { 'GET /shops/7/settings/': shopSettings({ availability: { is_open: false } }) });

  expect(await screen.findByText('Sklep jest zamknięty dla klientów')).toBeTruthy();
});

test('a shop that does not answer says so and that it is being looked into', async () => {
  const since = new Date();
  since.setHours(10, 42, 0, 0);
  await open(shopDetail({ down_since: since.toISOString() }), {
    'GET /shops/7/settings/': shopSettings(),
    'GET /shops/7/sales/': shopSales(),
  });

  expect(await screen.findByText('Sklep nie działa')).toBeTruthy();
  expect(
    screen.getByText(
      'Od 10:42 klienci nie mogą wejść do sklepu. Już to sprawdzamy i damy znać, gdy znowu zadziała.',
    ),
  ).toBeTruthy();
  expect(screen.getByText('Nie odpowiada')).toBeTruthy();
  expect(screen.queryByText('Aktywny')).toBeNull();
  expect(screen.getByRole('button', { name: 'Otwórz sklep' })).toBeTruthy();
  // The alarm comes before the sales.
  await screen.findByText('Szczegóły sprzedaży');
  const tree = JSON.stringify(screen.toJSON());
  expect(tree.indexOf('Sklep nie działa')).toBeLessThan(tree.indexOf('Szczegóły sprzedaży'));
});

test('the buttons open the shop, its settings and the WordPress panel', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue();
  await open(shopDetail(), { 'GET /shops/7/settings/': shopSettings() });

  await fireEvent.press(await screen.findByRole('button', { name: 'Otwórz sklep' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Ustawienia sklepu' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Panel WordPressa' }));

  expect(openURL).toHaveBeenCalledWith('http://palarnia.localhost:8080');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/shops/[id]/settings', params: { id: '7' } });
  expect(router.push).toHaveBeenCalledWith({ pathname: '/shops/[id]/panel', params: { id: '7' } });
});

test('a running shop shows its start checklist, which opens the settings it needs', async () => {
  await open(shopDetail(), { 'GET /shops/7/settings/': shopSettings(), 'GET /shops/7/checklist/': shopChecklist() });

  expect(await screen.findByText('Do zrobienia')).toBeTruthy();
  await fireEvent.press(screen.getAllByRole('button', { name: 'Ustaw płatności' }).at(-1)!);

  expect(router.push).toHaveBeenCalledWith({
    pathname: '/shops/[id]/settings',
    params: { id: '7', section: 'platnosci' },
  });
});

test('a running shop greets and shows its sales; its sections are in the menu, not on the dashboard', async () => {
  await open(shopDetail(), { 'GET /shops/7/settings/': shopSettings(), 'GET /shops/7/sales/': shopSales() });

  expect(screen.getByText('Dzień dobry, Ola')).toBeTruthy();
  expect(await screen.findByText('320 zł')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Szczegóły sprzedaży' })).toBeTruthy();
  // The greeting takes the place of the shop's name.
  expect(screen.queryByText('Palarnia')).toBeNull();
  expect(screen.getAllByRole('button', { name: 'Otwórz sklep' })).toHaveLength(1);
  for (const name of ['Zobacz sprzedaż', 'Zamówienia', 'Produkty', 'Klienci', 'Kody rabatowe']) {
    expect(screen.queryByRole('button', { name })).toBeNull();
  }
});

test('a running shop lists its last orders; on a narrow screen what to do comes first', async () => {
  await open(shopDetail(), {
    'GET /shops/7/settings/': shopSettings(),
    'GET /shops/7/sales/': shopSales(),
    'GET /shops/7/checklist/': shopChecklist(),
  });

  expect(await screen.findByText('Ostatnie zamówienia')).toBeTruthy();
  expect(screen.getByTestId('order-1041')).toBeTruthy();
  await screen.findByText('Do zrobienia');
  const tree = JSON.stringify(screen.toJSON());
  expect(tree.indexOf('Do zrobienia')).toBeLessThan(tree.indexOf('Szczegóły sprzedaży'));
});

test('a shop being set up shows progress and cannot be deleted yet', async () => {
  await open(shopDetail({ status: 'provisioning' }));

  expect(await screen.findByText('Zakładamy Twój sklep…')).toBeTruthy();
  expect(screen.getByText('To potrwa około dwóch minut')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Usuń sklep' })).toBeNull();
});

test('the end of setup is announced when it happens on screen', async () => {
  jest.useFakeTimers();
  try {
    await open([shopDetail({ status: 'provisioning' }), shopDetail()], {
      'GET /shops/7/settings/': shopSettings(),
    });
    await screen.findByText('Zakładamy Twój sklep…');

    // The screen polls while the shop is being set up.
    await jest.advanceTimersByTimeAsync(1600);

    expect(await screen.findByText('Sklep „Palarnia” jest gotowy. Możesz dodawać produkty.')).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});

test('opened again, the shop shows at once, and a setup that ended meanwhile is not announced', async () => {
  await open(shopDetail({ status: 'provisioning' }));
  await screen.findByText('Zakładamy Twój sklep…');
  await screen.unmount();

  // Back later: the cached copy shows while the shop is read again.
  let answer!: (shop: ShopDetail) => void;
  await open(shopDetail(), {
    [SHOP]: () => new Promise<ShopDetail>((resolve) => (answer = resolve)),
    'GET /shops/7/settings/': shopSettings(),
  });
  expect(screen.getByText('Zakładamy Twój sklep…')).toBeTruthy();
  await act(async () => answer(shopDetail()));

  expect(await screen.findByText('Ustawienia w skrócie')).toBeTruthy();
  expect(screen.queryByText('Sklep „Palarnia” jest gotowy. Możesz dodawać produkty.')).toBeNull();
});

test('a failed setup can be retried', async () => {
  const { api } = await open([shopDetail({ status: 'failed' }), shopDetail({ status: 'provisioning' })], {
    'POST /shops/7/retry/': shopDetail({ status: 'pending' }),
  });

  expect(await screen.findByText('WordPress nie wystartował.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Spróbuj ponownie' }));

  expect(api.sent('POST /shops/7/retry/')).toHaveLength(1);
  expect(await screen.findByText('Wznawiamy zakładanie od kroku, który się nie udał.')).toBeTruthy();
});

test('deleting asks first, then goes back', async () => {
  const { api } = await open(shopDetail(), {
    'GET /shops/7/settings/': shopSettings(),
    'DELETE /shops/7/': null,
  });

  await fireEvent.press(await screen.findByRole('button', { name: 'Usuń sklep' }));

  expect(confirm).toHaveBeenCalledWith('Usunąć sklep?', expect.stringContaining('Palarnia'), 'Usuń sklep');
  await waitFor(() => expect(router.back).toHaveBeenCalled());
  expect(api.sent('DELETE /shops/7/')).toHaveLength(1);
});

test('deleting warns that the team loses the shop', async () => {
  (confirm as jest.Mock).mockResolvedValueOnce(false);
  const team = {
    owner: { id: 1, name: 'Anna', email: 'anna@example.com' },
    members: [{ id: 2, name: 'Ola', email: 'ola@example.com', joined_at: '' }],
    invitations: [],
    limit: 2,
    used: 1,
  };
  await open(shopDetail(), { 'GET /shops/7/settings/': shopSettings(), 'GET /shops/7/team/': team });
  await screen.findByRole('button', { name: 'Zarządzaj zespołem' });

  await fireEvent.press(screen.getByRole('button', { name: 'Usuń sklep' }));

  expect(confirm).toHaveBeenCalledWith(
    'Usunąć sklep?',
    expect.stringContaining('Osoby z zespołu stracą do niego dostęp, napiszemy do nich.'),
    'Usuń sklep',
  );
});

test('a shop no longer on the list says why, even with a remembered copy', async () => {
  const gone = new ApiError(404, { detail: 'Nie ma tego sklepu na Twojej liście.' });
  await open(shopDetail({ role: 'staff' }));
  expect(await screen.findByText('Sklep działa')).toBeTruthy();
  await screen.unmount();

  mockApi({ [SHOP]: gone });
  await render(<ShopScreen />, { wrapper: NotificationsProvider });

  expect(await screen.findByText('Nie ma tego sklepu na Twojej liście.')).toBeTruthy();
  expect(screen.queryByText('Sklep działa')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Wróć do listy sklepów' }));
  expect(router.dismissTo).toHaveBeenCalledWith('/shops');
});

test('deleting can be called off', async () => {
  (confirm as jest.Mock).mockResolvedValueOnce(false);
  const { api } = await open(shopDetail(), { 'GET /shops/7/settings/': shopSettings() });

  await fireEvent.press(await screen.findByRole('button', { name: 'Usuń sklep' }));

  expect(api.sent('DELETE /shops/7/')).toEqual([]);
});

test('a suspended shop can be brought back or the plan changed', async () => {
  const suspended = shopDetail({ status: 'suspended', status_display: 'Niedostępny w obecnym planie' });
  const { api } = await open([suspended, shopDetail()], {
    'POST /shops/7/resume/': shopDetail(),
    'GET /shops/7/settings/': shopSettings(),
  });

  expect(await screen.findByText('Sklep niedostępny w obecnym planie')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Zmień plan' }));
  expect(router.push).toHaveBeenCalledWith('/billing/change');

  await fireEvent.press(screen.getByRole('button', { name: 'Przywróć sklep' }));
  expect(api.sent('POST /shops/7/resume/')).toHaveLength(1);
  expect(await screen.findByText('Sklep „Palarnia” znów działa.')).toBeTruthy();
});

test('bringing a shop back explains when the plan is full', async () => {
  await open(shopDetail({ status: 'suspended', status_display: 'Niedostępny w obecnym planie' }), {
    'POST /shops/7/resume/': new ApiError(400, {
      detail: 'Twój plan pozwala na 1 sklep. Zmień plan albo usuń inny sklep, żeby przywrócić ten.',
    }),
  });

  await fireEvent.press(await screen.findByRole('button', { name: 'Przywróć sklep' }));

  expect(await screen.findByText(/Zmień plan albo usuń inny sklep/)).toBeTruthy();
});

test('a PrestaShop shop names its panel and asks only for what the app can set', async () => {
  const presta = shopDetail({ platform: 'prestashop', platform_display: 'PrestaShop', panel_name: 'panel PrestaShop' });
  const settings = shopSettings({}, { sections: ['general', 'availability', 'payments', 'appearance'] });
  await open(presta, { 'GET /shops/7/settings/': settings });

  expect(await screen.findByRole('button', { name: 'Panel PrestaShop' })).toBeTruthy();
  // A section the platform doesn't let the app change isn't asked for.
  expect(
    screen.getByText('Zanim ogłosisz sklep, ustaw płatności. Bez tego klienci nie złożą zamówienia.'),
  ).toBeTruthy();
  expect(screen.queryByText('Wysyłka')).toBeNull();
});

test('the tips open the right page of the WordPress panel', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue();
  await open(shopDetail(), {
    'GET /shops/7/settings/': shopSettings(),
    'GET /shops/7/admin-access/': { admin_url: 'http://palarnia.localhost:8080/wp-admin/', sent_to: 'a@example.com' },
  });

  await fireEvent.press(await screen.findByRole('tab', { name: 'Sprzedaż' }));
  await fireEvent.press(
    await screen.findByRole('button', { name: 'Pozwól Google znaleźć sklep: otwórz w panelu sklepu' }),
  );

  expect(openURL).toHaveBeenCalledWith('http://palarnia.localhost:8080/wp-admin/options-reading.php');
});

test('a tip about what the app does leads to the app, not to the panel', async () => {
  await open(shopDetail(), {
    'GET /shops/7/settings/': shopSettings(),
    'GET /shops/7/admin-access/': { admin_url: 'http://palarnia.localhost:8080/wp-admin/', sent_to: 'a@example.com' },
  });

  await fireEvent.press(await screen.findByRole('button', { name: 'Porada 3: Dodaj swoje produkty' }));
  expect(await screen.findByText('W aplikacji: Produkty → Dodaj produkt')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Dodaj swoje produkty: otwórz w aplikacji' }));

  expect(router.push).toHaveBeenCalledWith({ pathname: '/shops/[id]/products/new', params: { id: '7' } });
  expect(screen.queryByRole('button', { name: 'Dodaj swoje produkty: otwórz w panelu sklepu' })).toBeNull();
});

test('the first tip opens the company details in the app', async () => {
  await open(shopDetail(), { 'GET /shops/7/settings/': shopSettings() });

  await fireEvent.press(await screen.findByRole('button', { name: 'Uzupełnij dane firmy: otwórz w aplikacji' }));

  expect(router.push).toHaveBeenCalledWith({
    pathname: '/shops/[id]/settings',
    params: { id: '7', section: 'dane-firmy' },
  });
});

test('a Magento shop gets tips for its own panel, which open its start page', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue();
  const magento = shopDetail({ platform: 'magento', platform_display: 'Magento', panel_name: 'panel Magento' });
  await open(magento, {
    'GET /shops/7/settings/': shopSettings({}, { sections: ['general', 'payments', 'shipping', 'documents'] }),
    'GET /shops/7/admin-access/': { admin_url: 'http://palarnia.localhost:8080/admin_k3x9/', sent_to: 'a@example.com' },
  });

  await fireEvent.press(await screen.findByRole('tab', { name: 'Sprzedaż' }));
  expect(await screen.findByText('Zawartość → Wygląd → Konfiguracja')).toBeTruthy();
  await fireEvent.press(
    await screen.findByRole('button', { name: 'Pozwól Google znaleźć sklep: otwórz w panelu sklepu' }),
  );

  // Magento panel pages need a session key, so the tip opens the start page.
  expect(openURL).toHaveBeenCalledWith('http://palarnia.localhost:8080/admin_k3x9/');
  expect(screen.queryByText('Ustawienia → Czytanie')).toBeNull();
});

describe('team', () => {
  const team = {
    owner: { id: 1, name: 'Anna Kowalska', email: 'anna@example.com' },
    members: [{ id: 2, name: '', email: 'ola@example.com', joined_at: '2026-11-18T10:00:00Z' }],
    invitations: [
      { id: 5, email: 'jan@example.com', created_at: '2026-11-19T10:00:00Z', expires_at: '2026-11-26T10:00:00Z', expired: false },
    ],
    limit: 20,
    used: 2,
  };

  test('the owner sees who is on the team and goes to manage it', async () => {
    await open(shopDetail(), { 'GET /shops/7/settings/': shopSettings(), 'GET /shops/7/team/': team });

    expect(await screen.findByText('1 osoba z obsługi, 1 zaproszenie czeka.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Zarządzaj zespołem' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/shops/[id]/team', params: { id: '7' } });
    await fireEvent.press(screen.getByRole('button', { name: 'Historia działań' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/shops/[id]/history', params: { id: '7' } });
  });

  test('the staff sees the shop and its sales, without what belongs to the owner', async () => {
    const { api } = await open(shopDetail({ role: 'staff' }), { 'GET /shops/7/sales/': shopSales() });

    expect(await screen.findByText('Sklep działa')).toBeTruthy();
    expect(screen.getByText('Obsługujesz')).toBeTruthy();
    expect(screen.queryByText('Gotowe kroki')).toBeNull();
    expect(screen.getByText(/Sklep należy do: Anna Kowalska \(anna@example.com\)/)).toBeTruthy();
    for (const name of ['Ustawienia sklepu', 'Panel WordPressa', 'Usuń sklep', 'Zarządzaj zespołem', 'Historia działań']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    // Nothing asked of the owner-only endpoints.
    expect(api.calls.map((call) => call.key).filter((key) => /settings|admin-access|checklist|team/.test(key))).toEqual([]);
  });

  test('the staff can leave the team', async () => {
    const { api } = await open(shopDetail({ role: 'staff' }), {
      'GET /shops/7/sales/': shopSales(),
      'POST /shops/7/leave/': null,
    });

    await fireEvent.press(await screen.findByRole('button', { name: 'Opuść zespół' }));

    expect(confirm).toHaveBeenCalledWith('Opuścić zespół?', expect.stringContaining('Palarnia'), 'Opuść zespół');
    expect(api.sent('POST /shops/7/leave/')).toHaveLength(1);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/shops'));
  });

  test('a failed shop tells the staff that the owner retries', async () => {
    await open(shopDetail({ role: 'staff', status: 'failed' }));

    expect(await screen.findByText('Ponowić zakładanie może właściciel sklepu.')).toBeTruthy();
    expect(screen.queryByText('Zakładanie sklepu')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Spróbuj ponownie' })).toBeNull();
  });
});
