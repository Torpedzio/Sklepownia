import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';

import { backArrowOptions } from '@/components/back-link';
import { Icon } from '@/components/icon';
import { Page } from '@/components/page';
import { SettingsMenu, SettingsPane } from '@/components/settings-menu';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Note } from '@/components/ui/note';
import { PanelGroups, type PanelGroupKey, type PanelTask } from '@/constants/panel-tasks';
import { Radius, Spacing, WideBreakpoint } from '@/constants/theme';
import { useNotify } from '@/context/notifications';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { useWindowDimensions } from '@/hooks/use-window-dimensions';
import { panelLocative, panelTitle } from '@/lib/format';
import type { ShopAdminAccess, ShopDetail } from '@/lib/types';

const MENU = PanelGroups.map(({ key, title, icon }) => ({ key, title, icon }));
const ORDER = PanelGroups.map((group) => group.key);

/** What's done only in the shop's panel: where in its menu, and for the owner a button there. */
export default function ShopPanelScreen() {
  const { id, section } = useLocalSearchParams<{ id: string; section?: string }>();
  const theme = useTheme();
  const notify = useNotify();
  const { width } = useWindowDimensions();
  const wide = width >= WideBreakpoint;
  const { data: shop, error } = useApiQuery<ShopDetail>(`/shops/${id}/`);
  const owner = shop?.role === 'owner';
  const { data: access } = useApiQuery<ShopAdminAccess>(`/shops/${id}/admin-access/`, {
    enabled: shop?.status === 'active' && owner,
  });
  const adminUrl = access?.admin_url;

  const header = (
    <>
      <Stack.Screen
        options={{
          title: 'Panel sklepu',
          ...backArrowOptions({ pathname: '/shops/[id]', params: { id } }, 'Wróć do sklepu'),
        }}
      />
      <View style={styles.header}>
        <ThemedText type="title">{shop ? panelTitle(shop.panel_name) : 'Panel sklepu'}</ThemedText>
        {shop ? <ThemedText themeColor="textSecondary">{shop.name}</ThemedText> : null}
      </View>
    </>
  );

  if (!shop || error?.status === 404) {
    return (
      <Page>
        {header}
        {error ? (
          <ThemedText themeColor="danger">{error.message}</ThemedText>
        ) : (
          <ActivityIndicator style={styles.loader} />
        )}
      </Page>
    );
  }

  const group = PanelGroups.find((item) => item.slug === section) ?? PanelGroups[0];
  const tasks = group.tasks[shop.platform];
  const deepLinks = tasks.some((task) => task.adminPath);
  const select = (key: PanelGroupKey) =>
    router.setParams({ section: PanelGroups.find((item) => item.key === key)!.slug });
  const open = (path = '') =>
    Linking.openURL(`${adminUrl}${path}`).catch(() => notify.error('Nie udało się otworzyć panelu.'));

  return (
    <Page maxWidth={1040}>
      {header}

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <ThemedText style={styles.readable}>
          Sklep prowadzisz w aplikacji. Tu jest to, co na razie robi się tylko w {panelLocative(shop.panel_name)}, i gdzie
          tego szukać.
        </ThemedText>
        {owner ? (
          <>
            {adminUrl ? (
              <View style={styles.actions}>
                <Button title="Otwórz panel sklepu" icon="external" onPress={() => open()} />
                <Button
                  title="Login i hasło"
                  icon="mail"
                  variant="secondary"
                  onPress={() =>
                    router.push({ pathname: '/shops/[id]/settings', params: { id, section: 'reczne' } })
                  }
                />
              </View>
            ) : null}
            {shop.status === 'active' ? null : (
              <Note>Panel otworzysz, gdy sklep będzie działał.</Note>
            )}
            {adminUrl && !deepLinks ? (
              <ThemedText type="small" themeColor="textSecondary" style={styles.readable}>
                Panel otwiera się na stronie startowej. Dalej prowadzi droga w menu podana przy każdej sprawie.
              </ThemedText>
            ) : null}
          </>
        ) : (
          <Note>{`Do panelu ma dostęp właściciel: ${shop.owner.name || shop.owner.email}. Gdy czegoś stąd potrzebujesz, poproś o to.`}</Note>
        )}
      </View>

      <View style={[styles.layout, wide && styles.layoutWide]}>
        <View style={wide && styles.menu}>
          <SettingsMenu items={MENU} active={group.key} onSelect={select} vertical={wide} />
        </View>
        <View style={wide && styles.flex}>
          <SettingsPane active={group.key} order={ORDER} vertical={wide}>
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.groupHead}>
                <ThemedText type="heading">{group.title}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={styles.readable}>
                  {group.inApp[shop.platform]}
                </ThemedText>
              </View>
              {tasks.map((task) => (
                <Task key={task.title} task={task} onOpen={adminUrl ? () => open(task.adminPath) : undefined} />
              ))}
            </View>
          </SettingsPane>
        </View>
      </View>
    </Page>
  );
}

function Task({ task, onOpen }: { task: PanelTask; onOpen?: () => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.task, { borderTopColor: theme.border }]}>
      <ThemedText type="smallBold">{task.title}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary" style={styles.readable}>
        {task.text}
      </ThemedText>
      <View style={styles.actions}>
        <View style={[styles.path, { backgroundColor: theme.surfaceMuted }]}>
          <Icon name="chevron" size={14} color="textSecondary" />
          <ThemedText type="small" style={styles.pathText}>
            {task.menu}
          </ThemedText>
        </View>
        {onOpen ? (
          <Button
            title={task.adminPath ? 'Otwórz w panelu' : 'Otwórz panel'}
            variant="secondary"
            icon="external"
            accessibilityLabel={`${task.title}: otwórz w panelu sklepu`}
            onPress={onOpen}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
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
  readable: {
    maxWidth: 640,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
  },
  layout: {
    gap: Spacing.three,
  },
  layoutWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.four,
  },
  menu: {
    width: 230,
  },
  groupHead: {
    gap: Spacing.one,
  },
  task: {
    gap: Spacing.two,
    paddingTop: Spacing.three,
    borderTopWidth: 1,
  },
  path: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    maxWidth: '100%',
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.small,
  },
  pathText: {
    flexShrink: 1,
  },
});
