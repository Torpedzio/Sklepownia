import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { PanelLink } from '@/components/panel-link';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/theme';
import { useNotify } from '@/context/notifications';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import type { CustomerDetail, CustomerExport, OrderStatus, ShopDetail } from '@/lib/types';

/** Still being served: the account can't go before they're done. */
const OPEN_STATUSES: OrderStatus[] = ['new', 'processing'];

/** The customer's GDPR requests, the owner's to answer: a copy of the data and deleting the account. */
export function CustomerRequests({
  shopId,
  customer,
  platform,
  onDeleted,
}: {
  shopId: string;
  customer: CustomerDetail;
  platform: ShopDetail['platform'];
  onDeleted: () => void;
}) {
  const notify = useNotify();
  const [links, setLinks] = useState<CustomerExport | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const path = `/shops/${shopId}/customers/${customer.external_id}/`;
  const openOrders = customer.orders.filter((order) => OPEN_STATUSES.includes(order.status));

  async function prepare() {
    setPreparing(true);
    try {
      setLinks(await api<CustomerExport>(`${path}export/`, { method: 'POST' }));
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setPreparing(false);
    }
  }

  async function remove() {
    const sure = await confirm(
      'Usunąć konto klienta?',
      'Konto, zapisane adresy i zgody znikną ze sklepu na stałe. Zamówienia zostaną z danymi, które muszą mieć dokumenty sprzedaży.',
      'Usuń konto',
    );
    if (!sure) return;
    setDeleting(true);
    try {
      await api(path, { method: 'DELETE' });
      notify.success('Konto klienta usunięte.');
      onDeleted();
    } catch (e) {
      notify.error((e as Error).message);
      setDeleting(false);
    }
  }

  const open = (url: string) => Linking.openURL(url).catch(() => notify.error('Nie udało się otworzyć.'));

  return (
    <>
      <View style={styles.request}>
        <ThemedText type="smallBold">Kopia danych</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Konto, adresy, zamówienia i notatki zespołu{platform === 'woocommerce' ? ', a także opinie o produktach' : ''}.
          PDF do wysłania klientowi i JSON, gdy chce przenieść dane gdzie indziej.
        </ThemedText>
        {links ? (
          <>
            <View style={styles.buttons}>
              <Button title="Otwórz PDF" icon="document" variant="secondary" onPress={() => open(links.pdf)} />
              <Button title="Pobierz JSON" icon="external" variant="secondary" onPress={() => open(links.json)} />
              <Button title="Przygotuj ponownie" icon="refresh" variant="ghost" loading={preparing} onPress={prepare} />
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              Linki działają 10 minut. Wyślij klientowi plik, nie link.
            </ThemedText>
          </>
        ) : (
          <Button
            title="Przygotuj kopię danych"
            icon="document"
            variant="secondary"
            loading={preparing}
            onPress={prepare}
            style={styles.start}
          />
        )}
      </View>

      <View style={styles.request}>
        <ThemedText type="smallBold">Usunięcie danych</ThemedText>
        {customer.guest ? (
          <ThemedText type="small" themeColor="textSecondary">
            Ta osoba kupuje bez konta, więc nie ma konta do usunięcia. Dane w zamówieniach zostają tak długo, jak trzeba
            trzymać dokumenty sprzedaży.
          </ThemedText>
        ) : openOrders.length ? (
          <ThemedText type="small" themeColor="textSecondary">
            Konto usuniesz po zakończeniu zamówień w toku:{' '}
            {openOrders.map((order) => order.number).join(', ')}.
          </ThemedText>
        ) : (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              Usuwa konto, zapisane adresy i zgody. Zamówienia zostają z danymi, bo tego wymagają przepisy o dokumentach
              sprzedaży. {platform === 'woocommerce' ? 'Opinie stracą podpis. ' : ''}W kopiach zapasowych
              sklepu dane zostają, dopóki kopie nie wygasną.
            </ThemedText>
            <Button
              title="Usuń konto klienta"
              icon="trash"
              variant="danger"
              loading={deleting}
              onPress={remove}
              style={styles.start}
            />
          </>
        )}
      </View>

      {platform === 'woocommerce' ? null : (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Opinii o produktach aplikacja tu nie widzi. Jeśli ta osoba je pisała, sprawdź i usuń je w panelu sklepu.
          </ThemedText>
          <PanelLink shopId={shopId} group="customers" />
        </>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        Na wniosek klienta masz miesiąc. Zanim wyślesz dane albo usuniesz konto, upewnij się, że wniosek pochodzi od tej
        osoby.
      </ThemedText>
    </>
  );
}

const styles = StyleSheet.create({
  request: {
    gap: Spacing.two,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  start: {
    alignSelf: 'flex-start',
  },
});
