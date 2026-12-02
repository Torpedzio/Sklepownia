import { Link, router } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';

import { StaffBadge, TestBadge } from '@/components/shop-sign';
import { ShopStatusBadge } from '@/components/status-badge';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { sectionHref } from '@/constants/shop-sections';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { greeting, waitingSentence } from '@/lib/dashboard';
import { formatToday } from '@/lib/format';
import type { ShopDetail, ShopSales } from '@/lib/types';

/** The top of a running shop's dashboard: who, which day, what waits, and the two most common moves. */
export function Greeting({ shop }: { shop: ShopDetail }) {
  const theme = useTheme();
  const { user } = useAuth();
  // The sales strip polls this while the orders are read; here it is only read.
  const { data: sales } = useApiQuery<ShopSales>(`/shops/${shop.id}/sales/`);
  const id = String(shop.id);

  let waiting = null;
  if (sales?.available) {
    if (sales.synced_at === null) {
      waiting = sales.refreshing ? 'Odczytujemy zamówienia ze sklepu…' : null;
    } else {
      const sentence = waitingSentence(sales.to_handle);
      waiting =
        sales.to_handle.new + sales.to_handle.processing ? (
          <Link href={sectionHref(shop.id, 'orders')} style={[styles.link, { color: theme.text }]}>
            {sentence}
          </Link>
        ) : (
          sentence
        );
    }
  }

  return (
    <View style={styles.head}>
      <View style={styles.text}>
        <ThemedText type="title">{greeting(user?.first_name ?? '')}</ThemedText>
        <ThemedText themeColor="textSecondary">
          {formatToday()}.{waiting ? ' ' : null}
          {waiting}
        </ThemedText>
        {shop.down_since || shop.is_test || shop.role !== 'owner' ? (
          <View style={styles.badges}>
            {shop.down_since ? <ShopStatusBadge shop={shop} /> : null}
            {shop.is_test ? <TestBadge /> : null}
            {shop.role !== 'owner' ? <StaffBadge /> : null}
          </View>
        ) : null}
      </View>
      <View style={styles.actions}>
        <Button title="Otwórz sklep" icon="external" variant="secondary" onPress={() => Linking.openURL(shop.url)} />
        <Button
          title="Dodaj produkt"
          icon="plus"
          onPress={() => router.push({ pathname: '/shops/[id]/products/new', params: { id } })}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  text: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 320,
    gap: Spacing.one,
  },
  link: {
    textDecorationLine: 'underline',
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    // Without it the row is as wide as both buttons and runs off a narrow phone instead of wrapping.
    maxWidth: '100%',
  },
});
