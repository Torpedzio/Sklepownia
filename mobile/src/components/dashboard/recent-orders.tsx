import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { QuietLink, SectionHead } from '@/components/dashboard/section-head';
import { Badge } from '@/components/status-badge';
import { ThemedText } from '@/components/themed-text';
import { sectionHref } from '@/constants/shop-sections';
import { ShellBreakpoint, Spacing } from '@/constants/theme';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { useWindowDimensions } from '@/hooks/use-window-dimensions';
import { formatAgo, formatMoney } from '@/lib/format';
import { ORDER_STATUS_COLORS } from '@/lib/sales';
import type { ShopOrder, ShopSales } from '@/lib/types';

const NUMBER_WIDTH = 72;
const AMOUNT_WIDTH = 104;
const STATUS_WIDTH = 132;
const WHEN_WIDTH = 132;

/** The newest orders, from the same copy as the sales: a table beside the menu, a list on a phone. */
export function RecentOrders({ shopId, limit = 5 }: { shopId: number; limit?: number }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { data: sales } = useApiQuery<ShopSales>(`/shops/${shopId}/sales/`);
  // Before the first read the sales strip says the orders are being read.
  if (!sales?.available || sales.synced_at === null) return null;

  const table = width >= ShellBreakpoint;
  const orders = sales.recent.slice(0, limit);
  const now = new Date();

  return (
    <View style={styles.section}>
      <SectionHead title="Ostatnie zamówienia">
        <QuietLink href={sectionHref(shopId, 'orders')} label="Wszystkie zamówienia" />
      </SectionHead>
      {orders.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Nie ma jeszcze zamówień.
        </ThemedText>
      ) : (
        <View style={{ borderTopWidth: table ? 0 : 1, borderTopColor: theme.border }}>
          {table ? <TableHead /> : null}
          {orders.map((order) => (
            <OrderLine key={order.external_id} shopId={shopId} order={order} table={table} now={now} />
          ))}
        </View>
      )}
    </View>
  );
}

function TableHead() {
  const theme = useTheme();
  const cell = (label: string, style: object) => (
    <ThemedText type="small" themeColor="textSecondary" style={style}>
      {label}
    </ThemedText>
  );
  return (
    <View style={[styles.line, styles.headLine, { borderBottomColor: theme.border }]}>
      {cell('Numer', styles.number)}
      {cell('Klient', styles.customer)}
      {cell('Kwota', styles.amount)}
      {cell('Status', styles.status)}
      {cell('Kiedy', styles.when)}
    </View>
  );
}

type OrderLineProps = { shopId: number; order: ShopOrder; table: boolean; now: Date };

/** A new order waits for the shop: its row is tinted, with the accent along its edge. */
function OrderLine({ shopId, order, table, now }: OrderLineProps) {
  const theme = useTheme();
  const [color, background] = ORDER_STATUS_COLORS[order.status];
  const total = formatMoney(order.total, order.currency);
  const when = formatAgo(order.placed_at, now);
  const fresh = order.status === 'new';
  const badge = <Badge label={order.status_display} color={color} background={background} />;

  return (
    <Pressable
      testID={`order-${order.number}`}
      accessibilityRole="button"
      accessibilityLabel={[`Zamówienie nr ${order.number}`, order.status_display, total, order.customer, when].join(', ')}
      onPress={() =>
        router.push({
          pathname: '/shops/[id]/orders/[orderId]',
          params: { id: String(shopId), orderId: order.external_id },
        })
      }
      style={({ pressed, hovered }) => [
        table ? styles.line : styles.item,
        { borderBottomColor: theme.border },
        fresh && { backgroundColor: theme.accentMuted, borderLeftColor: theme.accent },
        (pressed || hovered) && styles.pressed,
      ]}>
      {table ? (
        <>
          <ThemedText type="mono" style={styles.number}>
            #{order.number}
          </ThemedText>
          <ThemedText type="smallBold" numberOfLines={1} style={styles.customer}>
            {order.customer}
          </ThemedText>
          <ThemedText type="smallBold" numberOfLines={1} style={[styles.amount, styles.digits]}>
            {total}
          </ThemedText>
          <View style={styles.status}>{badge}</View>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={[styles.when, styles.digits]}>
            {when}
          </ThemedText>
        </>
      ) : (
        <>
          <View style={styles.itemLine}>
            <ThemedText type="smallBold" numberOfLines={1} style={styles.flex}>
              {order.customer}
            </ThemedText>
            <ThemedText type="smallBold" style={styles.digits}>
              {total}
            </ThemedText>
          </View>
          <View style={styles.itemLine}>
            <View style={[styles.flex, styles.meta]}>
              <ThemedText type="mono" themeColor="textSecondary">
                #{order.number}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.flex}>
                {when}
              </ThemedText>
            </View>
            {badge}
          </View>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.three,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 48,
    paddingHorizontal: Spacing.three,
    borderBottomWidth: 1,
    // Every row has the edge a new order colors, so nothing shifts.
    borderLeftWidth: 2,
    borderLeftColor: 'transparent',
  },
  headLine: {
    minHeight: 32,
    paddingBottom: Spacing.two,
  },
  item: {
    gap: Spacing.one,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.two,
    borderBottomWidth: 1,
    borderLeftWidth: 2,
    borderLeftColor: 'transparent',
  },
  pressed: {
    opacity: 0.75,
  },
  itemLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  flex: {
    flex: 1,
    minWidth: 0,
  },
  number: {
    width: NUMBER_WIDTH,
  },
  customer: {
    flex: 1,
    minWidth: 0,
  },
  amount: {
    width: AMOUNT_WIDTH,
    textAlign: 'right',
  },
  status: {
    width: STATUS_WIDTH,
  },
  when: {
    width: WHEN_WIDTH,
    textAlign: 'right',
  },
  digits: {
    fontVariant: ['tabular-nums'],
  },
});
