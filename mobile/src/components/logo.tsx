import { Image, Platform, StyleSheet, useColorScheme, View, type ViewProps } from 'react-native';

import { Brand } from '@/constants/brand';
import { Spacing } from '@/constants/theme';
import { useWindowDimensions } from '@/hooks/use-window-dimensions';

type Scheme = 'light' | 'dark';
type Part = 'logo' | 'mark' | 'full';
type Art = { source: number; width: number; height: number };

/**
 * Cut from the owner's logo files, sizes in their pixels. `logo` and `mark` leave out "powered by" (light-mode
 * artwork in navy, dark-mode in white); `full` keeps it, each mode in its own file's proportions.
 */
const ART: Record<Scheme, Record<Part, Art>> = {
  light: {
    logo: { source: require('@/assets/images/logo/logo.png'), width: 628, height: 120 },
    mark: { source: require('@/assets/images/logo/mark.png'), width: 149, height: 120 },
    full: { source: require('@/assets/images/logo/logo-full.png'), width: 996, height: 192 },
  },
  dark: {
    logo: { source: require('@/assets/images/logo/logo-dark.png'), width: 628, height: 120 },
    mark: { source: require('@/assets/images/logo/mark-dark.png'), width: 149, height: 120 },
    full: { source: require('@/assets/images/logo/logo-full-dark.png'), width: 1056, height: 192 },
  },
};
/** Height on screen; the full logo is twice as high, so "powered by" stays readable. */
const HEIGHT: Record<Part, number> = { logo: 32, mark: 32, full: 64 };
/** Width per pixel of height of the wider full logo (the dark one). */
const FULL_RATIO = Math.max(...Object.values(ART).map(({ full }) => full.width / full.height));

/** Marks a view for `schemeArtCss`, which hides it in the other mode (web only). */
const forScheme = (scheme: Scheme) => ({ dataSet: { scheme } }) as ViewProps;

type LogoProps = { inverted?: boolean; compact?: boolean; full?: boolean };

/**
 * The ShopBuilder logo. `inverted` stands on a `primary` panel, which is as light as the other mode's page,
 * so it takes that mode's artwork. `compact` shows only the cart where space is tight; `full` adds
 * "powered by DCODE.expert" where there's room for it (footer, sign-in panel).
 */
export function Logo({ inverted = false, compact = false, full = false }: LogoProps) {
  const scheme: Scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const part: Part = full ? 'full' : compact ? 'mark' : 'logo';
  const { width: windowWidth } = useWindowDimensions();
  // On a narrow phone the full logo shrinks to stay within the page margins.
  const shown = full
    ? Math.min(HEIGHT.full, Math.floor((windowWidth - 2 * Spacing.four) / FULL_RATIO))
    : HEIGHT[part];
  const art = (mode: Scheme) => {
    const { source, width, height } = ART[inverted ? (mode === 'dark' ? 'light' : 'dark') : mode][part];
    return (
      <Image
        testID="logo-art"
        source={source}
        resizeMode="contain"
        style={{ width: (shown * width) / height, height: shown }}
      />
    );
  };

  return (
    <View
      style={styles.row}
      accessibilityRole="header"
      accessibilityLabel={full ? `${Brand.name} ${Brand.poweredBy}` : Brand.name}>
      {Platform.OS === 'web'
        ? // The server doesn't know the mode, so the page carries both and CSS shows one.
          (['light', 'dark'] as const).map((mode) => (
            <View key={mode} {...forScheme(mode)}>
              {art(mode)}
            </View>
          ))
        : art(scheme)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
