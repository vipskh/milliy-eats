import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import '../motion';
import { Icon, type IconName } from './icon';
import { T } from './text';

export type Haptic = 'light' | 'medium' | 'select' | 'success' | 'none';

export function haptic(kind: Haptic = 'light') {
  if (Platform.OS === 'web' || kind === 'none') return;
  // a build without the haptics module (or a phone without a vibrator) simply does not buzz: never an error over a tap
  const quiet = () => {};
  if (kind === 'select') Haptics.selectionAsync().catch(quiet);
  else if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(quiet);
  else Haptics.impactAsync(kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(quiet);
}

type PressProps = Omit<PressableProps, 'style' | 'children'> & {
  children?: ReactNode;
  className?: string;
  style?: StyleProp<ViewStyle>;
  /** Scale while pressed (`style-active="transform:scale(.98)"`). 1 disables. */
  scale?: number;
  /** Background shown while pressed (`style-active="background:…"`). */
  activeBg?: string;
  haptic?: Haptic;
};

/** Style keys that position the touchable in its parent — applied to the outer Pressable. */
const OUTER_KEYS = new Set<keyof ViewStyle>([
  'flex',
  'flexGrow',
  'flexShrink',
  'flexBasis',
  'alignSelf',
  'position',
  'top',
  'left',
  'right',
  'bottom',
  'zIndex',
  'margin',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'marginHorizontal',
  'marginVertical',
]);

function splitStyle(style: StyleProp<ViewStyle>): [ViewStyle | null, ViewStyle] {
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  let outer: Record<string, unknown> | null = null;
  const inner: Record<string, unknown> = {};
  for (const k of Object.keys(flat)) {
    if (OUTER_KEYS.has(k as keyof ViewStyle)) (outer ??= {})[k] = flat[k];
    else inner[k] = flat[k];
  }
  // A flexed touchable should fill its slot with the visible surface too.
  if (outer && (outer.flex !== undefined || outer.flexGrow !== undefined)) inner.flexGrow = 1;
  return [outer as ViewStyle | null, inner as ViewStyle];
}

/**
 * Tappable surface with the design's press feedback (scale-down over 150ms) and haptics.
 * Visual styles and `className` go on the inner animated view (the visible element); layout keys
 * that place it in its parent (flex, alignSelf, absolute positioning, margins) go on the touchable.
 */
export function Press({ children, className, style, scale = 0.97, activeBg, haptic: h = 'light', onPress, disabled, ...rest }: PressProps) {
  const [down, setDown] = useState(false);
  const [outer, inner] = splitStyle(style);
  const { opacity, ...surface } = inner;
  const fills = !!outer && (outer.flex !== undefined || outer.flexGrow !== undefined);
  return (
    <Pressable
      {...rest}
      style={outer}
      disabled={disabled}
      onPressIn={(e) => {
        setDown(true);
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setDown(false);
        rest.onPressOut?.(e);
      }}
      onPress={(e) => {
        haptic(h);
        onPress?.(e);
      }}>
      {/* Animated layer: press scale + opacity transitions. Static/className styles live on the inner View
          (Reanimated components aren't NativeWind-interop'd — see components/motion). */}
      <Animated.View
        style={[
          fills ? { flexGrow: 1 } : null,
          surface.width !== undefined ? { width: surface.width } : null,
          {
            opacity: opacity ?? 1,
            transform: [{ scale: down ? scale : 1 }],
            transitionProperty: ['transform', 'opacity'],
            transitionDuration: [150, 200],
          },
        ]}>
        <View className={className} style={[fills ? { flexGrow: 1 } : null, surface, down && activeBg ? { backgroundColor: activeBg } : null]}>
          {children}
        </View>
      </Animated.View>
    </Pressable>
  );
}

/**
 * Round icon button. `variant="surface"` → 44px on --surface-2 (screen headers);
 * `variant="float"` → 46px on --bg with the floating shadow (map controls).
 */
export function IconButton({
  icon,
  onPress,
  variant = 'surface',
  size,
  iconSize,
  fill,
  label,
  className,
  style,
  color,
  disabled,
}: {
  icon: IconName;
  onPress?: () => void;
  variant?: 'surface' | 'float' | 'bg' | 'inv' | 'glass';
  size?: number;
  iconSize?: number;
  fill?: boolean;
  label?: string;
  className?: string;
  style?: StyleProp<ViewStyle>;
  color?: string;
  disabled?: boolean;
}) {
  const { c } = useTheme();
  const dim = size ?? (variant === 'float' ? 46 : 44);
  const bg =
    variant === 'surface' ? c.surface2 : variant === 'inv' ? c.inv : variant === 'glass' ? 'rgba(255,255,255,0.14)' : c.bg;
  const fg = color ?? (variant === 'inv' ? c.invInk : variant === 'glass' ? '#FFFFFF' : c.text1);
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label ?? icon}
      scale={0.92}
      className={className}
      style={[
        {
          width: dim,
          height: dim,
          borderRadius: dim / 2,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
        },
        variant === 'float' ? { boxShadow: c.shadow } : null,
        style,
      ]}>
      <Icon name={icon} size={iconSize ?? Math.round(dim / 2)} color={fg} fill={fill} />
    </Press>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'accent' | 'bg';

/**
 * Full-width CTA. Defaults to the design's primary button: 56px, radius 14, --inv bg, 700 17px.
 */
export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  iconFill = true,
  height = 56,
  radius = 14,
  fontSize = 17,
  disabled,
  dim,
  className,
  style,
  right,
  haptic: h = 'medium',
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  iconFill?: boolean;
  height?: number;
  radius?: number;
  fontSize?: number;
  /** Non-interactive. */
  disabled?: boolean;
  /** Visually de-emphasised (opacity .4) but still tappable — the design's validation pattern. */
  dim?: boolean;
  className?: string;
  style?: StyleProp<ViewStyle>;
  /** Trailing element (e.g. a price pill). When set the content is spaced between. */
  right?: ReactNode;
  haptic?: Haptic;
}) {
  const { c } = useTheme();
  const palette: Record<ButtonVariant, [string, string]> = {
    primary: [c.inv, c.invInk],
    secondary: [c.surface2, c.text1],
    danger: [c.errSoft, c.err],
    ghost: ['transparent', c.text1],
    accent: [c.accent, c.accentInk],
    bg: [c.bg, c.text1],
  };
  const [bg, fg] = palette[variant];
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      haptic={h}
      scale={0.98}
      accessibilityRole="button"
      accessibilityLabel={title}
      className={className}
      style={[
        {
          height,
          borderRadius: radius,
          backgroundColor: bg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: right ? 'space-between' : 'center',
          gap: 8,
          paddingLeft: right ? 22 : 16,
          paddingRight: right ? 8 : 16,
          opacity: dim ? 0.4 : 1,
        },
        style,
      ]}>
      <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {icon ? <Icon name={icon} size={Math.round(fontSize * 1.18)} fill={iconFill} color={fg} /> : null}
        <T w="b7" s={fontSize} color={fg}>
          {title}
        </T>
      </Animated.View>
      {right}
    </Press>
  );
}
