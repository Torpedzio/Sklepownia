import { LinearGradient } from 'expo-linear-gradient';
import { Image, StyleSheet, View } from 'react-native';

import { Carousel } from '@/components/carousel';
import { ThemedText } from '@/components/themed-text';
import { PreviewAspectRatio, type ShowcaseItem } from '@/constants/content';
import { clearOf, Spacing, WideBreakpoint } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// The screenshot's share of the page width on wide screens.
const PREVIEW_SHARE = 0.66;
const PREVIEW_MAX_WIDTH = 1000;
const TEXT_WIDTH = 400;

type ShowcaseProps = { title: string; text: string; items: ShowcaseItem[] };

/** Full-width screenshot bands, screenshot and description moving sideways together (Carousel). */
export function Showcase({ title, text, items }: ShowcaseProps) {
  return (
    <Carousel
      title={title}
      text={text}
      items={items}
      keyOf={(item) => item.name}
      labelOf={(item) => item.name}
      renderSlide={(item, index, { width, inset }) =>
        width >= WideBreakpoint ? (
          <WideBand item={item} index={index} width={width} inset={inset} previewWidth={previewWidthFor(width)} />
        ) : (
          <NarrowBand item={item} width={width} inset={inset} />
        )
      }
    />
  );
}

function previewWidthFor(width: number) {
  return Math.round(Math.min(width * PREVIEW_SHARE, PREVIEW_MAX_WIDTH));
}

type BandProps = { item: ShowcaseItem; width: number; inset: number };

function WideBand({
  item,
  index,
  width,
  inset,
  previewWidth,
}: BandProps & { index: number; previewWidth: number }) {
  const theme = useTheme();
  const side = index % 2 === 0 ? 'right' : 'left';
  const height = Math.round(previewWidth / PreviewAspectRatio);
  const fadeWidth = Math.round(previewWidth * 0.5);
  const clear = clearOf(theme.background);
  // The fade starts at the screenshot's edge facing the text.
  const fade = side === 'right' ? { left: width - previewWidth } : { left: previewWidth - fadeWidth };

  return (
    <View style={[styles.band, { width, height }]}>
      <Image
        source={item.preview}
        accessibilityLabel={item.alt}
        style={[styles.preview, { width: previewWidth, height }, side === 'right' ? { right: 0 } : { left: 0 }]}
      />
      <LinearGradient
        colors={side === 'right' ? [theme.background, clear] : [clear, theme.background]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        pointerEvents="none"
        style={[styles.fade, { width: fadeWidth }, fade]}
      />
      <LinearGradient
        colors={[clear, theme.background]}
        pointerEvents="none"
        style={[styles.bottomFade, side === 'right' ? { right: 0 } : { left: 0 }, { width: previewWidth }]}
      />
      <View style={[styles.wideText, side === 'right' ? { left: inset } : { right: inset }]}>
        <Description item={item} />
      </View>
    </View>
  );
}

function NarrowBand({ item, width, inset }: BandProps) {
  const theme = useTheme();
  const height = Math.round(width / PreviewAspectRatio);
  return (
    <View style={{ width }}>
      <View style={{ height }}>
        <Image
          source={item.preview}
          accessibilityLabel={item.alt}
          style={[styles.preview, { width, height }]}
        />
        <LinearGradient
          colors={[clearOf(theme.background), theme.background]}
          pointerEvents="none"
          style={[styles.narrowFade, { height: height * 0.6 }]}
        />
      </View>
      <View style={[styles.narrowText, { paddingHorizontal: inset }]}>
        <Description item={item} />
      </View>
    </View>
  );
}

function Description({ item }: { item: ShowcaseItem }) {
  return (
    <>
      <ThemedText type="smallBold" themeColor="primary">
        {item.label}
      </ThemedText>
      <ThemedText type="title">{item.name}</ThemedText>
      <ThemedText type="lead" themeColor="textSecondary">
        {item.text}
      </ThemedText>
      {item.details ? (
        <ThemedText type="small" themeColor="textSecondary">
          {item.details}
        </ThemedText>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  band: {
    overflow: 'hidden',
  },
  preview: {
    position: 'absolute',
    top: 0,
  },
  fade: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  bottomFade: {
    position: 'absolute',
    bottom: 0,
    height: 96,
  },
  wideText: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: TEXT_WIDTH,
    justifyContent: 'center',
    gap: Spacing.two,
  },
  narrowFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  narrowText: {
    marginTop: -Spacing.four,
    gap: Spacing.two,
  },
});
