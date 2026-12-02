import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';

import { ShopSidebar } from '@/components/shop-sidebar';
import { ShellBreakpoint } from '@/constants/theme';
import { useWindowDimensions } from '@/hooks/use-window-dimensions';

/** The window is wide enough for the shop's menu beside its screens. */
export function useShellWide() {
  return useWindowDimensions().width >= ShellBreakpoint;
}

/** The shop's screens (`children`, its stack) with its menu: beside them on a wide window. */
export function ShopShell({ shopId, children }: PropsWithChildren<{ shopId: string }>) {
  const wide = useShellWide();
  if (!wide) return children;
  return (
    <View style={styles.row}>
      <ShopSidebar shopId={shopId} />
      <View style={styles.main}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: 'row',
  },
  main: {
    flex: 1,
    minWidth: 0,
  },
});
