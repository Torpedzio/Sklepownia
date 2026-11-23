import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, RefreshControl, StyleSheet, View } from 'react-native';

import { AddressLines } from '@/components/address-lines';
import { backArrowOptions } from '@/components/back-link';
import { CustomerForm } from '@/components/customer-form';
import { CustomerRequests } from '@/components/customer-requests';
import { OrderRow } from '@/components/order-row';
import { Page } from '@/components/page';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Radius, Spacing } from '@/constants/theme';
import { useNotify } from '@/context/notifications';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { formatDate, formatMoney } from '@/lib/format';
import { writeQuery } from '@/lib/query-cache';
import { ordersLabel } from '@/lib/sales';
import type { CustomerDetail, ShopDetail } from '@/lib/types';

/** One customer as the shop has them now: contact data, orders and, for the owner, GDPR requests. */
export default function ShopCustomerScreen() {
  const { id, customerId } = useLocalSearchParams<{ id: string; customerId: string }>();
  const theme = useTheme();
  const notify = useNotify();
  const path = `/shops/${id}/customers/${customerId}/`;
  const { data: shop } = useApiQuery<ShopDetail>(`/shops/${id}/`);
  const { data: customer, error, isRefreshing, refresh } = useApiQuery<CustomerDetail>(path);
  const [editing, setEditing] = useState(false);

  const header = (
    <Stack.Screen
      options={{
        title: customer?.name || 'Klient',
        ...backArrowOptions({ pathname: '/shops/[id]/customers', params: { id } }, 'Wróć do klientów'),
      }}
    />
  );

  if (!customer) {
    return (
      <Page>
        {header}
        <ThemedText type="title">Klient</ThemedText>
        {error ? (
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <ThemedText themeColor="danger">{error.message}</ThemedText>
            <Button title="Spróbuj ponownie" variant="secondary" icon="refresh" onPress={refresh} style={styles.start} />
          </View>
        ) : (
          <ActivityIndicator style={styles.loader} />
        )}
      </Page>
    );
  }

  const open = (url: string) => Linking.openURL(url).catch(() => notify.error('Nie udało się otworzyć.'));

  return (
    <Page refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={refresh} />}>
      {header}
      <View style={styles.header}>
        <ThemedText type="title">{customer.name || 'Bez imienia i nazwiska'}</ThemedText>
        <ThemedText themeColor="textSecondary">
          {customer.registered_at ? `Konto od ${formatDate(customer.registered_at)}` : 'Kupuje bez konta'}
        </ThemedText>
      </View>

      <Card title="Dane klienta">
        {editing ? (
          <CustomerForm
            shopId={id}
            customer={customer}
            onSaved={(saved) => {
              writeQuery(path, saved);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            <ThemedText type="small" selectable>
              {customer.email}
            </ThemedText>
            {customer.phone ? (
              <ThemedText type="small" selectable>
                {customer.phone}
              </ThemedText>
            ) : null}
            {customer.newsletter === null ? null : (
              <ThemedText type="small" themeColor="textSecondary">
                {customer.newsletter ? 'Zgoda na newsletter' : 'Bez zgody na newsletter'}
              </ThemedText>
            )}
            <View style={styles.actions}>
              <Button
                title="Napisz e-mail"
                icon="mail"
                variant="secondary"
                onPress={() => open(`mailto:${customer.email}`)}
              />
              {customer.phone ? (
                <Button
                  title="Zadzwoń"
                  icon="phone"
                  variant="secondary"
                  onPress={() => open(`tel:${customer.phone.replace(/[^\d+]/g, '')}`)}
                />
              ) : null}
              {customer.guest ? null : (
                <Button title="Popraw dane" icon="edit" variant="secondary" onPress={() => setEditing(true)} />
              )}
            </View>
          </>
        )}
      </Card>

      {customer.addresses.length ? (
        <Card title={customer.guest ? 'Adresy z zamówienia' : 'Zapisane adresy'}>
          {customer.addresses.map((address, index) => (
            <AddressLines key={index} address={address} />
          ))}
        </Card>
      ) : null}

      <Card title="Zamówienia">
        {customer.orders.length ? (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              {ordersLabel(customer.orders.length)}
              {customer.more_orders ? ' (pokazujemy najnowsze)' : ''}, opłacone i zrealizowane:{' '}
              {formatMoney(customer.spent, customer.currency)}
            </ThemedText>
            <View>
              {customer.orders.map((order, index) => (
                <OrderRow key={order.external_id} shopId={id} order={order} first={index === 0} />
              ))}
            </View>
          </>
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Nie ma jeszcze zamówień.
          </ThemedText>
        )}
      </Card>

      {shop?.role === 'owner' ? (
        <Card title="Wnioski RODO">
          <CustomerRequests
            shopId={id}
            customer={customer}
            platform={shop.platform}
            onDeleted={() => router.replace({ pathname: '/shops/[id]/customers', params: { id } })}
          />
        </Card>
      ) : null}

      <ThemedText type="small" themeColor="textSecondary">
        Dane odczytaliśmy ze sklepu przy otwarciu karty i nigdzie ich nie zapisujemy.
      </ThemedText>
    </Page>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <ThemedText type="heading">{title}</ThemedText>
      {children}
    </View>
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
    gap: Spacing.three,
    padding: Spacing.four,
    borderRadius: Radius.large,
    borderWidth: 1,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  start: {
    alignSelf: 'flex-start',
  },
});
