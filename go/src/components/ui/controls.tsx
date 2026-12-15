import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import { EZ } from '../motion';
import { Icon, type IconName } from './icon';
import { Press } from './press';
import { T } from './text';

/**
 * iOS-style switch from the design (`tog()`): 50×30 track, 24px knob, springy slide.
 * Purely visual — wrap the whole row in a Press to toggle (as the design does).
 */
export function Toggle({ on, small }: { on: boolean; small?: boolean }) {
  const { c } = useTheme();
  const w = small ? 48 : 50;
  const h = small ? 28 : 30;
  const k = small ? 22 : 24;
  return (
    <Animated.View
      style={{
        width: w,
        height: h,
        borderRadius: h / 2,
        padding: 3,
        backgroundColor: on ? c.text1 : c.surface3,
        transitionProperty: 'backgroundColor',
        transitionDuration: 250,
      }}>
      <Animated.View
        style={{
          width: k,
          height: k,
          borderRadius: k / 2,
          backgroundColor: on ? c.bg : '#FFFFFF',
          boxShadow: '0px 2px 4px rgba(0,0,0,0.25)',
          transform: [{ translateX: on ? w - k - 6 : 0 }],
          transitionProperty: ['transform', 'backgroundColor'],
          transitionDuration: [320, 250],
          transitionTimingFunction: [EZ.spring, 'ease'],
        }}
      />
    </Animated.View>
  );
}

/** Radio ring (`radio()`): 22 or 24px ring with a springy dot. */
export function Radio({ on, size = 22 }: { on: boolean; size?: 22 | 24 | 20 }) {
  const { c } = useTheme();
  const dot = size === 24 ? 12 : size === 20 ? 9 : 10;
  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: on ? c.text1 : c.lineStrong,
        alignItems: 'center',
        justifyContent: 'center',
        transitionProperty: 'borderColor',
        transitionDuration: 200,
      }}>
      <Animated.View
        style={{
          width: dot,
          height: dot,
          borderRadius: dot / 2,
          backgroundColor: c.text1,
          transform: [{ scale: on ? 1 : 0 }],
          transitionProperty: 'transform',
          transitionDuration: 300,
          transitionTimingFunction: EZ.spring,
        }}
      />
    </Animated.View>
  );
}

/** Square checkbox (share contacts / extras / terms). */
export function Checkbox({ on, size = 26, radius = 9 }: { on: boolean; size?: number; radius?: number }) {
  const { c } = useTheme();
  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        borderWidth: 2,
        borderColor: on ? c.text1 : c.lineStrong,
        backgroundColor: on ? c.text1 : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        transitionProperty: ['backgroundColor', 'borderColor'],
        transitionDuration: 200,
      }}>
      <Animated.View
        style={{
          opacity: on ? 1 : 0,
          transform: [{ scale: on ? 1 : 0 }],
          transitionProperty: ['transform', 'opacity'],
          transitionDuration: 280,
          transitionTimingFunction: EZ.bounce,
        }}>
        <Icon name="check" size={Math.round(size * 0.65)} weight={700} color={c.invInk} />
      </Animated.View>
    </Animated.View>
  );
}

/**
 * Pill chip (`chip()`): selected → --inv / --inv-ink, otherwise --surface-2.
 */
export function Chip({
  label,
  on,
  onPress,
  icon,
  height = 38,
  px = 14,
  fontSize = 13.5,
  radius,
  className,
  style,
  flex,
}: {
  label: string;
  on: boolean;
  onPress?: () => void;
  icon?: IconName;
  height?: number;
  px?: number;
  fontSize?: number;
  radius?: number;
  className?: string;
  style?: StyleProp<ViewStyle>;
  flex?: boolean;
}) {
  const { c } = useTheme();
  const fg = on ? c.invInk : c.text1;
  return (
    <Press
      onPress={onPress}
      haptic="select"
      scale={0.95}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      className={className}
      style={[
        {
          height,
          paddingHorizontal: px,
          borderRadius: radius ?? height / 2,
          backgroundColor: on ? c.inv : c.surface2,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
        },
        flex ? { flex: 1 } : null,
        style,
      ]}>
      {icon ? <Icon name={icon} size={Math.round(fontSize * 1.33)} color={fg} /> : null}
      <T w="b6" s={fontSize} color={fg} numberOfLines={1}>
        {label}
      </T>
    </Press>
  );
}

/**
 * Segmented control on --surface-2 (temperature, music, Delivery/Pickup…).
 * Selected segment uses --inv like the design.
 */
export function Segmented<K extends string>({
  options,
  value,
  onChange,
  height = 42,
  radius = 16,
  pad = 4,
  fontSize = 13,
  fill = true,
  style,
}: {
  options: { k: K; l: string; icon?: IconName }[];
  value: K;
  onChange: (k: K) => void;
  height?: number;
  radius?: number;
  pad?: number;
  fontSize?: number;
  /** Stretch segments to fill the width. */
  fill?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  return (
    <View style={[{ flexDirection: 'row', gap: pad === 4 ? 6 : 4, padding: pad, borderRadius: radius, backgroundColor: c.surface2 }, style]}>
      {options.map((o) => (
        <Chip
          key={o.k}
          label={o.l}
          icon={o.icon}
          on={o.k === value}
          onPress={() => onChange(o.k)}
          height={height}
          radius={radius - pad}
          fontSize={fontSize}
          flex={fill}
          px={12}
        />
      ))}
    </View>
  );
}

/** Small accent tag (`height:20px; background: var(--accent-soft); color: var(--accent-text)`). */
export function Tag({ label, tone = 'soft', style }: { label: string; tone?: 'soft' | 'solid'; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View
      style={[
        {
          alignSelf: 'flex-start',
          height: tone === 'solid' ? 18 : 20,
          paddingHorizontal: 7,
          borderRadius: tone === 'solid' ? 9 : 6,
          backgroundColor: tone === 'solid' ? c.accent : c.accentSoft,
          justifyContent: 'center',
        },
        style,
      ]}>
      <T w="b7" s={tone === 'solid' ? 10 : 10.5} color={tone === 'solid' ? c.accentInk : c.accentText}>
        {label}
      </T>
    </View>
  );
}

/** Round count badge (cart counts, unread counts). */
export function CountBadge({ n, style }: { n: number | string; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View
      style={[
        { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
        style,
      ]}>
      <T w="b7" s={11} color={c.accentInk}>
        {String(n)}
      </T>
    </View>
  );
}

export function Row({ children, gap = 8, style, className }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle>; className?: string }) {
  return (
    <View className={className} style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>
      {children}
    </View>
  );
}

/**
 * Milliy's small accent tag of its Services tiles ("Eco", "New"): `height:18px; padding:0 7px; border-radius:9px; background:var(--accent);
 * font:700 10px/18px`. Put before the picture, so the car is drawn over it.
 */
export function Pill({ label }: { label: string }) {
  const { c } = useTheme();
  return (
    <View style={{ height: 18, paddingHorizontal: 7, borderRadius: 9, backgroundColor: c.accent, justifyContent: 'center' }}>
      <T w="b7" s={10} color={c.accentInk}>
        {label}
      </T>
    </View>
  );
}
