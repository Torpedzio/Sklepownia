import { Link, usePathname, type Href } from 'expo-router';
import { useState, type PropsWithChildren, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { Logo } from '@/components/logo';
import { ShopSwitcher } from '@/components/shop-switcher';
import { ThemedText } from '@/components/themed-text';
import { sectionHref, sectionOf, shopSections } from '@/constants/shop-sections';
import { Radius, Spacing, SidebarWidth } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { panelTitle } from '@/lib/format';
import { plural } from '@/lib/plural';
import type { ShopDetail, ShopSales } from '@/lib/types';

/** How many new orders wait, for the menu; nothing until the shop runs and its sales are known. */
export function useNewOrders(shop: ShopDetail | undefined) {
  const { data: sales } = useApiQuery<ShopSales>(`/shops/${shop?.id}/sales/`, { enabled: shop?.status === 'active' });
  return sales?.available ? sales.to_handle.new : 0;
}

export const newOrdersLabel = (count: number) => `${count} ${plural(count, ['nowe', 'nowe', 'nowych'])}`;

/** The shop's menu beside its screens on a wide window: the shop, its sections, help, the panel and the account. */
export function ShopSidebar({ shopId }: { shopId: string }) {
  const theme = useTheme();
  const pathname = usePathname();
  const { user } = useAuth();
  const { data: shop } = useApiQuery<ShopDetail>(`/shops/${shopId}/`);
  const newOrders = useNewOrders(shop);
  const current = sectionOf(pathname);
  const owner = shop?.role === 'owner';
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.email || '';

  return (
    <ScrollView
      style={[styles.side, { backgroundColor: theme.surfaceMuted, borderRightColor: theme.border }]}
      contentContainerStyle={styles.content}>
      <Link href="/" asChild>
        <Pressable accessibilityRole="link" accessibilityLabel="Strona główna" style={styles.logo}>
          <Logo />
        </Pressable>
      </Link>
      <Link href="/shops" asChild>
        <Pressable accessibilityRole="link" accessibilityLabel="Moje sklepy" style={styles.crumb}>
          <ThemedText type="small" themeColor="textSecondary">
            Moje sklepy /
          </ThemedText>
        </Pressable>
      </Link>
      <ShopSwitcher shop={shop} />
      {shop ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Otwórz sklep ${shop.url}`}
          onPress={() => Linking.openURL(shop.url)}
          style={({ hovered }) => [styles.url, hovered && styles.hovered]}>
          <ThemedText type="mono" themeColor="textSecondary" numberOfLines={1} style={styles.urlText}>
            {shop.url.replace(/^https?:\/\//, '')}
          </ThemedText>
          <Icon name="external" size={14} color="textSecondary" />
        </Pressable>
      ) : null}

      <View style={styles.nav}>
        {shopSections(shop).map((section) => (
          <MenuItem
            key={section.key}
            href={sectionHref(shopId, section.key)}
            icon={section.icon}
            title={section.title}
            selected={current === section.key}
            count={section.key === 'orders' ? newOrders : 0}
          />
        ))}
      </View>

      <View style={styles.foot}>
        <MenuItem href="/help" icon="help" title="Pomoc" />
        {owner && shop.status === 'active' ? (
          <MenuItem
            href={{ pathname: '/shops/[id]/panel', params: { id: shopId } }}
            icon="external"
            title={panelTitle(shop.panel_name)}
            selected={current === 'panel'}
            quiet
          />
        ) : null}
        <LinkRow href="/account" label={`Konto: ${name}`} style={[styles.account, { borderTopColor: theme.border }]}>
          <View style={[styles.initial, { backgroundColor: theme.primary }]}>
            <ThemedText type="smallBold" themeColor="onPrimary">
              {name.charAt(0).toUpperCase()}
            </ThemedText>
          </View>
          <View style={styles.accountText}>
            <ThemedText type="smallBold" numberOfLines={1}>
              {name}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {user?.plan ? `Plan ${user.plan}` : 'Bez planu'}
            </ThemedText>
          </View>
        </LinkRow>
      </View>
    </ScrollView>
  );
}

type MenuItemProps = {
  href: Href;
  icon: IconName;
  title: string;
  selected?: boolean;
  /** New things waiting there (new orders). */
  count?: number;
  /** For what's needed rarely (the shop's panel). */
  quiet?: boolean;
};

function MenuItem({ href, icon, title, selected = false, count = 0, quiet = false }: MenuItemProps) {
  const theme = useTheme();
  let badge: ReactNode = null;
  if (count > 0) {
    badge = (
      <View style={[styles.badge, { backgroundColor: theme.accent }]}>
        <ThemedText type="smallBold" themeColor="onAccent" style={styles.badgeText}>
          {String(count)}
        </ThemedText>
      </View>
    );
  }

  return (
    <LinkRow
      href={href}
      label={count > 0 ? `${title}, ${newOrdersLabel(count)}` : title}
      selected={selected}
      style={[styles.item, selected && { backgroundColor: theme.primaryMuted }]}>
      <Icon name={icon} size={quiet ? 16 : 20} color={selected ? 'text' : 'textSecondary'} />
      <ThemedText
        type={quiet ? 'small' : 'default'}
        themeColor={selected ? 'text' : 'textSecondary'}
        style={[styles.itemTitle, selected && styles.selectedTitle]}
        numberOfLines={1}>
        {title}
      </ThemedText>
      {badge}
    </LinkRow>
  );
}

type LinkRowProps = PropsWithChildren<{ href: Href; label: string; selected?: boolean; style: StyleProp<ViewStyle> }>;

/** A link drawn as a row; `Link` takes only a plain style from its child, so hovering is kept in state. */
function LinkRow({ href, label, selected, style, children }: LinkRowProps) {
  const [hovered, setHovered] = useState(false);
  return (
    <Link href={href} asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={label}
        accessibilityState={selected === undefined ? undefined : { selected }}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={StyleSheet.flatten([style, hovered && !selected && styles.hovered])}>
        {children}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  side: {
    width: SidebarWidth,
    flexGrow: 0,
    borderRightWidth: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.three - Spacing.one,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.three - Spacing.one,
  },
  logo: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.two,
  },
  crumb: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.two,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.two,
  },
  url: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
  },
  urlText: {
    flexShrink: 1,
    fontSize: 12,
  },
  nav: {
    gap: Spacing.half,
    paddingTop: Spacing.two,
  },
  foot: {
    marginTop: 'auto',
    paddingTop: Spacing.four,
    gap: Spacing.half,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + Spacing.one,
    minHeight: 44,
    paddingHorizontal: Spacing.two + Spacing.half,
    borderRadius: Radius.medium,
  },
  itemTitle: {
    flex: 1,
  },
  selectedTitle: {
    fontWeight: '600',
  },
  hovered: {
    opacity: 0.88,
  },
  badge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: Spacing.one + Spacing.half,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontVariant: ['tabular-nums'],
  },
  account: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + Spacing.half,
    marginTop: Spacing.two,
    paddingTop: Spacing.three - Spacing.one,
    paddingHorizontal: Spacing.two,
    borderTopWidth: 1,
  },
  initial: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountText: {
    flex: 1,
    minWidth: 0,
  },
});
