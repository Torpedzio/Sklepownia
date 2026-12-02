import { Link } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SalesChart } from '@/components/sales-chart';
import { ThemedText } from '@/components/themed-text';
import { sectionHref } from '@/constants/shop-sections';
import { ReadableWidth, Spacing } from '@/constants/theme';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { useWindowDimensions } from '@/hooks/use-window-dimensions';
import { trailing } from '@/lib/dashboard';
import { formatMoney } from '@/lib/format';
import { LAST_7, ordersLabel, revenueChange, SALES_POLL_MS, YESTERDAY, type RevenueChange } from '@/lib/sales';
import type { SalesPeriod, ShopSales } from '@/lib/types';

// Below this window width the three figures stand one under another.
const ROW_BREAKPOINT = 360;

/** Today, 7 and 30 days with their change, then the days of the last 30 one by one. */
export function SalesStrip({ shopId }: { shopId: number }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { data: sales } = useApiQuery<ShopSales>(`/shops/${shopId}/sales/`, {
    refetchInterval: (data) => (data?.refreshing ? SALES_POLL_MS : false),
  });
  // Without the numbers there is nothing to say; the dashboard works without them.
  if (!sales?.available) return null;

  const stacked = width < ROW_BREAKPOINT;
  const compact = width < ReadableWidth;
  const figures: { key: string; label: string; period: SalesPeriod; change: RevenueChange | null }[] = [
    {
      key: 'today',
      label: 'Dziś',
      period: sales.today,
      change: revenueChange(sales.today, trailing(sales.daily, 1)[1], YESTERDAY),
    },
    {
      key: 'week',
      label: '7 dni',
      period: sales.last_7_days,
      change: revenueChange(sales.last_7_days, trailing(sales.daily, 7)[1], LAST_7),
    },
    {
      key: 'month',
      label: '30 dni',
      period: sales.last_30_days,
      change: revenueChange(sales.last_30_days, sales.previous_30_days),
    },
  ];

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <ThemedText type="heading">Sprzedaż</ThemedText>
        <Link href={sectionHref(shopId, 'sales')} style={[styles.quiet, { color: theme.textSecondary }]}>
          Szczegóły sprzedaży
        </Link>
      </View>
      {sales.synced_at === null ? (
        <ThemedText type="small" themeColor="textSecondary">
          {sales.refreshing ? 'Odczytujemy zamówienia ze sklepu…' : sales.error || 'Zamówień jeszcze nie odczytaliśmy.'}
        </ThemedText>
      ) : (
        <>
          <View
            style={[
              styles.figures,
              stacked && styles.stacked,
              { borderTopColor: theme.border, borderBottomColor: theme.border },
            ]}>
            {figures.map(({ key, label, period, change }, index) => (
              <Figure
                key={key}
                testID={`kpi-${key}`}
                label={label}
                value={formatMoney(period.revenue, sales.currency, { whole: true })}
                orders={period.orders}
                change={change}
                compact={compact}
                divided={index > 0}
                stacked={stacked}
              />
            ))}
          </View>
          <SalesChart days={sales.daily} currency={sales.currency} />
        </>
      )}
    </View>
  );
}

type FigureProps = {
  testID: string;
  label: string;
  value: string;
  orders: number;
  change: RevenueChange | null;
  compact: boolean;
  divided: boolean;
  stacked: boolean;
};

function Figure({ testID, label, value, orders, change, compact, divided, stacked }: FigureProps) {
  const theme = useTheme();
  const count = orders ? ordersLabel(orders) : 'bez zamówień';
  const tone = change?.direction === 'up' ? 'success' : change?.direction === 'down' ? 'danger' : 'textSecondary';
  // On a narrow screen only the percentage; the full sentence stays in the label.
  const shown = compact ? change?.percent : change?.text;

  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={`${label}: ${value}, ${count}.${change ? ` ${change.text}` : ''}`}
      style={[
        styles.figure,
        divided && (stacked ? { borderTopWidth: 1, borderTopColor: theme.border } : styles.divided),
        divided && !stacked && { borderLeftColor: theme.border },
        compact && styles.compactFigure,
        (stacked || !divided) && styles.first,
        stacked && styles.last,
      ]}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="subtitle" numberOfLines={1} style={[styles.digits, compact && styles.compactValue]}>
        {value}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {orders ? count : 'Bez zamówień'}
      </ThemedText>
      {change && shown ? (
        <View style={styles.change}>
          {change.direction !== 'same' ? (
            <Icon name={change.direction === 'up' ? 'arrowUp' : 'arrowDown'} size={12} color={tone} />
          ) : null}
          <ThemedText type="smallBold" themeColor={tone} style={styles.digits}>
            {shown}
          </ThemedText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.three,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  quiet: {
    fontSize: 14,
    lineHeight: 20,
    textDecorationLine: 'underline',
  },
  figures: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  stacked: {
    flexDirection: 'column',
  },
  figure: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.half,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
  },
  compactFigure: {
    paddingHorizontal: Spacing.two,
  },
  first: {
    paddingLeft: 0,
  },
  last: {
    paddingRight: 0,
  },
  divided: {
    borderLeftWidth: 1,
  },
  digits: {
    fontVariant: ['tabular-nums'],
  },
  compactValue: {
    fontSize: 20,
    lineHeight: 26,
  },
  change: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.half,
  },
});
