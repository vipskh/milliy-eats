import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

/**
 * Top-down white car from the splash / welcome (viewBox 40×22, nose to the right).
 * `detail` adds the roof panel and tail lights of the larger splash car.
 */
export function TopCar({
  width,
  height,
  accent,
  detail,
}: {
  width: number;
  height: number;
  accent: string;
  detail?: boolean;
}) {
  return (
    <Svg width={width} height={height} viewBox="0 0 40 22">
      <Rect x={1} y={1} width={38} height={20} rx={7} fill="#FFFFFF" />
      <Rect x={23} y={3.5} width={7.5} height={15} rx={2.5} fill="#2A2F35" />
      <Rect x={6} y={4.5} width={5} height={13} rx={2} fill="#2A2F35" />
      {detail ? <Rect x={12.5} y={4} width={9} height={14} rx={2} fill="#E9E9E9" /> : null}
      <Rect x={36.4} y={3} width={2} height={4} rx={1} fill={accent} />
      <Rect x={36.4} y={15} width={2} height={4} rx={1} fill={accent} />
      {detail ? (
        <>
          <Rect x={1.4} y={3.5} width={1.6} height={3.5} rx={0.8} fill="#FF4D4D" />
          <Rect x={1.4} y={15} width={1.6} height={3.5} rx={0.8} fill="#FF4D4D" />
        </>
      ) : null}
    </Svg>
  );
}

/**
 * Drop shadow under a {@link TopCar} body (`filter: drop-shadow(...)`). The body is a rounded
 * rect, so an outer box-shadow on a matching transparent box reproduces it on both platforms.
 */
export function CarShadow({ width, height, shadow }: { width: number; height: number; shadow: string }) {
  // Same fit as the SVG's default `xMidYMid meet` for a 40×22 viewBox.
  const k = Math.min(width / 40, height / 22);
  const ox = (width - 40 * k) / 2;
  const oy = (height - 22 * k) / 2;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: ox + k,
        top: oy + k,
        width: 38 * k,
        height: 20 * k,
        borderRadius: 7 * k,
        boxShadow: shadow,
      }}
    />
  );
}

/**
 * Dark glass surface of the welcome screen: `background: rgba(255,255,255,.08);
 * backdrop-filter: blur(18px) saturate(1.6); border: 1px solid rgba(255,255,255,.14);
 * box-shadow: inset 0 1px 0 rgba(255,255,255,.12), 0 20px 40px rgba(0,0,0,.45)`.
 * Layout styles (size, padding, flex) go in `style`.
 */
export function Glass({
  radius,
  style,
  children,
}: {
  radius: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  return (
    <View style={{ borderRadius: radius, boxShadow: '0px 20px 40px rgba(0,0,0,0.45)' }}>
      <View
        style={[
          { borderRadius: radius, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
          style,
        ]}>
        <BlurView intensity={36} tint="dark" style={StyleSheet.absoluteFill} />
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: radius - 1,
              backgroundColor: 'rgba(255,255,255,0.08)',
              boxShadow: 'inset 0px 1px 0px rgba(255,255,255,0.12)',
            },
          ]}
        />
        {children}
      </View>
    </View>
  );
}
