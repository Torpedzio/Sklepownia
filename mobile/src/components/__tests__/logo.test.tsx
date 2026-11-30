import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Logo } from '@/components/logo';
import { Brand } from '@/constants/brand';
import { Spacing } from '@/constants/theme';

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: () => 'dark' }));
let mockWindowWidth = 1024;
jest.mock('@/hooks/use-window-dimensions', () => ({
  useWindowDimensions: () => ({ width: mockWindowWidth, height: 800, scale: 1, fontScale: 1 }),
}));

afterEach(() => {
  mockWindowWidth = 1024;
});

const art = {
  logo: require('@/assets/images/logo/logo.png'),
  logoDark: require('@/assets/images/logo/logo-dark.png'),
  markDark: require('@/assets/images/logo/mark-dark.png'),
  full: require('@/assets/images/logo/logo-full.png'),
  fullDark: require('@/assets/images/logo/logo-full-dark.png'),
};

test('the logo is the ShopBuilder artwork drawn for dark mode', async () => {
  await render(<Logo />);

  expect(screen.getByLabelText(Brand.name)).toBeOnTheScreen();
  expect(screen.getByTestId('logo-art').props.source).toBe(art.logoDark);
});

test('inverted logo on the light dark-mode panel uses the light-mode artwork', async () => {
  // The panel behind an inverted logo is `primary`, which is light in dark mode.
  await render(<Logo inverted />);

  expect(screen.getByTestId('logo-art').props.source).toBe(art.logo);
});

test('compact logo shows only the cart and keeps the brand name for screen readers', async () => {
  await render(<Logo compact />);

  expect(screen.getByLabelText(Brand.name)).toBeOnTheScreen();
  expect(screen.getByTestId('logo-art').props.source).toBe(art.markDark);
});

test('the full logo keeps "powered by DCODE.expert", also for screen readers', async () => {
  await render(<Logo full />);

  expect(screen.getByLabelText(`${Brand.name} powered by DCODE.expert`)).toBeOnTheScreen();
  expect(screen.getByTestId('logo-art').props.source).toBe(art.fullDark);
});

test('inverted full logo on the light dark-mode panel uses the light-mode artwork', async () => {
  await render(<Logo inverted full />);

  expect(screen.getByTestId('logo-art').props.source).toBe(art.full);
});

test('the full logo shrinks on a narrow phone to stay within the page margins', async () => {
  mockWindowWidth = 320;
  await render(<Logo full />);

  const { width } = StyleSheet.flatten(screen.getByTestId('logo-art').props.style);
  expect(width).toBeLessThanOrEqual(320 - 2 * Spacing.four);
});
