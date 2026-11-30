import { render, screen } from '@testing-library/react-native';

import { Logo } from '@/components/logo';
import { Brand } from '@/constants/brand';

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: () => 'dark' }));

const art = {
  logo: require('@/assets/images/logo/logo.png'),
  logoDark: require('@/assets/images/logo/logo-dark.png'),
  markDark: require('@/assets/images/logo/mark-dark.png'),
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
