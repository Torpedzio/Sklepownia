import { router, type Href } from 'expo-router';
import { Platform, Pressable, StyleSheet } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { ShellBreakpoint, Spacing } from '@/constants/theme';
import { useWindowDimensions } from '@/hooks/use-window-dimensions';

/** Web only: a back arrow by the title, as the navigator draws one only with history (not after a reload). */
export function backArrowOptions(fallback: Href, label: string) {
  if (Platform.OS !== 'web') return {};
  const goBack = () => (router.canGoBack() ? router.back() : router.replace(fallback));
  return { headerLeft: () => <HeaderArrow label={label} onPress={goBack} /> };
}

/** For screens that mustn't lead back (e.g. payment result after the gateway): the arrow always goes to `target`. */
export function exitArrowOptions(target: Href, label: string) {
  return {
    headerBackVisible: false,
    gestureEnabled: false,
    headerLeft: () => <HeaderArrow label={label} onPress={() => router.dismissTo(target)} />,
  };
}

/**
 * Above the title of a shop's detail screen, where its stack draws no header: in the browser and beside the shop's
 * menu (see `shopHeaderShown`). In the app on a phone the header's own arrow leads back, so this draws nothing.
 */
export function BackLink({ fallback, label }: { fallback: Href; label: string }) {
  const { width } = useWindowDimensions();
  if (Platform.OS !== 'web' && width < ShellBreakpoint) return null;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace(fallback));
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Wróć: ${label}`}
      onPress={goBack}
      style={({ hovered }) => [styles.back, hovered && styles.hovered]}>
      <Icon name="chevronLeft" size={18} color="textSecondary" />
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </Pressable>
  );
}

function HeaderArrow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={Spacing.two}
      style={({ hovered }) => [styles.arrow, hovered && styles.hovered]}>
      <Icon name="chevronLeft" size={24} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  arrow: {
    marginLeft: Spacing.three,
    marginRight: Spacing.one,
    padding: Spacing.one,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.one,
    minHeight: 44,
    marginBottom: -Spacing.two,
    paddingRight: Spacing.two,
  },
  hovered: {
    opacity: 0.6,
  },
});
