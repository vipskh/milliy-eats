import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { EZ } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { RouteDots } from '@/components/ui/list';
import { Initials } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Pickup → drop-off block used by the receipt and trip details:
 * ring / 26px line / square, then two stops (600 15px title, 500 12.5px time).
 */
export function RouteStops({ from, fromSub, to, toSub }: { from: string; fromSub: string; to: string; toSub: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <RouteDots minLine={26} />
      <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
        <Stop title={from} sub={fromSub} />
        <Stop title={to} sub={toSub} />
      </View>
    </View>
  );
}

function Stop({ title, sub }: { title: string; sub: string }) {
  return (
    <View style={{ gap: 2 }}>
      <T w="b6" s={15}>
        {title}
      </T>
      <T w="b5" s={12.5} className="text-text-3">
        {sub}
      </T>
    </View>
  );
}

/** Driver card on --surface-2: 46px initials, 700 15px name, muted sub line. */
export function DriverCard({ ini, title, sub, subSize = 13, style }: { ini: string; title: string; sub: string; subSize?: number; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.surface2 }, style]}>
      <Initials text={ini} size={46} fontSize={15} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T w="b7" s={15} numberOfLines={1}>
          {title}
        </T>
        <T w="b5" s={subSize} className="text-text-3" numberOfLines={1}>
          {sub}
        </T>
      </View>
    </View>
  );
}

/** `border-top: 1px dashed var(--line-strong)` (RN can't dash a single border side). */
export function DashedRule() {
  const { c } = useTheme();
  return (
    <Svg width="100%" height={1}>
      <Line x1="0" y1="0.5" x2="100%" y2="0.5" stroke={c.lineStrong} strokeWidth={1} strokeDasharray="3 3" />
    </Svg>
  );
}

/**
 * The road a trip really took ([lat, lng] GPS points from the taxi server) drawn in the hero map's 72×72 box: kept to x 8-64,
 * y 20-52 (what the cover crop shows), north up, km the same both ways. null when there is not enough of it.
 */
function trackShape(track?: [number, number][]) {
  if (!track || track.length < 2) return null;
  const k = Math.cos((track[0][0] * Math.PI) / 180);
  const pts = track.map(([lat, lng]) => [lng * k, -lat]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min(56 / Math.max(x1 - x0, 1e-9), 32 / Math.max(y1 - y0, 1e-9));
  const at = (p: number[]) => [36 + (p[0] - (x0 + x1) / 2) * scale, 36 + (p[1] - (y0 + y1) / 2) * scale];
  const xy = pts.map(at);
  return { d: 'M' + xy.map((p) => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join(' L'), a: xy[0], b: xy[xy.length - 1] };
}

/** Trip-details hero map: 72×72 grid map scaled to cover (`preserveAspectRatio="xMidYMid slice"`); the trip's real road when it has one. */
export function TripMapHeader({ height = 230, children, track }: { height?: number; children?: ReactNode; track?: [number, number][] }) {
  const { c } = useTheme();
  const real = trackShape(track);
  return (
    <View style={{ height, backgroundColor: c.mapBg, overflow: 'hidden' }}>
      <Svg width="100%" height="100%" viewBox="0 0 72 72" preserveAspectRatio="xMidYMid slice">
        <Path d="M0 18H72M0 46H72M22 0V72M52 0V72M0 32H72M37 0V72" stroke={c.mapRoad} strokeWidth={2.6} fill="none" />
        {real ? (
          <>
            <Path d={real.d} stroke={c.route} strokeWidth={1.6} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            <Circle cx={real.a[0]} cy={real.a[1]} r={2.2} fill={c.route} />
            <Rect x={real.b[0] - 2.2} y={real.b[1] - 2.2} width={4.4} height={4.4} fill={c.route} />
          </>
        ) : (
          <>
            <Path d="M14 58 L22 58 L22 30 L52 30 L52 14 L60 14" stroke={c.route} strokeWidth={1.6} fill="none" strokeLinejoin="round" />
            <Circle cx={14} cy={58} r={2.2} fill={c.route} />
            <Rect x={57.8} y={11.8} width={4.4} height={4.4} fill={c.route} />
          </>
        )}
      </Svg>
      {children}
    </View>
  );
}

/**
 * Five 44px stars. Selected stars fill, darken and grow to 1.14 with a staggered
 * (45ms per star) overshoot — `transition: transform 420ms cubic-bezier(.34,1.8,.64,1)`.
 */
export function RatingStars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
      {[1, 2, 3, 4, 5].map((n) => {
        const on = n <= value;
        return (
          <Press
            key={n}
            onPress={() => onChange(n)}
            scale={0.85}
            haptic="select"
            accessibilityRole="button"
            accessibilityLabel={n === 1 ? '1 star' : `${n} stars`}
            accessibilityState={{ selected: on }}
            style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View
              style={{
                transform: [{ scale: on ? 1.14 : 1 }],
                transitionProperty: 'transform',
                transitionDuration: 420,
                transitionDelay: (n - 1) * 45,
                transitionTimingFunction: EZ.pop,
              }}>
              <Icon name="star" size={44} fill={on} color={on ? c.text1 : c.lineStrong} />
            </Animated.View>
          </Press>
        );
      })}
    </View>
  );
}

/** Square action tile (trip details: Receipt / Get help / Rebook). */
export function ActionTile({ icon, label, onPress, inv }: { icon: IconName; label: string; onPress: () => void; inv?: boolean }) {
  const { c } = useTheme();
  const fg = inv ? c.invInk : c.text1;
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Press
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{ height: 72, borderRadius: 16, backgroundColor: inv ? c.inv : c.surface2, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
        <Icon name={icon} size={24} color={fg} />
        <T w="b6" s={12.5} color={fg}>
          {label}
        </T>
      </Press>
    </View>
  );
}

/** Small --surface-2 pill with a leading icon ("Rebook", "Reorder"). Tappable when `onPress` is set. */
export function PillAction({ icon, label, onPress }: { icon: IconName; label: string; onPress?: () => void }) {
  const { c } = useTheme();
  const style: ViewStyle = { height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: c.surface2, flexDirection: 'row', alignItems: 'center', gap: 4 };
  const body = (
    <>
      <Icon name={icon} size={16} />
      <T w="b6" s={13}>
        {label}
      </T>
    </>
  );
  if (!onPress) return <View style={style}>{body}</View>;
  return (
    <Press onPress={onPress} scale={0.94} accessibilityRole="button" accessibilityLabel={label} style={style}>
      {body}
    </Press>
  );
}
