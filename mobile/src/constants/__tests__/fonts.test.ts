import { FontFiles } from '@/constants/fonts';
import { Fonts } from '@/constants/theme';

test('every font the theme names is loaded at start', () => {
  for (const family of Object.values(Fonts)) expect(Object.keys(FontFiles)).toContain(family);
});

test('only Instrument Sans and Spline Sans Mono', () => {
  for (const family of Object.values(Fonts)) expect(family).toMatch(/^(InstrumentSans|SplineSansMono)_/);
});
