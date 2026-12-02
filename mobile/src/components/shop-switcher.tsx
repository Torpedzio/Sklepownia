import { router, usePathname } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { shopStatusLook } from '@/components/status-badge';
import { ThemedText } from '@/components/themed-text';
import { sectionHref, sectionOf, shopSections, type ShopSectionKey } from '@/constants/shop-sections';
import { Radius, Spacing } from '@/constants/theme';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { useWindowDimensions } from '@/hooks/use-window-dimensions';
import type { Shop, ShopDetail } from '@/lib/types';

const PANEL_WIDTH = 300;

/** The shop that's open, by name and state; pressed, the person's other shops to switch to. `bare`: in a bar. */
export function ShopSwitcher({ shop, bare = false }: { shop: ShopDetail | undefined; bare?: boolean }) {
  const theme = useTheme();
  const pathname = usePathname();
  const { width: windowWidth } = useWindowDimensions();
  const button = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(null);
  const { data: shops } = useApiQuery<Shop[]>('/shops/', { enabled: open });
  const look = shop ? shopStatusLook(shop) : null;

  function show() {
    button.current?.measureInWindow((x, y, _width, height) => {
      setAnchor({ left: Math.max(Spacing.two, Math.min(x, windowWidth - PANEL_WIDTH - Spacing.two)), top: y + height });
    });
    setOpen(true);
  }

  // Another shop opens on the same section when the person has it there, else on its dashboard.
  function choose(target: Shop) {
    setOpen(false);
    if (target.id === shop?.id) return;
    const section = sectionOf(pathname);
    const has = shopSections(target).some((item) => item.key === section);
    router.replace(sectionHref(target.id, has ? (section as ShopSectionKey) : 'index'));
  }

  return (
    <>
      <Pressable
        ref={button}
        accessibilityRole="button"
        accessibilityLabel={shop && look ? `Zmień sklep. Wybrany: ${shop.name}, ${look.label}` : 'Zmień sklep'}
        onPress={show}
        style={({ hovered }) => [
          styles.switcher,
          bare
            ? [styles.bare, hovered && styles.hovered]
            : { backgroundColor: theme.surface, borderColor: hovered ? theme.borderStrong : theme.border },
        ]}>
        <Avatar name={shop?.name} />
        <View style={styles.text}>
          <ThemedText type="smallBold" numberOfLines={1}>
            {shop?.name ?? ' '}
          </ThemedText>
          {look ? <StatusLine label={look.label} color={theme[look.color]} /> : null}
        </View>
        <Icon name="updown" size={16} color="textSecondary" />
      </Pressable>

      <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityLabel="Zamknij listę sklepów"
          onPress={() => setOpen(false)}
        />
        <View
          style={[
            styles.panel,
            { backgroundColor: theme.surface, borderColor: theme.border },
            anchor ?? styles.panelPlace,
          ]}>
          <ScrollView contentContainerStyle={styles.list}>
            {shops ? (
              shops.map((item) => {
                const itemLook = shopStatusLook(item);
                const current = item.id === shop?.id;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name}, ${itemLook.label}`}
                    accessibilityState={{ selected: current }}
                    onPress={() => choose(item)}
                    style={({ hovered }) => [
                      styles.row,
                      (hovered || current) && { backgroundColor: theme.primaryMuted },
                    ]}>
                    <Avatar name={item.name} />
                    <View style={styles.text}>
                      <ThemedText type="small" numberOfLines={1}>
                        {item.name}
                      </ThemedText>
                      <StatusLine label={itemLook.label} color={theme[itemLook.color]} />
                    </View>
                    {current ? <Icon name="check" size={18} /> : null}
                  </Pressable>
                );
              })
            ) : (
              <ActivityIndicator style={styles.loader} />
            )}
          </ScrollView>
          <View style={[styles.foot, { borderTopColor: theme.border }]}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Wszystkie sklepy"
              onPress={() => {
                setOpen(false);
                router.replace('/shops');
              }}
              style={({ hovered }) => [styles.row, hovered && { backgroundColor: theme.primaryMuted }]}>
              <Icon name="store" size={18} color="textSecondary" />
              <ThemedText type="small">Wszystkie sklepy</ThemedText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

/** The shop's first letter on a quiet square, in place of a logo it doesn't have. */
function Avatar({ name }: { name: string | undefined }) {
  const theme = useTheme();
  return (
    <View style={[styles.avatar, { backgroundColor: theme.primaryMuted, borderColor: theme.border }]}>
      <ThemedText type="smallBold">{name?.trim().charAt(0).toUpperCase() ?? ''}</ThemedText>
    </View>
  );
}

function StatusLine({ label, color }: { label: string; color: string }) {
  return (
    <View style={styles.status}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  switcher: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + Spacing.half,
    minHeight: 52,
    padding: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.medium,
  },
  bare: {
    borderColor: 'transparent',
    paddingHorizontal: 0,
  },
  hovered: {
    opacity: 0.88,
  },
  text: {
    flex: 1,
    minWidth: 0,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: Radius.small,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  panel: {
    position: 'absolute',
    width: PANEL_WIDTH,
    maxHeight: 420,
    marginTop: Spacing.one,
    borderWidth: 1,
    borderRadius: Radius.large,
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.14)',
    overflow: 'hidden',
  },
  panelPlace: {
    left: Spacing.three,
    top: Spacing.six,
  },
  list: {
    padding: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + Spacing.half,
    minHeight: 44,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: Radius.medium,
  },
  loader: {
    margin: Spacing.three,
  },
  foot: {
    borderTopWidth: 1,
    padding: Spacing.one,
  },
});
