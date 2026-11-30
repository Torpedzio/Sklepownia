import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useFullBleed } from '@/hooks/use-full-bleed';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';

const AUTOPLAY_MS = 7000;
const SLIDE_MS = 700;
const SWIPE_DISTANCE = 50;
const SIDE_ARROW = 52;
// Margin beside the column needed for the arrows to sit on the slide's sides without covering its content.
const SIDE_ROOM = SIDE_ARROW + Spacing.three * 2;
// Slide position (in stage widths) of slides waiting off the stage.
const OFF_STAGE = 2;

export type SlideLayout = { width: number; inset: number };

type CarouselProps<T> = {
  title: string;
  text?: string;
  items: T[];
  keyOf: (item: T) => string;
  /** Names the slide on its dot button. */
  labelOf: (item: T) => string;
  renderSlide: (item: T, index: number, layout: SlideLayout) => ReactNode;
  /** Over the stage, staying in place while the slides move. */
  overlay?: ReactNode;
};

/**
 * Full-width slides that move sideways on their own every few seconds, until hovered. Swipes, dots and arrows change
 * them by hand; with reduced motion they change only by hand and without the movement. The arrows sit on the slide's
 * sides when the page has margins for them, otherwise under the slide next to the dots.
 */
export function Carousel<T>({ title, text, items, keyOf, labelOf, renderSlide, overlay }: CarouselProps<T>) {
  const theme = useTheme();
  const { columnRef, onColumnLayout, inset, width } = useFullBleed();
  const reduceMotion = useReducedMotion();
  const [{ index, previous, direction }, setShown] = useState<Shown>({ index: 0, previous: -1, direction: 1 });
  const [hovered, setHovered] = useState(false);
  const count = items.length;
  const playing = !hovered && !reduceMotion;
  const sideArrows = inset >= SIDE_ROOM;

  function step(by: 1 | -1) {
    setShown((shown) => stepFrom(shown, by, count));
  }

  function go(to: number) {
    if (to === index) return;
    setShown({ index: to, previous: index, direction: to > index ? 1 : -1 });
  }

  useEffect(() => {
    if (!playing || count < 2) return;
    const timer = setTimeout(() => setShown((shown) => stepFrom(shown, 1, count)), AUTOPLAY_MS);
    return () => clearTimeout(timer);
  }, [index, playing, count]);

  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) < SWIPE_DISTANCE) return;
          setShown((shown) => stepFrom(shown, g.dx < 0 ? 1 : -1, count));
        },
      }),
    [count],
  );

  return (
    <View ref={columnRef} onLayout={onColumnLayout} style={styles.section}>
      <SectionHeader title={title} text={text} />
      <View style={styles.body}>
        <Pressable
          accessible={false}
          focusable={false}
          onHoverIn={() => setHovered(true)}
          onHoverOut={() => setHovered(false)}
          style={[styles.stage, { width, marginLeft: -inset }]}
          {...swipe.panHandlers}>
          <View style={[styles.track, { width: width * count }]}>
            {items.map((item, i) => (
              <Slide
                key={keyOf(item)}
                index={i}
                active={index}
                previous={previous}
                direction={direction}
                width={width}
                instant={reduceMotion}
                announce={!playing}>
                {renderSlide(item, i, { width, inset })}
              </Slide>
            ))}
          </View>
          {overlay}
          {sideArrows ? (
            <>
              <SideArrow side="left" onPress={() => step(-1)} />
              <SideArrow side="right" onPress={() => step(1)} />
            </>
          ) : null}
        </Pressable>

        <View style={styles.controls}>
          <View style={styles.dots}>
            {items.map((item, i) => (
              <Pressable
                key={keyOf(item)}
                accessibilityRole="button"
                accessibilityLabel={`Slajd ${i + 1}: ${labelOf(item)}`}
                accessibilityState={{ selected: i === index }}
                hitSlop={Spacing.two}
                onPress={() => go(i)}
                style={[
                  styles.dot,
                  i === index && styles.dotActive,
                  { backgroundColor: i === index ? theme.primary : theme.border },
                ]}
              />
            ))}
          </View>
          {sideArrows ? null : (
            <View style={styles.buttons}>
              <RoundButton icon="chevronLeft" label="Poprzedni slajd" onPress={() => step(-1)} />
              <RoundButton icon="chevron" label="Następny slajd" onPress={() => step(1)} />
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

type Shown = { index: number; previous: number; direction: 1 | -1 };

function stepFrom(shown: Shown, by: 1 | -1, count: number): Shown {
  return { index: (shown.index + by + count) % count, previous: shown.index, direction: by };
}

type SlideProps = {
  index: number;
  active: number;
  previous: number;
  direction: 1 | -1;
  width: number;
  instant: boolean;
  announce: boolean;
  children: ReactNode;
};

/**
 * One slide in the row. `position` is where it shows, in stage widths: 0 on the stage, 1 to the right, -1 to the
 * left. The shown slide comes in from the side it's going to, the one before leaves to the other side, and the rest
 * wait off the stage.
 */
function Slide({ index, active, previous, direction, width, instant, announce, children }: SlideProps) {
  const position = useSharedValue(index === active ? 0 : OFF_STAGE);

  useEffect(() => {
    const timing = { duration: instant ? 0 : SLIDE_MS, easing: Easing.inOut(Easing.cubic) };
    if (index === active) {
      if (position.get() !== 0) {
        position.set(withSequence(withTiming(direction, { duration: 0 }), withTiming(0, timing)));
      }
    } else if (index === previous) {
      position.set(withTiming(-direction, timing));
    } else {
      position.set(OFF_STAGE);
    }
  }, [index, active, previous, direction, instant, position]);

  // Each slide sits at `index` widths along the row, so it's moved back by that much.
  const move = useAnimatedStyle(
    () => ({ transform: [{ translateX: (position.get() - index) * width }] }),
    [index, width],
  );

  const shown = index === active;
  return (
    <Animated.View
      pointerEvents={shown ? 'auto' : 'none'}
      aria-hidden={!shown}
      accessibilityLiveRegion={shown && announce ? 'polite' : 'none'}
      style={[{ width }, move]}>
      {children}
    </Animated.View>
  );
}

export function SectionHeader({ title, text }: { title: string; text?: string }) {
  return (
    <View style={styles.header}>
      <ThemedText type="title">{title}</ThemedText>
      {text ? (
        <ThemedText type="lead" themeColor="textSecondary">
          {text}
        </ThemedText>
      ) : null}
    </View>
  );
}

/** Half see-through, so the slide shows behind it; solid while pressed. */
function SideArrow({ side, onPress }: { side: 'left' | 'right'; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={side === 'left' ? 'Poprzedni slajd' : 'Następny slajd'}
      onPress={onPress}
      style={[styles.side, { [side]: Spacing.three }]}>
      {({ pressed }) => (
        <>
          <View
            style={[
              styles.sideFace,
              { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.95 : 0.6 },
            ]}
          />
          <Icon name={side === 'left' ? 'chevronLeft' : 'chevron'} size={24} />
        </>
      )}
    </Pressable>
  );
}

function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.round,
        {
          borderColor: theme.border,
          backgroundColor: pressed ? theme.surfaceMuted : theme.surface,
        },
      ]}>
      <Icon name={icon} size={20} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.four,
  },
  header: {
    gap: Spacing.two,
    maxWidth: 640,
  },
  body: {
    gap: Spacing.three,
  },
  stage: {
    overflow: 'hidden',
  },
  track: {
    flexDirection: 'row',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    flexShrink: 1,
    gap: Spacing.two,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotActive: {
    width: 24,
  },
  buttons: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  side: {
    position: 'absolute',
    top: '50%',
    marginTop: -SIDE_ARROW / 2,
    width: SIDE_ARROW,
    height: SIDE_ARROW,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideFace: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: SIDE_ARROW / 2,
    borderWidth: 1,
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
