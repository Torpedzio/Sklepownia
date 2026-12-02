import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, RefreshControl, StyleSheet, View } from 'react-native';

import { BackLink } from '@/components/back-link';
import { DiscountForm } from '@/components/discount-form';
import { Page } from '@/components/page';
import { Badge } from '@/components/status-badge';
import { PanelLink } from '@/components/panel-link';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Note } from '@/components/ui/note';
import { SwitchRow } from '@/components/ui/switch-row';
import { Radius, Spacing } from '@/constants/theme';
import { useNotify } from '@/context/notifications';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { DISCOUNT_STATES, discountDates, discountOffer, discountUses } from '@/lib/discounts';
import { writeQuery } from '@/lib/query-cache';
import type { Discount, ShopDetail } from '@/lib/types';

/** One discount code as the shop has it now, or a new one ("new"). */
export default function ShopDiscountScreen() {
  const { id, discountId } = useLocalSearchParams<{ id: string; discountId: string }>();
  const isNew = discountId === 'new';
  const theme = useTheme();
  const notify = useNotify();
  const path = `/shops/${id}/discounts/${discountId}/`;
  const { data: shop, error: shopError, refresh: refreshShop } = useApiQuery<ShopDetail>(`/shops/${id}/`);
  const query = useApiQuery<Discount>(path, { enabled: !isNew });
  const { data: discount, isStale, isRefreshing } = query;
  const [switching, setSwitching] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Changed after a save, so the form starts from what the shop has.
  const [saves, setSaves] = useState(0);

  const list = { pathname: '/shops/[id]/discounts' as const, params: { id } };
  const title = isNew ? 'Nowy kod' : (discount?.code ?? 'Kod rabatowy');
  const header = (
    <>
      <Stack.Screen options={{ title }} />
      <BackLink fallback={list} label="Rabaty" />
    </>
  );
  const error = query.error ?? shopError;

  // A copy from an earlier visit isn't edited.
  if (!shop || (!isNew && (!discount || (isStale && !query.error)))) {
    return (
      <Page maxWidth={760}>
        {header}
        <ThemedText type="title">{title}</ThemedText>
        {error ? (
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <ThemedText themeColor="danger">{error.message}</ThemedText>
            <Button
              title="Spróbuj ponownie"
              variant="secondary"
              icon="refresh"
              onPress={() => Promise.all([query.refresh(), refreshShop()])}
              style={styles.start}
            />
          </View>
        ) : (
          <ActivityIndicator style={styles.loader} />
        )}
      </Page>
    );
  }

  if (!discount) {
    return (
      <Page maxWidth={760}>
        {header}
        <ThemedText type="title">{title}</ThemedText>
        <Card>
          <DiscountForm
            shopId={id}
            platform={shop.platform}
            currency={shop.config.currency}
            onSaved={() => router.replace(list)}
          />
        </Card>
      </Page>
    );
  }

  async function toggle(active: boolean) {
    setSwitching(true);
    try {
      writeQuery(path, await api<Discount>(path, { method: 'PATCH', body: { active } }));
      notify.success(active ? 'Kod włączony.' : 'Kod wyłączony: w koszyku już nie zadziała.');
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setSwitching(false);
    }
  }

  async function remove(code: string) {
    const sure = await confirm(
      'Usunąć kod?',
      `„${code}” zniknie ze sklepu na stałe. Złożone zamówienia zachowają zniżkę. Żeby kod tylko przestał działać, wystarczy go wyłączyć.`,
      'Usuń kod',
    );
    if (!sure) return;
    setDeleting(true);
    try {
      await api(path, { method: 'DELETE' });
      notify.success(`Usunięte: „${code}”.`);
      router.replace(list);
    } catch (e) {
      notify.error((e as Error).message);
      setDeleting(false);
    }
  }

  const dates = discountDates(discount);

  return (
    <Page maxWidth={760} refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={query.refresh} />}>
      {header}
      <View style={styles.header}>
        <ThemedText type="title" selectable>
          {discount.code}
        </ThemedText>
        <Badge {...DISCOUNT_STATES[discount.state]} />
        <ThemedText themeColor="textSecondary">{discountOffer(discount)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {[discountUses(discount), dates].filter(Boolean).join(' · ')}
        </ThemedText>
      </View>

      <Card>
        <SwitchRow
          label="Kod włączony"
          description="Wyłączony nie działa w koszyku; możesz go później włączyć."
          value={discount.active}
          onChange={toggle}
          disabled={switching}
        />
      </Card>

      {discount.advanced ? (
        <>
          <Note>
            Ten kod ma warunki ustawione w panelu sklepu, np. wybrane produkty, darmową dostawę albo grupę klientów. Tam
            go zmienisz, a tutaj możesz go włączyć albo wyłączyć.
          </Note>
          <PanelLink shopId={id} group="discounts" />
        </>
      ) : (
        <Card title="Ustawienia kodu">
          <DiscountForm
            key={saves}
            shopId={id}
            platform={shop.platform}
            currency={discount.currency}
            discount={discount}
            onSaved={(saved) => {
              writeQuery(path, saved);
              setSaves(saves + 1);
            }}
          />
        </Card>
      )}

      {shop.role === 'owner' ? (
        <Button
          title="Usuń kod"
          variant="danger"
          icon="trash"
          loading={deleting}
          onPress={() => remove(discount.code)}
          style={styles.start}
        />
      ) : null}
    </Page>
  );
}

function Card({ title, children }: { title?: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      {title ? <ThemedText type="heading">{title}</ThemedText> : null}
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
  start: {
    alignSelf: 'flex-start',
  },
});
