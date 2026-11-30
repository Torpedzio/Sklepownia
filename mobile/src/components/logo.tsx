import { Image, Platform, StyleSheet, useColorScheme, View, type ViewProps } from 'react-native';

import { Brand } from '@/constants/brand';

type Scheme = 'light' | 'dark';

/** Cut from the brand logo without "powered by"; light-mode artwork in navy, dark-mode in white. */
const ART = {
  light: { logo: require('@/assets/images/logo/logo.png'), mark: require('@/assets/images/logo/mark.png') },
  dark: { logo: require('@/assets/images/logo/logo-dark.png'), mark: require('@/assets/images/logo/mark-dark.png') },
};
/** The files are 120 px high, almost four times the height on screen. */
const HEIGHT = 32;
const WIDTH = { logo: (HEIGHT * 628) / 120, mark: (HEIGHT * 149) / 120 };

/** Marks a view for `schemeArtCss`, which hides it in the other mode (web only). */
const forScheme = (scheme: Scheme) => ({ dataSet: { scheme } }) as ViewProps;

/**
 * The ShopBuilder logo. `inverted` stands on a `primary` panel, which is as light as the other mode's page,
 * so it takes that mode's artwork. `compact` shows only the cart where space is tight.
 */
export function Logo({ inverted = false, compact = false }: { inverted?: boolean; compact?: boolean }) {
  const scheme: Scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const part = compact ? 'mark' : 'logo';
  const art = (mode: Scheme) => (
    <Image
      testID="logo-art"
      source={ART[inverted ? (mode === 'dark' ? 'light' : 'dark') : mode][part]}
      resizeMode="contain"
      style={{ width: WIDTH[part], height: HEIGHT }}
    />
  );

  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel={Brand.name}>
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
