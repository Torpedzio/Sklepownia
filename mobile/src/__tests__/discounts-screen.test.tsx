import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import ShopDiscountsScreen from '@/app/shops/[id]/discounts';
import ShopDiscountScreen from '@/app/shops/[id]/discounts/[discountId]';
import { NotificationsProvider } from '@/context/notifications';
import { ApiError } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { dayAhead, typedDay } from '@/lib/discounts';
import { clearQueryCache } from '@/lib/query-cache';
import type { Discount } from '@/lib/types';
import { mockApi } from '@/testing/api';
import { shopDetail } from '@/testing/fixtures';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));
jest.mock('@/lib/confirm', () => ({ confirm: jest.fn(async () => true) }));

const LIST = '/shops/7/discounts/';
const CODE = '/shops/7/discounts/2/';

const discount: Discount = {
  external_id: '2',
  code: 'STALY20',
  kind: 'amount',
  amount: '20.00',
  minimum: '150.00',
  starts: null,
  ends: null,
  limit: 100,
  per_customer: null,
  used: 3,
  active: true,
  state: 'on',
  advanced: false,
  currency: 'PLN',
};
const advanced: Discount = {
  ...discount, external_id: '2', code: 'DOSTAWA', kind: 'other', amount: null, minimum: null, advanced: true,
};

beforeEach(() => {
  jest.clearAllMocks();
  (confirm as jest.Mock).mockResolvedValue(true);
  clearQueryCache();
});

