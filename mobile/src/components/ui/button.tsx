import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ButtonProps = Omit<PressableProps, 'children'> & {
  title: string;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'regular' | 'large';
  icon?: IconName;
  loading?: boolean;
};

/** Hover and press only dim the button: nothing grows or moves. */
const HOVER_OPACITY = 0.88;
const PRESS_OPACITY = 0.8;
const DISABLED_OPACITY = 0.45;

export function Button({
  title,
  variant = 'primary',
  size = 'regular',
  icon,
  loading,
  disabled,
  style,
  onHoverIn,
  onHoverOut,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const [hovered, setHovered] = useState(false);
  const inactive = !!(disabled || loading);
  const look = {
    primary: { background: theme.primary, color: theme.onPrimary, border: theme.primary },
    secondary: { background: theme.surface, color: theme.text, border: theme.borderStrong },
    ghost: { background: 'transparent', color: theme.text, border: 'transparent' },
    danger: { background: 'transparent', color: theme.danger, border: theme.danger },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      disabled={inactive}
      style={(state) => [
        styles.button,
        size === 'large' && styles.large,
        { backgroundColor: look.background, borderColor: look.border },
        {
          opacity: disabled
            ? DISABLED_OPACITY
            : state.pressed
              ? PRESS_OPACITY
              : hovered && !inactive
                ? HOVER_OPACITY
                : 1,
        },
        typeof style === 'function' ? style(state) : style,
      ]}
      onHoverIn={(event) => {
        setHovered(true);
        onHoverIn?.(event);
      }}
      onHoverOut={(event) => {
        setHovered(false);
        onHoverOut?.(event);
      }}
      {...rest}>
      {loading ? (
        <ActivityIndicator color={look.color} />
      ) : (
        <View style={styles.content}>
          {icon ? <Icon name={icon} size={size === 'large' ? 20 : 17} tintColor={look.color} /> : null}
          <ThemedText style={[styles.title, size === 'large' && styles.largeTitle, { color: look.color }]}>
            {title}
          </ThemedText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    borderRadius: Radius.medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.three + Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
  },
  large: {
    minHeight: 52,
    paddingHorizontal: Spacing.four,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  title: {
    fontFamily: Fonts.bodySemiBold,
    fontSize: 16,
  },
  largeTitle: {
    fontSize: 17,
  },
});
