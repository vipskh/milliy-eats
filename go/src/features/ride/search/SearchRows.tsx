import type { ReactNode } from 'react';
import { View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import type { Place } from '@/data/places';
import { mi } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';

/** Splits a name around the first case-insensitive match of `q` (the design's pre / hit / post). */
export function highlight(name: string, q: string) {
  const i = q ? name.toLowerCase().indexOf(q) : -1;
  return i < 0 ? { pre: name, hit: '', post: '' } : { pre: name.slice(0, i), hit: name.slice(i, i + q.length), post: name.slice(i + q.length) };
}

/** 42pt round icon disc. */
export function IconDisc({ icon, inverted, fill }: { icon: IconName; inverted?: boolean; fill?: boolean }) {
  const { c } = useTheme();
  return (
    <View
      style={{
        width: 42,
        height: 42,
        borderRadius: 21,
        backgroundColor: inverted ? c.inv : c.surface2,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Icon name={icon} size={20} fill={fill} color={inverted ? c.invInk : c.text1} />
    </View>
  );
}

/** Uppercase list section label (`padding:16px 20px 4px`). */
export function SearchSection({ children }: { children: ReactNode }) {
  return (
    <T w="b7" s={12} ls={0.08} upper className="text-text-3" style={{ paddingTop: 16, paddingHorizontal: 20, paddingBottom: 4 }}>
      {children}
    </T>
  );
}

/** Place result row: icon disc, highlighted name, address, distance. */
export function PlaceRow({ place, q, icon, onPress, animate }: { place: Place; q: string; icon?: IconName; onPress: () => void; animate?: boolean }) {
  const { c } = useTheme();
  const h = highlight(place.name, q);
  const row = (
    <Press
      onPress={onPress}
      scale={1}
      activeBg={c.surface2}
      haptic="select"
      accessibilityRole="button"
      accessibilityLabel={`${place.name}, ${place.addr}, ${mi(place.km)}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingVertical: 8, paddingHorizontal: 20 }}>
      <IconDisc icon={icon ?? place.icon} />
      <View style={{ flex: 1, minWidth: 0, gap: 3, paddingVertical: 6 }}>
        <T w="b6" s={15.5} numberOfLines={1}>
          {h.pre}
          {h.hit ? (
            <T w="b7" s={15.5}>
              {h.hit}
            </T>
          ) : null}
          {h.post}
        </T>
        <T w="b5" s={13} className="text-text-3" numberOfLines={1}>
          {place.addr}
        </T>
      </View>
      <T w="b6" s={12.5} className="text-text-3">
        {mi(place.km)}
      </T>
    </Press>
  );
  return animate ? <FadeUp duration={300}>{row}</FadeUp> : row;
}
