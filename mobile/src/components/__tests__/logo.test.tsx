import { render, screen } from '@testing-library/react-native';

import { Logo } from '@/components/logo';
import { Colors } from '@/constants/theme';

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: () => 'dark' }));

test('inverted logo stays readable on the dark-mode panel', async () => {
  // The panel behind an inverted logo is `primary`, which is light in dark mode.
  await render(<Logo inverted />);

  expect(screen.getByText('Sklepownia')).toHaveStyle({ color: Colors.dark.onPrimary });
});
