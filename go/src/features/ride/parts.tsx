import type { ReactNode } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { VehicleArt } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Fully transparent version of a hex colour. Gradients fade to this instead of `transparent`
 * (transparent black) so native gradients don't pick up a grey fringe on the way out.
 */
export function clearOf(hex: string) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 'transparent';
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},0)`;
}

/**
 * `filter: drop-shadow(0 4px 6px rgba(0,0,0,.18))` under vehicle artwork. Android uses the native
 * drop-shadow filter. iOS skips it: a content-shaped layer shadow can't be cached and re-rasterises
 * every frame (RN logs a perf advisory per view); the artwork already carries its own ground shadow.
 */
const ART_SHADOW: ViewStyle | null = Platform.OS === 'android' ? { filter: 'drop-shadow(0px 4px 6px rgba(0,0,0,0.18))' } : null;

/** Side-profile art with the design's soft drop shadow. */
export function ShadowArt({ xml, width, height, style }: { xml: string; width: number; height: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ width, height }, ART_SHADOW, style]} pointerEvents="none">
      <VehicleArt xml={xml} width={width} height={height} />
    </View>
  );
}

/**
 * Art frame used by the vehicle list and the finding card: rounded box with a soft radial
 * "floor" glow (`radial-gradient(ellipse 70% 60% at 50% 70%, <glow>, transparent 75%)`).
 */
export function ArtFrame({
  width,
  height,
  radius,
  border,
  glow,
  children,
}: {
  width: number;
  height: number;
  radius: number;
  border: string;
  glow: string;
  children: ReactNode;
}) {
  return (
    <Animated.View
      style={{
        width,
        height,
        borderRadius: radius,
        borderWidth: 1.5,
        borderColor: border,
        backgroundImage: `radial-gradient(ellipse 70% 60% at 50% 70%, ${glow}, ${clearOf(glow)} 75%)`,
        alignItems: 'center',
        justifyContent: 'center',
        transitionProperty: 'borderColor',
        transitionDuration: 220,
      }}>
      {children}
    </Animated.View>
  );
}

/** Phase title block: 700 22px Archivo title + 500 13.5px subtitle. */
export function PhaseTitle({ title, sub, lh, style }: { title: string; sub: string; lh?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ minWidth: 0, gap: 4 }, style]}>
      <T w="d7" s={22} lh={lh} ls={-0.02}>
        {title}
      </T>
      <T w="b5" s={13.5} className="text-text-3">
        {sub}
      </T>
    </View>
  );
}

/** 60×60 --inv countdown tile (arriving / trip). */
export function CountTile({ big, small, warn }: { big: string; small: string; warn?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ width: 60, height: 60, borderRadius: 16, backgroundColor: warn ? c.err : c.inv, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
      {/* a clock ("14:59") is longer than a number of minutes: a little smaller so it fits */}
      <T w="d8" s={big.length > 4 ? 17 : big.length > 3 ? 19 : 22} lh={1} color={warn ? '#FFFFFF' : c.invInk} tnum>
        {big}
      </T>
      <T w="b6" s={11} color={warn ? '#FFFFFF' : c.invInk}>
        {small}
      </T>
    </View>
  );
}

/** 72pt action tile in a 3-column grid (Safety / Share / Cancel…). */
export function ActionTile({ icon, label, color, onPress }: { icon: ReactNode; label: string; color?: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press
      onPress={onPress}
      scale={0.95}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ height: 72, borderRadius: 16, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      {icon}
      <T w="b6" s={12.5} color={color} numberOfLines={1}>
        {label}
      </T>
    </Press>
  );
}

