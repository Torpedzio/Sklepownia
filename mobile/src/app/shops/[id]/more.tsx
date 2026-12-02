import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { Page } from '@/components/page';
import { ThemedText } from '@/components/themed-text';
import { sectionHref, shopSections, tabSections } from '@/constants/shop-sections';
import { ReadableWidth, Spacing } from '@/constants/theme';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { panelTitle } from '@/lib/format';
import type { ShopDetail } from '@/lib/types';

type Row = { title: string; icon: IconName; go: () => void };

/** On a phone, what the shop's bottom bar has no room for: the other sections, the panel, help and the account. */
export default function ShopMoreScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: shop } = useApiQuery<ShopDetail>(`/shops/${id}/`);
  const sections = shopSections(shop);
  const inBar = tabSections(sections);
  const push = (href: Href) => () => router.push(href);

  const shopRows: Row[] = sections
    .filter((section) => !(inBar as string[]).includes(section.key))
    .map(({ key, title, icon }) => ({ title, icon, go: push(sectionHref(id, key)) }));
  if (shop?.role === 'owner' && shop.status === 'active') {
    shopRows.push({ title: panelTitle(shop.panel_name), icon: 'external', go: push(sectionHref(id, 'panel')) });
  }
  const otherRows: Row[] = [
    { title: 'Pomoc', icon: 'help', go: push('/help') },
    { title: 'Konto', icon: 'person', go: push('/account') },
    { title: 'Wszystkie sklepy', icon: 'store', go: () => router.replace('/shops') },
  ];

  return (
    <Page maxWidth={ReadableWidth}>
      <Stack.Screen options={{ title: 'Więcej' }} />
      <ThemedText type="title">Więcej</ThemedText>
      {shopRows.length ? <Rows rows={shopRows} /> : null}
      <Rows rows={otherRows} />
    </Page>
  );
}

function Rows({ rows }: { rows: Row[] }) {
  const theme = useTheme();
  return (
    <View style={[styles.group, { borderColor: theme.border }]}>
      {rows.map((row, index) => (
        <Pressable
          key={row.title}
          accessibilityRole="link"
          accessibilityLabel={row.title}
          onPress={row.go}
          style={({ pressed, hovered }) => [
            styles.row,
            index > 0 && { borderTopColor: theme.border, borderTopWidth: 1 },
            (pressed || hovered) && styles.pressed,
          ]}>
          <Icon name={row.icon} size={20} color="textSecondary" />
          <ThemedText style={styles.title}>{row.title}</ThemedText>
          <Icon name="chevron" size={18} color="textSecondary" />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three - Spacing.one,
    minHeight: 52,
    paddingVertical: Spacing.two,
  },
  pressed: {
    opacity: 0.8,
  },
  title: {
    flex: 1,
  },
});
