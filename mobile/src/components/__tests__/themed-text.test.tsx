import { render, screen } from '@testing-library/react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';

test('links are underlined in the text color', async () => {
  await render(<ThemedText type="link">Cennik</ThemedText>);

  expect(screen.getByText('Cennik')).toHaveStyle({ textDecorationLine: 'underline', color: Colors.light.text });
});
