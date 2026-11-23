import { fireEvent, render, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import ShopCategoriesScreen from '@/app/shops/[id]/products/categories';
import ShopProductsScreen from '@/app/shops/[id]/products';
import { NotificationsProvider } from '@/context/notifications';
import { ApiError } from '@/lib/api';
import { categoryBranch, categoryDepth, categoryPath } from '@/lib/categories';
import { confirm } from '@/lib/confirm';
import { clearQueryCache, readQuery } from '@/lib/query-cache';
import type { ProductCategories, TreeCategory } from '@/lib/types';
import { mockApi } from '@/testing/api';
import { shopDetail } from '@/testing/fixtures';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));
jest.mock('@/lib/confirm', () => ({ confirm: jest.fn(async () => true) }));

const PATH = '/shops/7/products/categories/';

function category(id: string, name: string, parent: string | null = null, products = 0): TreeCategory {
  return { id, name, parent, products };
}

const TREE: ProductCategories = {
  categories: [
    category('1', 'Dom', null, 5),
    category('2', 'Kuchnia', '1', 1),
    category('3', 'Filiżanki', '2', 2),
    category('4', 'Prezenty'),
  ],
};

async function open(routes: Record<string, unknown> = {}, shop = {}) {
  (useLocalSearchParams as jest.Mock).mockReturnValue({ id: '7' });
  const api = mockApi({ 'GET /shops/7/': shopDetail(shop), [`GET ${PATH}`]: TREE, ...routes });
  await render(<ShopCategoriesScreen />, { wrapper: NotificationsProvider });
  return { api };
}

beforeEach(() => {
  jest.clearAllMocks();
  clearQueryCache();
});

test('paths, depths and branches of the tree', () => {
  const { categories } = TREE;
  expect(categoryPath(categories, '3')).toBe('Dom › Kuchnia › Filiżanki');
  expect(categories.map((item) => categoryDepth(categories, item.id))).toEqual([0, 1, 2, 0]);
  expect([...categoryBranch(categories, '2')]).toEqual(['2', '3']);
});

test('the product list leads to the categories', async () => {
  (useLocalSearchParams as jest.Mock).mockReturnValue({ id: '7' });
  mockApi({ 'GET /shops/7/': shopDetail(), 'GET /shops/7/products/': { currency: 'PLN', products: [], has_more: false } });
  await render(<ShopProductsScreen />, { wrapper: NotificationsProvider });

  await fireEvent.press(await screen.findByRole('button', { name: 'Kategorie' }));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/shops/[id]/products/categories', params: { id: '7' } });
});

test('shows the tree with how many products each has', async () => {
  await open();

  expect(await screen.findByRole('button', { name: 'Filiżanki' })).toBeTruthy();
  expect(screen.getByText('5 produktów')).toBeTruthy();
  expect(screen.getByText('1 produkt')).toBeTruthy();
  expect(screen.getByText('2 produkty')).toBeTruthy();
});

