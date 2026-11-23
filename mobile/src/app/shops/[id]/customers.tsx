import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { backArrowOptions } from '@/components/back-link';
import { Icon } from '@/components/icon';
import { Page } from '@/components/page';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Radius, Spacing } from '@/constants/theme';
import { useNotify } from '@/context/notifications';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { formatDate, queryString } from '@/lib/format';
import type { Customer, ShopCustomers, ShopDetail } from '@/lib/types';

const SEARCH_DELAY_MS = 400;

/** The shop's customer accounts, read from the shop; a whole e-mail address also finds who bought without one. */
export default function ShopCustomersScreen() {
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
  const path = `/shops/${id}/customers/${queryString(filters)}`;

  const { data: shop } = useApiQuery<ShopDetail>(`/shops/${id}/`);
  const { data: first, error, isRefreshing, refresh } = useApiQuery<ShopCustomers>(path);
  // Pages loaded with "Pokaż więcej", for the search they were loaded with.
  const [more, setMore] = useState<{ path: string; pages: ShopCustomers[] }>({ path, pages: [] });
  const [loadingMore, setLoadingMore] = useState(false);
  const morePages = more.path === path ? more.pages : [];

  const header = (
    <>
      <Stack.Screen
        options={{
          title: 'Klienci',
          ...backArrowOptions({ pathname: '/shops/[id]', params: { id } }, 'Wróć do sklepu'),
        }}
      />
      <View style={styles.header}>
        <ThemedText type="title">Klienci</ThemedText>
        {shop ? <ThemedText themeColor="textSecondary">{shop.name}</ThemedText> : null}
      </View>
      <TextField
        label="Szukaj"
        placeholder="Imię, nazwisko albo e-mail"
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={() => setQuery(search.trim())}
      />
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

  const pages = [first, ...morePages];
  const customers = pages.flatMap((page) => page.customers);

  async function reload() {
    setMore({ path, pages: [] });
    await refresh();
  }

  async function loadMore() {
    setLoadingMore(true);
    try {
      const page = await api<ShopCustomers>(
        `/shops/${id}/customers/${queryString([...filters, ['page', String(pages.length + 1)]])}`,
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

      {customers.length ? (
        <View style={[styles.list, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {customers.map((customer, index) => (
            <CustomerRow key={customer.external_id} shopId={id} customer={customer} first={index === 0} />
          ))}
        </View>
      ) : (
        <View style={card}>
          <ThemedText type="heading">{query ? 'Nic nie znaleźliśmy' : 'Nikt nie ma jeszcze konta'}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {query
              ? `Żadne konto nie pasuje do „${query}”. Osobę, która kupiła bez konta, znajdziesz po całym adresie e-mail.`
              : 'Tu pojawią się osoby, które założą konto w sklepie. Kto kupuje bez konta, tego znajdziesz po całym adresie e-mail.'}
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
        Lista obejmuje konta w sklepie, od najnowszego. Czytamy ją ze sklepu przy każdym otwarciu i nigdzie nie
        zapisujemy.
      </ThemedText>
    </Page>
  );
}

function CustomerRow({ shopId, customer, first }: { shopId: string; customer: Customer; first: boolean }) {
  const theme = useTheme();
  const since = customer.registered_at ? `Konto od ${formatDate(customer.registered_at)}` : 'Kupuje bez konta';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[customer.name, customer.email, since].filter(Boolean).join(', ')}
      onPress={() =>
        router.push({
          pathname: '/shops/[id]/customers/[customerId]',
          params: { id: shopId, customerId: customer.external_id },
        })
      }
      style={({ pressed }) => [
        styles.row,
        !first && { borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth },
        pressed && styles.pressed,
      ]}>
      <View style={styles.flex}>
        <ThemedText type="smallBold" numberOfLines={1}>
          {customer.name || customer.email}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {customer.name ? customer.email : 'Bez imienia i nazwiska'}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {since}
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
    gap: Spacing.one,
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
  pressed: {
    opacity: 0.7,
  },
  flex: {
    flex: 1,
  },
  start: {
    alignSelf: 'flex-start',
  },
});
