import { render, screen } from '@testing-library/react-native';

import { SalesChart } from '@/components/sales-chart';
import { Colors } from '@/constants/theme';
import type { SalesDay } from '@/lib/types';

test('today’s bar stands out in the accent colour', async () => {
  const days: SalesDay[] = [
    { date: '2026-11-28', orders: 1, revenue: '50.00' },
    { date: '2026-11-29', orders: 2, revenue: '80.00' },
    { date: '2026-11-30', orders: 1, revenue: '40.00' },
  ];
  await render(<SalesChart days={days} currency="PLN" />);

  expect(screen.getByTestId('bar-2026-11-30')).toHaveStyle({ backgroundColor: Colors.light.accent });
  expect(screen.getByTestId('bar-2026-11-29')).toHaveStyle({ backgroundColor: Colors.light.chart });
});
