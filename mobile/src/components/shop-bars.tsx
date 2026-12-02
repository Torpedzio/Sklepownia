import { router, usePathname } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { newOrdersLabel, useNewOrders } from '@/components/shop-sidebar';
import { ShopSwitcher } from '@/components/shop-switcher';
import { ThemedText } from '@/components/themed-text';
import {
  isSectionPath,
  sectionHref,
  sectionOf,
  shopSections,
  tabSections,
  type TabKey,
} from '@/constants/shop-sections';
import { Radius, Spacing } from '@/constants/theme';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import type { ShopDetail } from '@/lib/types';

const TABS: Record<TabKey, { title: string; icon: IconName }> = {
  index: { title: 'Pulpit', icon: 'dashboard' },
  orders: { title: 'Zamówienia', icon: 'orders' },
  products: { title: 'Produkty', icon: 'products' },
  more: { title: 'Więcej', icon: 'more' },
};

/** Over the shop's screens on a narrow window: which shop it is, and the switch to another. */
export function ShopTopBar({ shopId }: { shopId: string }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { data: shop } = useApiQuery<ShopDetail>(`/shops/${shopId}/`);

  return (
    <View
      style={[
        styles.top,
        { paddingTop: insets.top + Spacing.one, backgroundColor: theme.background, borderBottomColor: theme.border },
      ]}>
      <ShopSwitcher shop={shop} bare />
    </View>
  );
}

/**
 * Under the shop's sections on a narrow window. A tab over the dashboard opens on top of it; between sections one
 * takes the other's place (or the one below is returned to), so going back always ends on the dashboard. Details
 * and forms have no bar: it would ride above the keyboard, and their own link or arrow leads back.
 */
export function ShopTabBar({ shopId }: { shopId: string }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { data: shop } = useApiQuery<ShopDetail>(`/shops/${shopId}/`);
  const newOrders = useNewOrders(shop);
  if (!isSectionPath(pathname)) return null;

  const keys = tabSections(shopSections(shop));
  const section = sectionOf(pathname);
  const current: TabKey = keys.includes(section as TabKey) ? (section as TabKey) : 'more';

  function open(key: TabKey) {
    if (key === section) return;
    const href = sectionHref(shopId, key);
    if (key !== 'index' && section === 'index') router.push(href);
    else router.dismissTo(href);
  }

  return (
    <View
      testID="shop-tab-bar"
      accessibilityRole="tablist"
      style={[
        styles.tabs,
        { paddingBottom: insets.bottom + Spacing.one, backgroundColor: theme.background, borderTopColor: theme.border },
      ]}>
      {keys.map((key) => {
        const { title, icon } = TABS[key];
        const selected = key === current;
        const count = key === 'orders' ? newOrders : 0;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={count > 0 ? `${title}, ${newOrdersLabel(count)}` : title}
            accessibilityState={{ selected }}
            onPress={() => open(key)}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
            <View>
              <Icon name={icon} size={22} color={selected ? 'text' : 'textSecondary'} />
              {count > 0 ? (
                <View style={[styles.badge, { backgroundColor: theme.accent }]}>
                  <ThemedText type="smallBold" themeColor="onAccent" style={styles.badgeText}>
                    {String(count)}
                  </ThemedText>
                </View>
              ) : null}
            </View>
            <ThemedText
              type="small"
              themeColor={selected ? 'text' : 'textSecondary'}
              style={[styles.tabTitle, selected && styles.selectedTitle]}
              numberOfLines={1}>
              {title}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.one,
    borderBottomWidth: 1,
  },
  tabs: {
    flexDirection: 'row',
    paddingTop: Spacing.one,
    paddingHorizontal: Spacing.one,
    borderTopWidth: 1,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.half,
    borderRadius: Radius.medium,
  },
  pressed: {
    opacity: 0.8,
  },
  tabTitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  selectedTitle: {
    fontWeight: '600',
  },
  badge: {
    position: 'absolute',
    top: -4,
    left: 14,
    minWidth: 18,
    height: 18,
    paddingHorizontal: Spacing.one,
    borderRadius: Radius.small - 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 11,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
});
