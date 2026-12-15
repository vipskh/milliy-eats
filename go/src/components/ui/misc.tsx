import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle, Path, Rect, SvgXml } from 'react-native-svg';

import { payMark, type PayMethod } from '@/data/payments';
import { useAvatar } from '@/store/app';
import { useTheme } from '@/theme/ThemeProvider';
import { T } from './text';

/** The rider's avatar (photo or colour + initials), shared across Home, Account, Edit profile… */
export function UserAvatar({ size, ring, style }: { size: number; ring?: 'accent' | 'inv'; style?: StyleProp<ViewStyle> }) {
  const av = useAvatar();
  const { c } = useTheme();
  const ringStyle: ViewStyle | null =
    ring === 'accent'
      ? { boxShadow: `0px 0px 0px ${size > 90 ? 4 : 3}px ${size > 90 ? c.bg : c.inv}, 0px 0px 0px ${size > 90 ? 6 : 5}px ${c.accent}` }
      : null;
  return (
    <Animated.View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: av.bg,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          transitionProperty: 'backgroundColor',
          transitionDuration: 300,
        },
        ringStyle,
        style,
      ]}>
      {av.uri ? (
        <Image source={{ uri: av.uri }} style={{ position: 'absolute', inset: 0 }} contentFit="cover" transition={200} />
      ) : (
        <T w="d8" s={Math.round(size * 0.34)} color="#000000">
          {av.initials}
        </T>
      )}
    </Animated.View>
  );
}

/** Initials disc (drivers, contacts): `background: var(--surface-3)`, Archivo 700. */
export function Initials({ text, size = 46, bg, color, fontSize, style, uri }: { text: string; size?: number; bg?: string; color?: string; fontSize?: number; style?: StyleProp<ViewStyle>; uri?: string }) {
  const { c } = useTheme();
  // a picture, when there is one, instead of the letters
  if (uri) return <Image source={{ uri }} style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg ?? c.surface3 }, style as never]} contentFit="cover" accessibilityLabel={text} />;
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg ?? c.surface3, alignItems: 'center', justifyContent: 'center' }, style]}>
      <T w="d7" s={fontSize ?? Math.round(size * 0.33)} color={color}>
        {text}
      </T>
    </View>
  );
}

/** Thin progress bar. `pct` 0..100. Width animates linearly over 1s like the design. */
export function ProgressBar({ pct, height = 4, color, track, duration = 1000 }: { pct: number; height?: number; color?: string; track?: string; duration?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: track ?? c.surface3, overflow: 'hidden' }}>
      <Animated.View
        style={{
          height: '100%',
          width: `${Math.max(0, Math.min(100, pct))}%`,
          backgroundColor: color ?? c.accent,
          borderRadius: height / 2,
          transitionProperty: 'width',
          transitionDuration: duration,
          transitionTimingFunction: 'linear',
        }}
      />
    </View>
  );
}

/** Payment brand tile (VISA / MC / PAY / MILLIY / CASH…). */
export function PayTile({ method, width = 46, height = 32, radius = 8 }: { method: PayMethod; width?: number; height?: number; radius?: number }) {
  const { c } = useTheme();
  const m = payMark(method);
  const resolve = (v: string) => (v === 'accent' ? c.accent : v === 'accentInk' ? c.accentInk : v === 'ok' ? c.ok : v);
  return (
    <View style={{ width, height, borderRadius: radius, backgroundColor: resolve(m.bg), alignItems: 'center', justifyContent: 'center' }}>
      <T w="d8" s={10.5} ls={0.06} color={resolve(m.fg)}>
        {m.mark}
      </T>
    </View>
  );
}

/** Dashed "add" tile used as the leading element of "Add payment method" rows. */
export function AddTile({ width = 46, height = 32, radius = 8, children }: { width?: number; height?: number; radius?: number; children: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ width, height, borderRadius: radius, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </View>
  );
}

/** Side-profile vehicle artwork from `vArt()`. */
export function VehicleArt({ xml, width, height, style }: { xml: string; width: number; height: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ width, height }, style]} pointerEvents="none">
      <SvgXml xml={xml} width={width} height={height} preserveAspectRatio="xMidYMid meet" />
    </View>
  );
}

/**
 * Tiny route thumbnail (activity list, help, share preview): grid roads + black route,
 * circle start, square end. viewBox 0 0 72 72.
 */
export function MiniRouteMap({ size = 72, radius = 14, rider, roadWidth = 5, routeWidth = 3, ends = true, style }: { size?: number; radius?: number; rider?: boolean; roadWidth?: number; routeWidth?: number; ends?: boolean; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View style={[{ width: size, height: size, borderRadius: radius, overflow: 'hidden', backgroundColor: c.mapBg }, style]}>
      <Svg width={size} height={size} viewBox="0 0 72 72">
        <Path d="M0 18H72M0 46H72M22 0V72M52 0V72" stroke={c.mapRoad} strokeWidth={roadWidth} fill="none" />
        <Path d="M14 58 L22 58 L22 30 L52 30 L52 14 L60 14" stroke={c.route} strokeWidth={routeWidth} fill="none" strokeLinejoin="round" />
        {ends ? (
          <>
            <Circle cx={14} cy={58} r={4} fill={c.route} />
            <Rect x={56} y={10} width={8} height={8} fill={c.route} />
          </>
        ) : null}
        {rider ? <Circle cx={22} cy={40} r={5} fill={c.accent} stroke={c.route} strokeWidth={1.5} /> : null}
      </Svg>
    </View>
  );
}

/**
 * Dark hero card with the accent circle peeking from a corner — used by Account, Wallet,
 * Promotions referral, Family, Schedule sheet, Add card.
 */
export function HeroCard({ children, style, circle = { right: -46, top: -54, size: 110 }, padding = 20, radius = 26 }: { children: ReactNode; style?: StyleProp<ViewStyle>; circle?: { right?: number; top?: number; left?: number; bottom?: number; size: number; opacity?: number } | null; padding?: number; radius?: number }) {
  const { c } = useTheme();
  return (
    <View style={[{ padding, borderRadius: radius, backgroundColor: c.inv, overflow: 'hidden' }, style]}>
      {circle ? (
        <View
          style={{
            position: 'absolute',
            right: circle.right,
            top: circle.top,
            left: circle.left,
            bottom: circle.bottom,
            width: circle.size,
            height: circle.size,
            borderRadius: circle.size / 2,
            backgroundColor: c.accent,
            opacity: circle.opacity ?? 1,
          }}
        />
      ) : null}
      {children}
    </View>
  );
}

/** Square icon tile (e.g. 48px accent tile in sheet headers). */
export function Tile({ size = 38, radius, bg, children, style }: { size?: number; radius?: number; bg?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View style={[{ width: size, height: size, borderRadius: radius ?? Math.round(size / 3.1), backgroundColor: bg ?? c.bg, alignItems: 'center', justifyContent: 'center' }, style]}>
      {children}
    </View>
  );
}

/** Milliy wordmark with the accent dot. */
export function Wordmark({ size = 18, color, dotOffset }: { size?: number; color?: string; dotOffset?: number }) {
  const { c } = useTheme();
  const dot = Math.max(5, Math.round(size / 3.2));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: Math.round(size / 4.5) }}>
      <T w="d8" s={size} ls={-0.03} color={color} style={{ lineHeight: size * 1.05 }}>
        Milliy
      </T>
      <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: c.accent, marginBottom: dotOffset ?? Math.round(size * 0.14) }} />
    </View>
  );
}
