import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { useApiQuery } from '@/hooks/use-api-query';
import { ApiError } from '@/lib/api';
import { clearQueryCache } from '@/lib/query-cache';
import { mockApi } from '@/testing/api';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));

function Screen() {
  const { data, error } = useApiQuery<string>('/lista/');
  return <Text>{data ?? error?.message ?? 'czeka'}</Text>;
}

const connecting = new ApiError(503, { detail: 'Łączymy sklep z aplikacją.', code: 'connecting' });
const wait = () => act(() => jest.advanceTimersByTimeAsync(4000));

beforeEach(() => {
  clearQueryCache();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

test('loads by itself once the shop is connected', async () => {
  const api = mockApi({ 'GET /lista/': [connecting, connecting, 'gotowe'] });
  await render(<Screen />);
  expect(screen.getByText('Łączymy sklep z aplikacją.')).toBeTruthy();
  await wait();
  await wait();
  expect(screen.getByText('gotowe')).toBeTruthy();
  await wait();
  expect(api.calls).toHaveLength(3);
});

test('other errors wait for the user', async () => {
  const api = mockApi({ 'GET /lista/': new ApiError(503, { detail: 'Sklep nie odpowiada.' }) });
  await render(<Screen />);
  expect(screen.getByText('Sklep nie odpowiada.')).toBeTruthy();
  await wait();
  expect(api.calls).toHaveLength(1);
});
