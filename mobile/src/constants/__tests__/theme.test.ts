import { SHOP_STATUS_COLORS } from '@/components/status-badge';
import { Colors, type ThemeColor } from '@/constants/theme';
import { ORDER_STATUS_COLORS } from '@/lib/sales';

/** WCAG 2.x contrast ratio of two `#RRGGBB` colors. */
function contrast(first: string, second: string) {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((start) => {
      const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const schemes = ['light', 'dark'] as const;

const textPairs: [ThemeColor, ThemeColor][] = [
  ['text', 'background'],
  ['textSecondary', 'background'],
  ['textSecondary', 'surfaceMuted'],
  ['textSecondary', 'primaryMuted'],
  ['onPrimary', 'primary'],
  ['onAccent', 'accent'],
  ['text', 'accentMuted'],
  ['onDanger', 'danger'],
  ['danger', 'background'],
  ['success', 'background'],
  ['warning', 'background'],
];

test('light and dark define the same tokens', () => {
  expect(Object.keys(Colors.dark).sort()).toEqual(Object.keys(Colors.light).sort());
});

describe.each(schemes)('%s mode', (scheme) => {
  test.each(textPairs)('%s on %s reaches 4.5:1', (text, background) => {
    expect(contrast(Colors[scheme][text], Colors[scheme][background])).toBeGreaterThanOrEqual(4.5);
  });

  test('status labels reach 4.5:1 on their backgrounds', () => {
    const pairs = [...Object.values(SHOP_STATUS_COLORS), ...Object.values(ORDER_STATUS_COLORS)];
    const weak = pairs.filter(([text, background]) => contrast(Colors[scheme][text], Colors[scheme][background]) < 4.5);
    expect(weak).toEqual([]);
  });
});
