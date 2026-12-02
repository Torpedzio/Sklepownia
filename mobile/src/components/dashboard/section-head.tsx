import { Link, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A dashboard section's title, with a quiet link (or another small action) on the right. */
export function SectionHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={styles.head}>
      <ThemedText type="heading">{title}</ThemedText>
      {children}
    </View>
  );
}

/** Underlined, in the secondary ink: where to see the whole of what the section shows a part of. */
export function QuietLink({ href, label }: { href: Href; label: string }) {
  const theme = useTheme();
  return (
    <Link href={href} style={[styles.quiet, { color: theme.textSecondary }]}>
      {label}
    </Link>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  quiet: {
    fontSize: 14,
    lineHeight: 20,
    textDecorationLine: 'underline',
  },
});
