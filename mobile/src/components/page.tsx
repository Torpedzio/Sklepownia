import { useState, type PropsWithChildren, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ScrollViewProps } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  runOnUI,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon } from '@/components/icon';
import { KeyboardArea } from '@/components/keyboard-area';
import { MaxContentWidth, Spacing, WideBreakpoint } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useWindowDimensions } from '@/hooks/use-window-dimensions';

type PageProps = PropsWithChildren<
  ScrollViewProps & {
    maxWidth?: number;
    /** Full-width, above the centered content (e.g. awning, site header). */
    top?: ReactNode;
    /** Full-width, below it (e.g. footer). */
    bottom?: ReactNode;
  }
>;

export function Page({ children, maxWidth = MaxContentWidth, top, bottom, contentContainerStyle, ...rest }: PageProps) {
  const theme = useTheme();
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollY = useSharedValue(0);
  const { width, height } = useWindowDimensions();
  const [showTopButton, setShowTopButton] = useState(false);

  // On narrow screens the button appears once the page is scrolled more than a screen down.
  useAnimatedReaction(
    () => width < WideBreakpoint && scrollY.get() > height,
    (show, previous) => {
      if (show !== previous) scheduleOnRN(setShowTopButton, show);
    },
  );

  function jumpToTop() {
    runOnUI(() => {
      scrollTo(scrollRef, 0, 0, false);
    })();
  }

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(event.contentOffset.y);
    },
  });

  return (
    <KeyboardArea>
      <Animated.ScrollView
        ref={scrollRef}
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.scroll}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        onScroll={onScroll}
        scrollEventThrottle={16}
        {...rest}>
        {top}
        <View style={[styles.content, { maxWidth }, contentContainerStyle]}>{children}</View>
        {bottom}
      </Animated.ScrollView>
      {showTopButton ? <TopButton onPress={jumpToTop} /> : null}
    </KeyboardArea>
  );
}

function TopButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      entering={FadeIn.duration(160)}
      exiting={FadeOut.duration(160)}
      style={[styles.topButton, { bottom: insets.bottom + Spacing.three }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Przewiń na górę strony"
        hitSlop={Spacing.two}
        onPress={onPress}
        style={({ pressed }) => [
          styles.topButtonFace,
          { backgroundColor: theme.primary, opacity: pressed ? 0.85 : 1 },
        ]}>
        <Icon name="arrowUp" size={22} tintColor={theme.onPrimary} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
  },
  topButton: {
    position: 'absolute',
    right: Spacing.three,
  },
  topButtonFace: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 3px 8px rgba(0, 0, 0, 0.18)',
  },
  content: {
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
    gap: Spacing.four,
    flexGrow: 1,
  },
});
