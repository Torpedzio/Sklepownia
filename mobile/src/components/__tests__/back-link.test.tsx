import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { BackLink } from '@/components/back-link';

jest.mock('expo-router', () => require('@/testing/router'));
let mockWindowWidth = 1280;
jest.mock('@/hooks/use-window-dimensions', () => ({
  useWindowDimensions: () => ({ width: mockWindowWidth, height: 800, scale: 1, fontScale: 1 }),
}));

const ORDERS = { pathname: '/shops/[id]/orders', params: { id: '7' } } as const;

beforeEach(() => {
  jest.clearAllMocks();
  mockWindowWidth = 1280;
});

test('beside the menu, a detail leads back to its section', async () => {
  await render(<BackLink fallback={ORDERS} label="Zamówienia" />);

  await fireEvent.press(screen.getByRole('link', { name: 'Wróć: Zamówienia' }));

  expect(router.back).toHaveBeenCalled();
});

test('opened straight from a link, it goes to the section instead', async () => {
  (router.canGoBack as jest.Mock).mockReturnValueOnce(false);
  await render(<BackLink fallback={ORDERS} label="Zamówienia" />);

  await fireEvent.press(screen.getByRole('link', { name: 'Wróć: Zamówienia' }));

  expect(router.replace).toHaveBeenCalledWith(ORDERS);
});

test('on a phone the app’s own header leads back, so the page has no link', async () => {
  mockWindowWidth = 390;
  await render(<BackLink fallback={ORDERS} label="Zamówienia" />);

  expect(screen.queryByRole('link')).toBeNull();
});
