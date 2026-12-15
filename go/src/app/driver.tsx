import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';

import { FadeUp, kPop } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { Screen, useBottomPad, useTopPad } from '@/components/ui/layout';
import { IconButton } from '@/components/ui/press';
import { Eyebrow, T } from '@/components/ui/text';
import { carLabel, DRIVER } from '@/data/vehicles';
import { taxi, taxiOn } from '@/services/taxi';
import { useRide } from '@/store/ride';
import { useTheme } from '@/theme/ThemeProvider';

/** `animation: k-pop 520ms cubic-bezier(.34,1.6,.64,1) both` on the avatar. */
const AVATAR_POP = cubicBezier(0.34, 1.6, 0.64, 1);

/** The icon of each compliment a passenger can choose (data/misc.ts COMPLIMENTS, the rating screen). */
const TAG_ICON: Record<string, IconName> = {
  'Smooth driving': 'directions_car',
  'Clean car': 'cleaning_services',
  'Great conversation': 'mood',
  'Expert navigation': 'route',
  'Above and beyond': 'star',
};

/** The offline demo's compliments (the taxi shows the driver's real ones). */
const COMPLIMENTS: [IconName, string, string][] = [
  ['mood', 'Great chat', '412'],
  ['cleaning_services', 'Clean car', '388'],
  ['route', 'Expert nav', '297'],
];

/** Assigned driver's public profile. */
export default function DriverProfileScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const top = useTopPad();
  const bottom = useBottomPad(34);
  const veh = useRide((s) => s.veh);
  // the taxi: this driver's real compliments, most chosen first (none yet: the block is not shown)
  const [real, setReal] = useState<[IconName, string, string][] | null>(null);
  useEffect(() => {
    if (!taxiOn || !DRIVER.bid) return;
    void taxi
      .compliments(DRIVER.bid)
      .then((r) => setReal(r.compliments.map((x) => [TAG_ICON[x.tag] ?? 'thumb_up', x.tag, String(x.count)])))
      .catch(() => setReal([]));
  }, []);
  const compliments = taxiOn ? (real ?? []) : COMPLIMENTS;

  const about: { icon: IconName; label: string; fill?: boolean; color?: string }[] = taxiOn
    ? [
        { icon: 'directions_car', label: carLabel(veh) + ' · ' + DRIVER.plate },
        { icon: 'verified_user', label: 'Documents checked by the service', fill: true, color: c.ok },
      ]
    : [
        { icon: 'translate', label: 'Speaks English, Yoruba' },
        { icon: 'location_city', label: 'From Oakland, CA' },
        { icon: 'verified_user', label: 'Background check passed · Sep 2026', fill: true, color: c.ok },
      ];

  return (
    <Screen animate={false} contentStyle={{ paddingTop: 0, paddingHorizontal: 0, paddingBottom: 0, gap: 0 }}>
      <View style={{ paddingTop: top, paddingHorizontal: 20, paddingBottom: 26, backgroundColor: c.surface2, alignItems: 'center', gap: 10 }}>
        <View style={{ position: 'absolute', top, left: 16 }}>
          <IconButton icon="arrow_back" label="Back" variant="bg" iconSize={22} onPress={() => router.back()} />
        </View>
        <Animated.View
          style={{
            marginTop: 30,
            width: 104,
            height: 104,
            borderRadius: 52,
            backgroundColor: c.surface3,
            alignItems: 'center',
            justifyContent: 'center',
            animationName: kPop,
            animationDuration: 520,
            animationTimingFunction: AVATAR_POP,
            animationFillMode: 'both',
          }}>
          {DRIVER.photo ? (
            <Image source={{ uri: DRIVER.photo }} style={{ width: 104, height: 104 }} contentFit="cover" accessibilityLabel={DRIVER.name} />
          ) : (
            <T w="d8" s={34}>
              {DRIVER.ini}
            </T>
          )}
        </Animated.View>
        <T w="d8" s={28} lh={1} ls={-0.02} center>
          {DRIVER.name}
        </T>
        <T w="b5" s={14} center className="text-text-2">
          {carLabel(veh) + ' · ' + DRIVER.plate}
        </T>
        {DRIVER.carPhoto ? <Image source={{ uri: DRIVER.carPhoto }} style={{ width: 220, height: 124, borderRadius: 18, marginTop: 6 }} contentFit="cover" accessibilityLabel="Car" /> : null}
      </View>

      <FadeUp dy={28} delay={120} duration={560} style={{ paddingTop: 18, paddingHorizontal: 20, paddingBottom: bottom, gap: 14 }}>
        <View style={{ flexDirection: 'row', borderRadius: 16, borderWidth: 1, borderColor: c.line }}>
          <Stat value={DRIVER.rating} label="Rating" star divider />
          <Stat value={taxiOn ? DRIVER.tripsN : '3,214'} label="Trips" divider />
          <Stat value={taxiOn ? DRIVER.since : '5 yrs'} label={taxiOn ? 'With us' : 'Driving'} />
        </View>

        {compliments.length ? <Eyebrow style={{ marginTop: 8 }}>Top compliments</Eyebrow> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {compliments.map(([icon, label, n]) => (
            <View
              key={label}
              style={{ flex: 1, minWidth: 0, paddingVertical: 14, paddingHorizontal: 8, borderRadius: 16, backgroundColor: c.surface2, alignItems: 'center', gap: 6 }}>
              <Icon name={icon} size={28} />
              <T w="b6" s={12} center numberOfLines={1}>
                {label}
              </T>
              <T w="b7" s={13}>
                {n}
              </T>
            </View>
          ))}
        </View>

        <Eyebrow style={{ marginTop: 8 }}>About</Eyebrow>
        {about.map((a) => (
          <View key={a.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 54, borderBottomWidth: 1, borderBottomColor: c.line }}>
            <Icon name={a.icon} size={22} fill={a.fill} color={a.color} />
            <T w="b6" s={15} style={{ flex: 1 }}>
              {a.label}
            </T>
          </View>
        ))}
      </FadeUp>
    </Screen>
  );
}

/** Stat cell: 800 19px value over a 500 11.5px label, hairline divider on the right. */
function Stat({ value, label, star, divider }: { value: string; label: string; star?: boolean; divider?: boolean }) {
  const { c } = useTheme();
  return (
    <View
      style={[
        { flex: 1, minWidth: 0, paddingVertical: 14, paddingHorizontal: 10, alignItems: 'center', gap: 2 },
        divider ? { borderRightWidth: 1, borderRightColor: c.line } : null,
      ]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
        <T w="d8" s={19}>
          {value}
        </T>
        {star ? <Icon name="star" size={16} fill /> : null}
      </View>
      <T w="b5" s={11.5} className="text-text-3">
        {label}
      </T>
    </View>
  );
}
