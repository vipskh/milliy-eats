import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';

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
