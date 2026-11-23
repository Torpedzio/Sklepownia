import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { backArrowOptions } from '@/components/back-link';
import { Icon } from '@/components/icon';
import { Page } from '@/components/page';
import { Badge } from '@/components/status-badge';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Radius, Spacing } from '@/constants/theme';
import { useNotify } from '@/context/notifications';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { DISCOUNT_STATES, discountDates, discountOffer, discountUses } from '@/lib/discounts';
import { queryString } from '@/lib/format';
import type { Discount, ShopDetail, ShopDiscounts } from '@/lib/types';

const SEARCH_DELAY_MS = 400;

/** The shop's discount codes, read from the shop, with whether each works now. */
export default function ShopDiscountsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const notify = useNotify();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const filters: [string, string][] = query ? [['q', query]] : [];
  const path = `/shops/${id}/discounts/${queryString(filters)}`;

  const { data: shop } = useApiQuery<ShopDetail>(`/shops/${id}/`);
  const { data: first, error, isRefreshing, refresh } = useApiQuery<ShopDiscounts>(path);
  // Pages loaded with "Pokaż więcej", for the search they were loaded with.
  const [more, setMore] = useState<{ path: string; pages: ShopDiscounts[] }>({ path, pages: [] });
  const [loadingMore, setLoadingMore] = useState(false);
  const morePages = more.path === path ? more.pages : [];

  const open = (discountId: string) =>
    router.push({ pathname: '/shops/[id]/discounts/[discountId]', params: { id, discountId } });
  const pages = first ? [first, ...morePages] : [];
  const discounts = pages.flatMap((page) => page.discounts);
  const none = first && !discounts.length && !query;

  const header = (
    <>
      <Stack.Screen
        options={{
          title: 'Kody rabatowe',
          ...backArrowOptions({ pathname: '/shops/[id]', params: { id } }, 'Wróć do sklepu'),
        }}
      />
      <View style={styles.header}>
        <View style={styles.headerText}>
          <ThemedText type="title">Kody rabatowe</ThemedText>
          {shop ? <ThemedText themeColor="textSecondary">{shop.name}</ThemedText> : null}
        </View>
        {first ? <Button title="Dodaj kod" icon="plus" onPress={() => open('new')} /> : null}
      </View>
      {none ? null : (
        <TextField
          label="Szukaj"
          placeholder="Fragment kodu"
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={() => setQuery(search.trim())}
        />
      )}
    </>
  );
  const card = [styles.card, { backgroundColor: theme.surface, borderColor: theme.border }];

  if (!first) {
    return (
      <Page>
        {header}
        {error ? (
          <View style={card}>
            <ThemedText themeColor="danger">{error.message}</ThemedText>
            <Button title="Spróbuj ponownie" variant="secondary" icon="refresh" onPress={refresh} style={styles.start} />
          </View>
        ) : (
          <ActivityIndicator style={styles.loader} />
        )}
      </Page>
    );
  }

  async function reload() {
    setMore({ path, pages: [] });
    await refresh();
  }

  async function loadMore() {
    setLoadingMore(true);
    try {
      const page = await api<ShopDiscounts>(
        `/shops/${id}/discounts/${queryString([...filters, ['page', String(pages.length + 1)]])}`,
      );
      setMore({ path, pages: [...morePages, page] });
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <Page refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={reload} />}>
      {header}

      {discounts.length ? (
        <View style={[styles.list, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {discounts.map((discount, index) => (
            <DiscountRow
              key={discount.external_id}
              discount={discount}
              first={index === 0}
              onPress={() => open(discount.external_id)}
            />
          ))}
        </View>
      ) : (
        <View style={card}>
          <ThemedText type="heading">{query ? 'Nic nie znaleźliśmy' : 'Sklep nie ma jeszcze kodów'}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {query
              ? `Żaden kod nie pasuje do „${query}”.`
              : 'Kod to zniżka dla tych, którym go dasz: w newsletterze, na ulotce albo w mediach społecznościowych. Klient wpisuje go w koszyku.'}
          </ThemedText>
          {query ? (
            <Button
              title="Wyczyść wyszukiwanie"
              variant="secondary"
              style={styles.start}
              onPress={() => {
                setSearch('');
                setQuery('');
              }}
            />
          ) : null}
        </View>
      )}

      {pages[pages.length - 1].has_more ? (
        <Button
          title="Pokaż więcej"
          variant="secondary"
          onPress={loadMore}
          loading={loadingMore}
          style={styles.start}
        />
      ) : null}

      <ThemedText type="small" themeColor="textSecondary">
        W jednym koszyku działa jeden kod dodany w aplikacji. Złożone zamówienia zachowują swoją zniżkę.
      </ThemedText>
    </Page>
  );
}

function DiscountRow({ discount, first, onPress }: { discount: Discount; first: boolean; onPress: () => void }) {
  const theme = useTheme();
  const state = DISCOUNT_STATES[discount.state];
  const offer = discountOffer(discount);
  const details = [discountUses(discount), discountDates(discount)].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[discount.code, state.label, offer, details].join(', ')}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !first && { borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth },
        pressed && styles.pressed,
      ]}>
      <View style={styles.flex}>
        <View style={styles.code}>
          <ThemedText type="smallBold" numberOfLines={1} style={styles.shrink}>
            {discount.code}
          </ThemedText>
          <Badge {...state} />
        </View>
        <ThemedText type="small">{offer}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {details}
        </ThemedText>
      </View>
      <Icon name="chevron" size={16} color="textSecondary" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  loader: {
    marginVertical: Spacing.six,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  headerText: {
    gap: Spacing.one,
    flexShrink: 1,
  },
  card: {
    gap: Spacing.two,
    padding: Spacing.four,
    borderRadius: Radius.large,
    borderWidth: 1,
  },
  list: {
    borderRadius: Radius.large,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
  },
  code: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: Spacing.two,
    rowGap: Spacing.half,
  },
  pressed: {
    opacity: 0.7,
  },
  flex: {
    flex: 1,
    gap: Spacing.half,
  },
  shrink: {
    flexShrink: 1,
  },
  start: {
    alignSelf: 'flex-start',
  },
});
