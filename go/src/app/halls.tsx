import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';

import { Tag } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { busyIn, fmtRange, useHallData, useHallPick } from '@/data/halls';
import { money } from '@/lib/format';
import { openSheet, type SheetKey } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** A filter chip: its value when set (with a cross to clear it), its name when not. */
export function FilterChip({ icon, label, value, sheet, onClear }: { icon: IconName; label: string; value: string | null; sheet: SheetKey; onClear: () => void }) {
  const { c } = useTheme();
  return (
    <Press
      onPress={() => {
        // the list's calendar: not one place's (only a day every hall is taken on is crossed out)
        if (sheet === 'hallDate') useHallPick.getState().setPlace(null);
        openSheet(sheet);
      }}
      scale={0.96}
      haptic="select"
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ height: 40, paddingLeft: 12, paddingRight: value ? 6 : 12, borderRadius: 20, backgroundColor: value ? c.inv : c.surface2, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
      <Icon name={icon} size={18} fill color={value ? c.invInk : c.text1} />
      <T w="b6" s={13.5} color={value ? c.invInk : c.text1} numberOfLines={1}>
        {value ?? label}
      </T>
      {value ? (
        <Press onPress={onClear} scale={0.9} accessibilityRole="button" accessibilityLabel="Clear" style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="close" size={16} color={c.invInk} />
        </Press>
      ) : (
        <Icon name="expand_more" size={18} />
      )}
    </Press>
  );
}

/** While the list comes: grey cards of the same shape (not "nothing found"). */
export function CardsLoading() {
  const { c } = useTheme();
  return (
    <View style={{ gap: 14, paddingHorizontal: 20 }} accessibilityLabel="Loading">
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ borderRadius: 22, backgroundColor: c.surface2, overflow: 'hidden', opacity: 1 - i * 0.25 }}>
          <View style={{ height: 150, backgroundColor: c.surface3 }} />
          <View style={{ padding: 16, gap: 8 }}>
            <View style={{ width: '55%', height: 18, borderRadius: 6, backgroundColor: c.surface3 }} />
            <View style={{ width: '35%', height: 12, borderRadius: 6, backgroundColor: c.surface3 }} />
            <View style={{ width: '30%', height: 16, borderRadius: 6, backgroundColor: c.surface3 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

/**
 * Wedding halls: a row of chips on top (the day, the guests, the district) and the halls under it. Picking the day leaves only the halls that
 * are free that day (like picking a flight date); with nothing picked all halls are listed.
 */
export default function HallsScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const halls = useHallData((s) => s.halls);
  const loaded = useHallData((s) => s.loaded);
  useEffect(() => {
    void useHallData.getState().load();
  }, []);
  const from = useHallPick((s) => s.from);
  const to = useHallPick((s) => s.to);
  const guests = useHallPick((s) => s.guests);
  const district = useHallPick((s) => s.district);
  const list = halls.filter((h) => (!from || !busyIn(h, from, to ?? from)) && (!guests || h.capacity >= guests) && (!district || h.district === district)).sort((a, b) => Number(b.top) - Number(a.top));

  return (
    <Screen
      header={<ScreenHeader title="Wedding halls" right={<IconButton icon="event" label="My hall bookings" iconSize={21} onPress={() => router.push('/hall-bookings' as never)} />} />}
      animate={false}
      contentStyle={{ gap: 14, paddingHorizontal: 0 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }} style={{ flexGrow: 0 }}>
        <FilterChip icon="event" label="Day" value={from ? fmtRange(from, to) : null} sheet="hallDate" onClear={() => useHallPick.getState().setRange(null, null)} />
        <FilterChip icon="groups" label="Guests" value={guests ? String(guests) + '+' : null} sheet="hallGuests" onClear={() => useHallPick.getState().setGuests(0)} />
        <FilterChip icon="location_on" label="District" value={district || null} sheet="hallDistrict" onClear={() => useHallPick.getState().setDistrict('')} />
      </ScrollView>

      {!loaded ? <CardsLoading /> : null}

      {loaded && list.length === 0 ? (
        <View style={{ alignItems: 'center', gap: 10, paddingTop: 50, paddingHorizontal: 30 }}>
          <Icon name="event_busy" size={44} weight={300} color={c.text3} />
          <T w="b5" s={14.5} lh={1.5} className="text-text-3" center>
            No free halls for this. Try another day.
          </T>
        </View>
      ) : null}

      <View style={{ gap: 14, paddingHorizontal: 20 }}>
        {list.map((h) => (
          <View key={h.id}>
            <Press
              onPress={() => router.push({ pathname: '/hall', params: { id: h.id } } as never)}
              scale={0.98}
              accessibilityRole="button"
              accessibilityLabel={`${h.name}, ${money(h.price)}`}
              style={{ borderRadius: 22, backgroundColor: c.surface2, overflow: 'hidden' }}>
              <View style={{ height: 150, backgroundColor: h.tint, alignItems: 'center', justifyContent: 'center' }}>
                {h.photos[0] ? (
                  <Image source={{ uri: h.photos[0] }} contentFit="cover" transition={200} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
                ) : (
                  <Icon name={h.icon} size={64} weight={300} color="rgba(0,0,0,0.25)" />
                )}
                {h.top ? <Tag label="Top" tone="solid" style={{ position: 'absolute', top: 12, left: 12 }} /> : null}
                {/* how many pictures there are, and that it is free on the day picked (the list only has the free ones then) */}
                {h.photos.length > 1 ? (
                  <View style={{ position: 'absolute', right: 12, bottom: 12, height: 26, paddingHorizontal: 9, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.55)', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Icon name="image" size={14} color="#fff" />
                    <T w="b7" s={12} color="#fff" tnum>
                      {String(h.photos.length)}
                    </T>
                  </View>
                ) : null}
                {from ? <Tag label={'Free on ' + fmtRange(from, to)} style={{ position: 'absolute', left: 12, bottom: 12 }} /> : null}
              </View>
              <View style={{ padding: 16, gap: 4 }}>
                <T w="d8" s={19} ls={-0.02}>
                  {h.name}
                </T>
                <T w="b5" s={13.5} className="text-text-3">
                  {h.district + ' · ' + h.capacity + ' guests'}
                </T>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, paddingTop: 6 }}>
                  <T w="d8" s={17} tnum>
                    {money(h.price)}
                  </T>
                  <T w="b5" s={13} className="text-text-3">
                    per event
                  </T>
                </View>
              </View>
            </Press>
          </View>
        ))}
      </View>
    </Screen>
  );
}
