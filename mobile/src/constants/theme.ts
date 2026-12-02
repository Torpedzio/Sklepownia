/**
 * Design tokens ("Zaplecze"): graphite on white, colour only for states and data,
 * and the logo's yellow as the one accent. Text pairs keep 4.5:1 in both modes (`theme.test.ts`).
 */

import { Platform } from 'react-native';

export const Colors = {
  light: {
    background: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceMuted: '#F6F6F4',
    text: '#17171A',
    textSecondary: '#62636B',
    border: '#E6E6E1',
    borderStrong: '#D6D6D0',
    primary: '#17171A',
    primaryMuted: '#EFEFEC',
    onPrimary: '#FFFFFF',
    accent: '#FFCC00',
    accentMuted: '#FFFAE6',
    onAccent: '#17171A',
    danger: '#B91C1C',
    onDanger: '#FFFFFF',
    dangerMuted: '#FCEEEE',
    success: '#15803D',
    successMuted: '#ECF8F1',
    warning: '#B45309',
    warningMuted: '#FCF4EB',
    chart: '#3B3B41',
    // Receipts stay paper-white in dark mode too.
    receipt: '#FFFFFF',
    receiptInk: '#17171A',
    receiptMuted: '#6B6C73',
  },
  dark: {
    background: '#0F0F11',
    surface: '#0F0F11',
    surfaceMuted: '#18181B',
    text: '#EDEDEF',
    textSecondary: '#A1A1AA',
    border: '#26262B',
    borderStrong: '#34343A',
    primary: '#EDEDEF',
    primaryMuted: '#1F1F23',
    onPrimary: '#0F0F11',
    accent: '#FFCC00',
    accentMuted: '#201C10',
    onAccent: '#17171A',
    danger: '#F87171',
    onDanger: '#0F0F11',
    dangerMuted: '#301314',
    success: '#4ADE80',
    successMuted: '#10271A',
    warning: '#FBBF24',
    warningMuted: '#33220F',
    chart: '#C9C9CF',
    receipt: '#F7F7F2',
    receiptInk: '#17171A',
    receiptMuted: '#6B6C73',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;
export type ThemeColors = Record<ThemeColor, string>;

const variable = (name: ThemeColor) => `--color-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

/** CSS variables set per light/dark mode by `colorVariablesCss`: the server doesn't know the mode, so HTML mustn't depend on it. */
export const WebColors = Object.fromEntries(
  (Object.keys(Colors.light) as ThemeColor[]).map((name) => [name, `var(${variable(name)})`]),
) as ThemeColors;

export function colorVariablesCss() {
  const rules = (scheme: 'light' | 'dark') =>
    (Object.keys(Colors[scheme]) as ThemeColor[]).map((name) => `${variable(name)}:${Colors[scheme][name]}`).join(';');
  return `:root{color-scheme:light dark;${rules('light')}}@media (prefers-color-scheme:dark){:root{${rules('dark')}}}`;
}

/** Artwork drawn per mode (the logo) is in the page twice, marked `data-scheme`; this shows the visitor's one. */
export function schemeArtCss() {
  return (
    '[data-scheme=dark]{display:none!important}' +
    '@media (prefers-color-scheme:dark){' +
    '[data-scheme=light]{display:none!important}[data-scheme=dark]{display:flex!important}}'
  );
}

/** `color` fully transparent, to fade into: hex keeps the hue (a native gradient to `transparent` goes grey). */
export function clearOf(color: string) {
  return color.startsWith('var(') ? 'transparent' : `${color}00`;
}

// The web shows the system font until the fonts arrive (font-display: swap).
const SANS_FALLBACK = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO_FALLBACK = 'ui-monospace, Menlo, Consolas, monospace';
const withFallback = (font: string, fallback = SANS_FALLBACK) =>
  Platform.OS === 'web' ? `${font}, ${fallback}` : font;

/** Instrument Sans at full width for everything; Spline Sans Mono for order numbers, addresses, times, receipts. */
export const Fonts = {
  display: withFallback('InstrumentSans_600SemiBold'),
  displayMedium: withFallback('InstrumentSans_600SemiBold'),
  body: withFallback('InstrumentSans_400Regular'),
  bodyMedium: withFallback('InstrumentSans_500Medium'),
  bodySemiBold: withFallback('InstrumentSans_600SemiBold'),
  bodyBold: withFallback('InstrumentSans_700Bold'),
  mono: withFallback('SplineSansMono_400Regular', MONO_FALLBACK),
  monoBold: withFallback('SplineSansMono_600SemiBold', MONO_FALLBACK),
};

/** Headers of the app's stacks (the root one and the shop's). */
export const stackScreenOptions = {
  headerBackButtonDisplayMode: 'minimal',
  headerShadowVisible: false,
  headerTitleStyle: { fontFamily: Fonts.displayMedium },
} as const;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Badges `small`, buttons and fields `medium`, panels and windows `large`. */
export const Radius = {
  small: 6,
  medium: 10,
  large: 14,
  pill: 999,
} as const;

export const MaxContentWidth = 1080;
export const ReadableWidth = 640;
export const WideBreakpoint = 900;
/** From this window width the shop's menu stands beside its screens; narrower, it's in bars at the top and bottom. */
export const ShellBreakpoint = 1024;
export const SidebarWidth = 248;
/** From this window width the shop's dashboard has a second column on the right. */
export const DashboardColumnsBreakpoint = 1280;
