import { LinearGradient } from 'expo-linear-gradient';
import { Image, StyleSheet, View } from 'react-native';

import { Awning, AWNING_HEIGHT } from '@/components/awning';
import { Carousel } from '@/components/carousel';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import type { Feature } from '@/constants/content';
import { clearOf, Colors, Radius, Spacing, WideBreakpoint } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useWindowDimensions } from '@/hooks/use-window-dimensions';

// Narrow screens: the card sits under the picture, overlapping it.
const NARROW_PICTURE_HEIGHT = 340;
const CARD_OVERLAP = 48;
// Fractions of the width a photo fades over at each side.
const SIDE_FADE_WIDE = 0.2;
const SIDE_FADE_NARROW = 0.12;

/** One slide per feature, picture and description moving sideways together (Carousel). */
export function FeatureSlides({ features, title }: { features: Feature[]; title: string }) {
  const theme = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const tone = drawnTones(features, theme);

  return (
    <Carousel
      title={title}
      items={features}
      keyOf={(feature) => feature.title}
      labelOf={(feature) => feature.title}
      overlay={
        <View style={styles.awning} pointerEvents="none">
          <Awning />
        </View>
      }
      renderSlide={(feature, index, { width, inset }) => {
        const wide = width >= WideBreakpoint;
        const pictureHeight = wide
          ? Math.round(Math.min(Math.max(windowHeight * 0.72, 500), 680))
          : NARROW_PICTURE_HEIGHT;
        return (
          <View style={wide ? { height: pictureHeight } : undefined}>
            <View style={wide ? StyleSheet.absoluteFill : { height: pictureHeight }}>
              <Backdrop
                feature={feature}
                tone={tone(index)}
                wide={wide}
                width={width}
                height={pictureHeight}
                inset={inset}
              />
            </View>
            <View
              style={[
                styles.card,
                wide ? [styles.cardWide, { left: inset }] : { marginHorizontal: inset, marginTop: -CARD_OVERLAP },
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}>
              <SlideText feature={feature} index={index} count={features.length} wide={wide} />
            </View>
          </View>
        );
      }}
    />
  );
}

function drawnTones(features: Feature[], theme: ReturnType<typeof useTheme>) {
  // The drawn backdrops stay dark in both modes; only the light one follows the theme.
  const tones = [Colors.light.primary, Colors.light.chart, theme.primaryMuted];
  return (index: number) =>
    features[index].image
      ? undefined
      : tones[features.slice(0, index).filter((item) => !item.image).length % tones.length];
}

function SlideText({ feature, index, count, wide }: { feature: Feature; index: number; count: number; wide: boolean }) {
  const theme = useTheme();
  return (
    <>
      <View style={styles.cardHead}>
        <View style={[styles.cardIcon, { backgroundColor: theme.primaryMuted }]}>
          <Icon name={feature.icon} size={20} color="primary" />
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {index + 1} z {count}
        </ThemedText>
      </View>
      <ThemedText type={wide ? 'title' : 'subtitle'}>{feature.title}</ThemedText>
      <ThemedText type={wide ? 'lead' : 'default'} themeColor="textSecondary">
        {feature.text}
      </ThemedText>
    </>
  );
}

type BackdropProps = {
  feature: Feature;
  /** Undefined for photo slides. */
  tone: string | undefined;
  wide: boolean;
  width: number;
  height: number;
  inset: number;
};

function Backdrop({ feature, tone, wide, width, height, inset }: BackdropProps) {
  const theme = useTheme();

  if (feature.image) {
    // Cover the area like `resizeMode="cover"`, but keep the photo's focus side in view when cropping.
    const { source, aspectRatio, focus = 'center' } = feature.image;
    const photoWidth = Math.max(width, height * aspectRatio);
    const photoHeight = photoWidth / aspectRatio;
    const spare = width - photoWidth;
    const sideFade = Math.round(width * (wide ? SIDE_FADE_WIDE : SIDE_FADE_NARROW));
    const clear = clearOf(theme.background);
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Image
          source={source}
          accessible={false}
          style={{
            position: 'absolute',
            left: focus === 'left' ? 0 : focus === 'right' ? spare : spare / 2,
            top: (height - photoHeight) / 2,
            width: photoWidth,
            height: photoHeight,
          }}
        />
        <LinearGradient
          colors={[theme.background, clear]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.sideFade, { left: 0, width: sideFade }]}
        />
        <LinearGradient
          colors={[clear, theme.background]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.sideFade, { right: 0, width: sideFade }]}
        />
      </View>
    );
  }

  const light = tone === theme.primaryMuted;
  const disc = wide ? Math.round(height * 0.66) : 190;
  // Centre the disc in the part left visible by the awning and the card.
  const discPosition = wide
    ? { right: inset + Spacing.five, top: (height - disc + AWNING_HEIGHT) / 2 }
    : { alignSelf: 'center' as const, top: (height - disc + AWNING_HEIGHT - CARD_OVERLAP) / 2 };
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: tone }]} pointerEvents="none">
      <View
        style={[
          styles.disc,
          discPosition,
          {
            width: disc,
            height: disc,
            backgroundColor: light ? theme.surface : 'rgba(255, 255, 255, 0.1)',
          },
        ]}>
        <Icon name={feature.icon} size={Math.round(disc * 0.42)} tintColor={light ? theme.primary : theme.accent} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  awning: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  sideFade: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  disc: {
    position: 'absolute',
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    gap: Spacing.two,
    padding: Spacing.four,
    borderRadius: Radius.large,
    borderWidth: 1,
  },
  cardWide: {
    position: 'absolute',
    bottom: Spacing.five,
    width: 460,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.one,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
