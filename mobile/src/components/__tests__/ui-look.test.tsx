import { fireEvent, render, screen } from '@testing-library/react-native';

import { CtaBand } from '@/components/cta-band';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Colors } from '@/constants/theme';

const theme = Colors.light;

test('a field has a visible border at rest, the ink border in focus and red on error', async () => {
  await render(<TextField label="Nazwa sklepu" />);
  const field = screen.getByLabelText('Nazwa sklepu');

  expect(field).toHaveStyle({ borderColor: theme.borderStrong });
  await fireEvent(field, 'focus');
  expect(field).toHaveStyle({ borderColor: theme.primary });

  await render(<TextField label="E-mail" error="Podaj e-mail" />);
  expect(screen.getByLabelText('E-mail')).toHaveStyle({ borderColor: theme.danger });
});

test('a secondary button is outlined with the strong border on the surface', async () => {
  await render(<Button title="Anuluj" variant="secondary" />);

  expect(screen.getByRole('button', { name: 'Anuluj' })).toHaveStyle({
    backgroundColor: theme.surface,
    borderColor: theme.borderStrong,
  });
});

test('the closing band sits on the page with a line above, so graphite buttons show on it', async () => {
  await render(
    <CtaBand title="Zacznij od nazwy sklepu.">
      <Button title="Załóż konto" />
    </CtaBand>,
  );

  expect(screen.getByTestId('cta-band')).toHaveStyle({
    backgroundColor: theme.background,
    borderTopColor: theme.border,
  });
  expect(screen.getByText('Zacznij od nazwy sklepu.')).toHaveStyle({ color: theme.text });
});