test('adds one inside another and keeps the answer', async () => {
  const answer = { categories: [...TREE.categories, category('5', 'Kubki', '4')] };
  const { api } = await open({ [`POST ${PATH}`]: answer });

  await fireEvent.press(await screen.findByRole('button', { name: 'Dodaj kategorię' }));
  await fireEvent.changeText(screen.getByLabelText('Nazwa kategorii'), ' Kubki ');
  await fireEvent.press(screen.getByRole('radio', { name: 'Prezenty' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Dodaj' }));

  expect(await screen.findByText('Dodane: „Kubki”.')).toBeTruthy();
  expect(api.sent(`POST ${PATH}`)).toEqual([{ name: 'Kubki', parent: '4' }]);
  expect(screen.getByRole('button', { name: 'Kubki' })).toBeTruthy();
  expect(screen.queryByLabelText('Nazwa kategorii')).toBeNull();
  expect(readQuery(PATH).data).toBe(answer);
});

test('a name is needed, and what the shop refuses is shown under the field', async () => {
  const { api } = await open({
    [`POST ${PATH}`]: new ApiError(400, { name: ['W tym miejscu jest już kategoria o takiej nazwie.'] }),
  });

  await fireEvent.press(await screen.findByRole('button', { name: 'Dodaj kategorię' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Dodaj' }));
  expect(screen.getByText('Podaj nazwę kategorii.')).toBeTruthy();
  expect(api.sent(`POST ${PATH}`)).toEqual([]);

  await fireEvent.changeText(screen.getByLabelText('Nazwa kategorii'), 'Dom');
  await fireEvent.press(screen.getByRole('button', { name: 'Dodaj' }));
  expect(await screen.findByText('W tym miejscu jest już kategoria o takiej nazwie.')).toBeTruthy();
  expect(screen.getByLabelText('Nazwa kategorii').props.value).toBe('Dom');
});

test('renames sending only the name, and never offers its own branch as the parent', async () => {
  const { api } = await open({ [`PATCH ${PATH}2/`]: TREE });

  await fireEvent.press(await screen.findByRole('button', { name: 'Kuchnia' }));
  expect(screen.getAllByRole('radio').map((radio) => radio.props.accessibilityState.selected)).toEqual([
    false,
    true,
    false,
  ]);
  expect(screen.queryByRole('radio', { name: 'Dom › Kuchnia › Filiżanki' })).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Nazwa kategorii'), 'Do kuchni');
  await fireEvent.press(screen.getByRole('button', { name: 'Zapisz' }));

  expect(await screen.findByText('Zapisane w sklepie.')).toBeTruthy();
  expect(api.sent(`PATCH ${PATH}2/`)).toEqual([{ name: 'Do kuchni' }]);
});

test('moves one to the top', async () => {
  const { api } = await open({ [`PATCH ${PATH}3/`]: TREE });

  await fireEvent.press(await screen.findByRole('button', { name: 'Filiżanki' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Żadna (główna kategoria)' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Zapisz' }));

  await screen.findByText('Zapisane w sklepie.');
  expect(api.sent(`PATCH ${PATH}3/`)).toEqual([{ parent: null }]);
});

test('nothing changed only closes it', async () => {
  const { api } = await open();

  await fireEvent.press(await screen.findByRole('button', { name: 'Filiżanki' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Zapisz' }));

  expect(screen.queryByLabelText('Nazwa kategorii')).toBeNull();
  expect(api.calls.map((call) => call.key)).not.toContain(`PATCH ${PATH}3/`);
});

describe('deleting', () => {
  test('the owner deletes after confirming', async () => {
    const left = { categories: TREE.categories.slice(0, 3) };
    await open({ [`DELETE ${PATH}4/`]: left });

    await fireEvent.press(await screen.findByRole('button', { name: 'Prezenty' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Usuń kategorię' }));

    expect(await screen.findByText('Usunięte: „Prezenty”.')).toBeTruthy();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Prezenty' })).toBeNull();
  });

  test('one refused by the shop stays', async () => {
    await open({ [`DELETE ${PATH}4/`]: new ApiError(503, { detail: 'Domyślnej kategorii nie można usunąć.' }) });

    await fireEvent.press(await screen.findByRole('button', { name: 'Prezenty' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Usuń kategorię' }));

    expect(await screen.findByText('Domyślnej kategorii nie można usunąć.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Prezenty' })).toBeTruthy();
  });

  test('one with subcategories says what to do first', async () => {
    await open();

    await fireEvent.press(await screen.findByRole('button', { name: 'Dom' }));
    expect(screen.getByText(/^Ma podkategorie/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Usuń kategorię' })).toBeNull();
  });

  test('the staff edits but does not delete', async () => {
    await open({}, { role: 'staff' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Prezenty' }));
    expect(screen.getByRole('button', { name: 'Zapisz' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Usuń kategorię' })).toBeNull();
  });
});

test('a shop without categories and one that does not answer', async () => {
  await open({ [`GET ${PATH}`]: { categories: [] } });
  expect(await screen.findByText('Sklep nie ma jeszcze kategorii')).toBeTruthy();
  await screen.unmount();

  clearQueryCache();
  await open({ [`GET ${PATH}`]: new ApiError(503, { detail: 'Sklep nie odpowiedział na czas.' }) });
  expect(await screen.findByText('Sklep nie odpowiedział na czas.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Spróbuj ponownie' })).toBeTruthy();
});
