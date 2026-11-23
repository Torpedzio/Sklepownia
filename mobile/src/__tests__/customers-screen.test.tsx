import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Linking } from 'react-native';

import ShopCustomersScreen from '@/app/shops/[id]/customers';
import ShopCustomerScreen from '@/app/shops/[id]/customers/[customerId]';
import { NotificationsProvider } from '@/context/notifications';
import { ApiError } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { clearQueryCache, readQuery } from '@/lib/query-cache';
import type { Customer, CustomerDetail } from '@/lib/types';
import { mockApi } from '@/testing/api';
import { shopDetail } from '@/testing/fixtures';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));
jest.mock('@/lib/confirm', () => ({ confirm: jest.fn(async () => true) }));

const LIST = '/shops/7/customers/';
const CARD = '/shops/7/customers/5/';

const anna: Customer = {
  external_id: '5',
  name: 'Anna Nowak',
  email: 'anna@example.com',
  registered_at: '2026-10-01T10:00:00+02:00',
  guest: false,
};
const guest: Customer = { ...anna, external_id: 'order-12', name: 'Tomasz Bąk', registered_at: null, guest: true };

function detail(fields: Partial<CustomerDetail> = {}): CustomerDetail {
  return {
    ...anna,
    first_name: 'Anna',
    last_name: 'Nowak',
    phone: '+48 600 100 200',
    addresses: [
      { name: 'Anna Nowak', company: '', lines: ['ul. Polna 3'], postcode: '00-950', city: 'Warszawa', country: 'Polska', phone: '' },
    ],
    newsletter: null,
    orders: [
      {
        external_id: '31',
        number: '31',
        status: 'completed',
        status_display: 'Zrealizowane',
        total: '99.00',
        currency: 'PLN',
        placed_at: '2026-11-01T10:00:00+01:00',
      },
    ],
    more_orders: false,
    spent: '99.00',
    currency: 'PLN',
    ...fields,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  clearQueryCache();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

describe('the list', () => {
  async function open(routes: Record<string, unknown>) {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: '7' });
    const api = mockApi({ 'GET /shops/7/': shopDetail(), ...routes });
    await render(<ShopCustomersScreen />, { wrapper: NotificationsProvider });
    return api;
  }

  test('leads to a customer and loads more', async () => {
    const other = { ...anna, external_id: '4', name: '', email: 'bez@example.com' };
    await open({
      [`GET ${LIST}`]: { customers: [anna], has_more: true },
      [`GET ${LIST}?page=2`]: { customers: [other], has_more: false },
    });

    await fireEvent.press(await screen.findByRole('button', { name: /^Anna Nowak, anna@example.com, Konto od/ }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/shops/[id]/customers/[customerId]',
      params: { id: '7', customerId: '5' },
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Pokaż więcej' }));
    expect(await screen.findByText('Bez imienia i nazwiska')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pokaż więcej' })).toBeNull();
  });

  test('a whole address finds who bought without an account', async () => {
    await open({
      [`GET ${LIST}`]: { customers: [], has_more: false },
      [`GET ${LIST}?q=tomasz%40example.com`]: { customers: [guest], has_more: false },
      [`GET ${LIST}?q=nikt`]: { customers: [], has_more: false },
    });
    expect(await screen.findByText('Nikt nie ma jeszcze konta')).toBeTruthy();

    const search = screen.getByLabelText('Szukaj');
    await fireEvent.changeText(search, 'tomasz@example.com');
    await fireEvent(search, 'submitEditing');
    expect(await screen.findByText('Kupuje bez konta')).toBeTruthy();

    await fireEvent.changeText(search, 'nikt');
    await fireEvent(search, 'submitEditing');
    expect(await screen.findByText(/Żadne konto nie pasuje do „nikt”/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Wyczyść wyszukiwanie' }));
    expect(await screen.findByText('Nikt nie ma jeszcze konta')).toBeTruthy();
  });

  test('says why it cannot be read', async () => {
    await open({ [`GET ${LIST}`]: new ApiError(503, { detail: 'Sklep nie odpowiedział na czas.' }) });
    expect(await screen.findByText('Sklep nie odpowiedział na czas.')).toBeTruthy();
  });
});

describe('the customer', () => {
  async function open(customer: CustomerDetail, routes: Record<string, unknown> = {}, shop = {}) {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: '7', customerId: customer.external_id });
    const api = mockApi({
      'GET /shops/7/': shopDetail(shop),
      [`GET /shops/7/customers/${customer.external_id}/`]: customer,
      ...routes,
    });
    await render(<ShopCustomerScreen />, { wrapper: NotificationsProvider });
    await screen.findByText('Dane klienta');
    return api;
  }

  test('shows the contact data, addresses and orders', async () => {
    await open(detail());

    expect(screen.getByText('ul. Polna 3')).toBeTruthy();
    expect(screen.getByText(/1 zamówienie, opłacone i zrealizowane: 99,00/)).toBeTruthy();
    expect(screen.queryByText(/newsletter/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Zadzwoń' }));
    expect(Linking.openURL).toHaveBeenCalledWith('tel:+48600100200');
    await fireEvent.press(screen.getByRole('button', { name: /Zamówienie nr 31/ }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/shops/[id]/orders/[orderId]',
      params: { id: '7', orderId: '31' },
    });
  });

  test('saves only what changed', async () => {
    const saved = detail({ name: 'Anna Kowal', last_name: 'Kowal', newsletter: true });
    const api = await open(detail({ newsletter: false }), { [`PATCH ${CARD}`]: saved });

    await fireEvent.press(screen.getByRole('button', { name: 'Popraw dane' }));
    await fireEvent.changeText(screen.getByLabelText('Nazwisko'), ' Kowal ');
    await fireEvent.press(screen.getByRole('switch', { name: 'Zgoda na newsletter' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Zapisz' }));

    expect(await screen.findByText('Zapisane w sklepie.')).toBeTruthy();
    expect(api.sent(`PATCH ${CARD}`)).toEqual([{ last_name: 'Kowal', newsletter: true }]);
    expect(readQuery(CARD).data).toEqual(saved);
    expect(screen.queryByLabelText('Nazwisko')).toBeNull();
  });

  test('a refused address keeps the form', async () => {
    await open(detail(), {
      [`PATCH ${CARD}`]: new ApiError(400, { email: ['Inny klient tego sklepu ma już ten adres.'] }),
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Popraw dane' }));
    await fireEvent.changeText(screen.getByLabelText('E-mail'), 'jan@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Zapisz' }));

    expect(await screen.findByText('Inny klient tego sklepu ma już ten adres.')).toBeTruthy();
    expect(screen.getByLabelText('E-mail').props.value).toBe('jan@example.com');
  });

  test('nothing changed sends nothing', async () => {
    const api = await open(detail());
    await fireEvent.press(screen.getByRole('button', { name: 'Popraw dane' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Zapisz' }));

    expect(screen.queryByLabelText('Nazwisko')).toBeNull();
    expect(api.sent(`PATCH ${CARD}`)).toEqual([]);
  });

  test('the owner prepares the copy and opens both files', async () => {
    await open(detail(), {
      [`POST ${CARD}export/`]: { pdf: 'https://api.example.com/a/', json: 'https://api.example.com/b/' },
    });

    await fireEvent.press(await screen.findByRole('button', { name: 'Przygotuj kopię danych' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Otwórz PDF' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Pobierz JSON' }));

    expect((Linking.openURL as jest.Mock).mock.calls).toEqual([
      ['https://api.example.com/a/'],
      ['https://api.example.com/b/'],
    ]);
  });

  test('the owner deletes the account after confirming', async () => {
    const api = await open(detail(), { [`DELETE ${CARD}`]: null });
    (confirm as jest.Mock).mockResolvedValueOnce(false);
    const button = await screen.findByRole('button', { name: 'Usuń konto klienta' });

    await fireEvent.press(button);
    expect(api.sent(`DELETE ${CARD}`)).toEqual([]);

    await fireEvent.press(button);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({ pathname: '/shops/[id]/customers', params: { id: '7' } }),
    );
  });

  test('the shop’s refusal is shown', async () => {
    await open(detail(), { [`DELETE ${CARD}`]: new ApiError(409, { detail: 'Konto usuniesz po zakończeniu zamówień.' }) });
    await fireEvent.press(await screen.findByRole('button', { name: 'Usuń konto klienta' }));

    expect(await screen.findByText('Konto usuniesz po zakończeniu zamówień.')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  test('not while orders are being served', async () => {
    await open(detail({ orders: [{ ...detail().orders[0], status: 'new' }] }));

    expect(await screen.findByText('Konto usuniesz po zakończeniu zamówień w toku: 31.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Usuń konto klienta' })).toBeNull();
  });

  test('a guest has nothing to correct or delete', async () => {
    await open(detail({ ...guest }));

    expect(await screen.findByText(/nie ma konta do usunięcia/)).toBeTruthy();
    expect(screen.getByText('Adresy z zamówienia')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Popraw dane' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Przygotuj kopię danych' })).toBeTruthy();
  });

  test('where the app sees no reviews, it says so', async () => {
    await open(detail({ newsletter: true }), {}, { platform: 'prestashop' });
    expect(await screen.findByText(/Opinii o produktach aplikacja tu nie widzi/)).toBeTruthy();
  });

  test('the staff has no requests to answer', async () => {
    await open(detail(), {}, { role: 'staff' });

    expect(screen.getByRole('button', { name: 'Popraw dane' })).toBeTruthy();
    await waitFor(() => expect(readQuery('/shops/7/').data).toBeTruthy());
    expect(screen.queryByText('Wnioski RODO')).toBeNull();
  });
});
