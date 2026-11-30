import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** The closing call to action: on the page itself, set off by a line above. */
export function CtaBand({ title, children }: PropsWithChildren<{ title: string }>) {
  const theme = useTheme();
  return (
    <View testID="cta-band" style={[styles.outer, { backgroundColor: theme.background, borderTopColor: theme.border }]}>
      <View style={styles.band}>
        <ThemedText type="title">{title}</ThemedText>
        <View style={styles.actions}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    borderTopWidth: 1,
  },
  band: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.six,
    gap: Spacing.four,
    alignItems: 'flex-start',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.three,
  },
});
