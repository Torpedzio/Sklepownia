import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Shop, ShopStatus } from '@/lib/types';

/** Label color and background per shop status. */
export const SHOP_STATUS_COLORS: Record<ShopStatus, readonly [ThemeColor, ThemeColor]> = {
  pending: ['warning', 'warningMuted'],
  provisioning: ['warning', 'warningMuted'],
  active: ['success', 'successMuted'],
  failed: ['danger', 'dangerMuted'],
  suspended: ['textSecondary', 'surfaceMuted'],
  deleted: ['textSecondary', 'surfaceMuted'],
};

export function StatusBadge({ status, label }: { status: ShopStatus; label: string }) {
  const [color, background] = SHOP_STATUS_COLORS[status];
  return <Badge label={label} color={color} background={background} />;
}

type ShopStatusLook = { label: string; color: ThemeColor; background: ThemeColor };

/** How a shop's state reads; a running shop that doesn't answer its customers says so. */
export function shopStatusLook(shop: Pick<Shop, 'status' | 'status_display' | 'down_since'>): ShopStatusLook {
  if (shop.status === 'active' && shop.down_since) {
    return { label: 'Nie odpowiada', color: 'danger', background: 'dangerMuted' };
  }
  const [color, background] = SHOP_STATUS_COLORS[shop.status];
  return { label: shop.status_display, color, background };
}

export function ShopStatusBadge({ shop }: { shop: Pick<Shop, 'status' | 'status_display' | 'down_since'> }) {
  return <Badge {...shopStatusLook(shop)} />;
}

/** The label says the state; the color only backs it up. */
export function Badge({ label, color, background }: { label: string; color: ThemeColor; background: ThemeColor }) {
  const theme = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: theme[background] }]}>
      <View style={[styles.dot, { backgroundColor: theme[color] }]} />
      <ThemedText type="smallBold" themeColor={color}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.two + Spacing.one,
    minHeight: 24,
    paddingVertical: Spacing.half,
    borderRadius: Radius.small,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