describe('the list', () => {
  async function open(routes: Record<string, unknown>) {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: '7' });
    const api = mockApi({ 'GET /shops/7/': shopDetail(), ...routes });
    await render(<ShopDiscountsScreen />, { wrapper: NotificationsProvider });
    return api;
  }

  test('says what each code gives and whether it works', async () => {
    const expired = { ...discount, external_id: '1', code: 'LATO', state: 'expired', ends: '2026-08-31' };
    await open({
      [`GET ${LIST}`]: { discounts: [discount], has_more: true },
      [`GET ${LIST}?page=2`]: { discounts: [expired], has_more: false },
    });

    await fireEvent.press(await screen.findByRole('button', { name: /^STALY20, Działa, −20,00\szł od 150,00\szł, Użyty 3 z 100 razy$/ }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/shops/[id]/discounts/[discountId]',
      params: { id: '7', discountId: '2' },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Pokaż więcej' }));
    expect(await screen.findByText('Po terminie')).toBeTruthy();
    expect(screen.getByText(/Do 31 sierpnia 2026/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pokaż więcej' })).toBeNull();
  });

  test('without codes it leads to the first one', async () => {
    await open({ [`GET ${LIST}`]: { discounts: [], has_more: false } });

    expect(await screen.findByText('Sklep nie ma jeszcze kodów')).toBeTruthy();
    expect(screen.queryByLabelText('Szukaj')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Dodaj kod' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/shops/[id]/discounts/[discountId]',
      params: { id: '7', discountId: 'new' },
    });
  });

  test('searches', async () => {
    await open({
      [`GET ${LIST}`]: { discounts: [discount], has_more: false },
      [`GET ${LIST}?q=zima`]: { discounts: [], has_more: false },
    });
    await fireEvent.changeText(await screen.findByLabelText('Szukaj'), ' zima ');
    await fireEvent(screen.getByLabelText('Szukaj'), 'submitEditing');
    expect(await screen.findByText('Nic nie znaleźliśmy')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Wyczyść wyszukiwanie' }));
    expect(await screen.findByText('STALY20')).toBeTruthy();
  });

  test('when the shop is silent', async () => {
    await open({ [`GET ${LIST}`]: [new ApiError(503, { detail: 'Sklep nie odpowiada.' }), { discounts: [discount], has_more: false }] });
    expect(await screen.findByText('Sklep nie odpowiada.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Spróbuj ponownie' }));
    expect(await screen.findByText('STALY20')).toBeTruthy();
  });
});

describe('a code', () => {
  async function open(discountId: string, routes: Record<string, unknown>, shop = {}) {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: '7', discountId });
    const api = mockApi({ 'GET /shops/7/': shopDetail(shop), ...routes });
    await render(<ShopDiscountScreen />, { wrapper: NotificationsProvider });
    return api;
  }
  const type = (label: string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);
  const press = (name: string, role = 'button') => fireEvent.press(screen.getByRole(role as 'button', { name }));

  test('a new one', async () => {
    const api = await open('new', { [`POST ${LIST}`]: { ...discount, code: 'ZIMA-15' } });
    await screen.findByText('Nowy kod');
    await type('Kod', ' ZIMA-15 ');
    await type('Zniżka (%)', '12,5');
    await type('Najmniejsza wartość koszyka (zł)', '100');
    await press('Do wybranego dnia', 'radio');
    await press('Tydzień');
    await type('Limit użyć', '50');
    await press('Dodaj kod');

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith({ pathname: '/shops/[id]/discounts', params: { id: '7' } }));
    expect(api.sent(`POST ${LIST}`)).toEqual([{
      code: 'ZIMA-15', kind: 'percent', amount: '12.5', minimum: '100', ends: dayAhead(7), limit: 50, per_customer: null,
    }]);
  });

  test('wrong values stay in the form', async () => {
    const api = await open('new', {
      [`POST ${LIST}`]: new ApiError(400, { code: ['W sklepie jest już taki kod.'] }),
    });
    await screen.findByText('Nowy kod');
    await type('Kod', 'ŻÓŁĆ');
    await type('Zniżka (%)', '101');
    await press('Do wybranego dnia', 'radio');
    await type('Ostatni dzień', typedDay(dayAhead(-1)));
    await type('Limit użyć', '0');
    await press('Dodaj kod');
    expect(screen.getByText(/bez polskich znaków/)).toBeTruthy();
    expect(screen.getByText('Zniżka może mieć najwyżej 100%.')).toBeTruthy();
    expect(screen.getByText('Ten dzień już minął.')).toBeTruthy();
    expect(screen.getByText(/^Wpisz liczbę od 1 do/)).toBeTruthy();
    expect(api.sent(`POST ${LIST}`)).toEqual([]);

    await type('Kod', 'LATO10');
    await press('Kwota', 'radio');
    await press('Bez terminu', 'radio');
    await type('Limit użyć', '');
    await press('Dodaj kod');
    expect(await screen.findByText('W sklepie jest już taki kod.')).toBeTruthy();
    expect(api.sent(`POST ${LIST}`)).toEqual([expect.objectContaining({ kind: 'amount', amount: '101', ends: null, limit: null })]);
  });

  test('sends only what was edited', async () => {
    const saved = { ...discount, minimum: null, limit: 200 };
    const api = await open('2', { [`GET ${CODE}`]: discount, [`PATCH ${CODE}`]: saved });
    await screen.findByText('Ustawienia kodu');
    await press('Zapisz');
    expect(api.sent(`PATCH ${CODE}`)).toEqual([]);

    await type('Zniżka (zł)', '20,00');
    await type('Najmniejsza wartość koszyka (zł)', '');
    await type('Limit użyć', '200');
    await press('Zapisz');
    expect(await screen.findByText('Użyty 3 z 200 razy')).toBeTruthy();
    expect(api.sent(`PATCH ${CODE}`)).toEqual([{ minimum: null, limit: 200 }]);
  });

  test('switching', async () => {
    const api = await open('2', {
      [`GET ${CODE}`]: discount, [`PATCH ${CODE}`]: { ...discount, active: false, state: 'off' },
    });
    await fireEvent.press(await screen.findByRole('switch', { name: 'Kod włączony' }));
    expect(await screen.findByText('Wyłączony')).toBeTruthy();
    expect(api.sent(`PATCH ${CODE}`)).toEqual([{ active: false }]);
  });

  test('one with conditions from the panel is only switched and deleted', async () => {
    const api = await open('2', { [`GET ${CODE}`]: advanced, [`DELETE ${CODE}`]: null });
    expect(await screen.findByText(/warunki ustawione w panelu/)).toBeTruthy();
    expect(screen.queryByText('Ustawienia kodu')).toBeNull();
    expect(screen.getByRole('switch', { name: 'Kod włączony' })).toBeTruthy();
    await press('Jak to zrobić w panelu');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/shops/[id]/panel', params: { id: '7', section: 'rabaty' } });

    await press('Usuń kod');
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(api.sent(`DELETE ${CODE}`)).toHaveLength(1);
  });

  test('deleting asks first, and only the owner', async () => {
    (confirm as jest.Mock).mockResolvedValue(false);
    const api = await open('2', { [`GET ${CODE}`]: discount });
    await screen.findByText('Ustawienia kodu');
    await press('Usuń kod');
    expect(api.sent(`DELETE ${CODE}`)).toEqual([]);
  });

  test('the staff edit it without deleting', async () => {
    await open('2', { [`GET ${CODE}`]: discount }, { role: 'staff' });
    expect(await screen.findByText('Ustawienia kodu')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Usuń kod' })).toBeNull();
  });

  test('one that is gone', async () => {
    await open('2', { [`GET ${CODE}`]: new ApiError(404, { detail: 'Sklep nie ma już tego kodu.' }) });
    expect(await screen.findByText('Sklep nie ma już tego kodu.')).toBeTruthy();
  });
});
