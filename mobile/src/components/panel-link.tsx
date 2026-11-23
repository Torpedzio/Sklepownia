import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Button } from '@/components/ui/button';
import { PanelGroups, type PanelGroupKey } from '@/constants/panel-tasks';

type PanelLinkProps = {
  shopId: number | string;
  /** The part of the list to open on. */
  group?: PanelGroupKey;
  title?: string;
};

/** From a note about something the app doesn't do, to how it's done in the shop's panel. */
export function PanelLink({ shopId, group, title = 'Jak to zrobić w panelu' }: PanelLinkProps) {
  const section = PanelGroups.find((item) => item.key === group)?.slug;
  return (
    <Button
      title={title}
      icon="admin"
      variant="secondary"
      onPress={() =>
        router.push({
          pathname: '/shops/[id]/panel',
          params: section ? { id: String(shopId), section } : { id: String(shopId) },
        })
      }
      style={styles.start}
    />
  );
}

const styles = StyleSheet.create({
  start: {
    alignSelf: 'flex-start',
  },
});
