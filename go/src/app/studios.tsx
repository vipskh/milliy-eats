import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';

import { Chip, Segmented, Tag } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { busyIn, fmtRange, useHallPick } from '@/data/halls';
import { STUDIO_CATS, subsLabel, useStudioData, useStudioPick } from '@/data/studios';
import { money } from '@/lib/format';
import { CardsLoading, FilterChip } from './halls';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Studio, built like the halls list: the group on top (photo and video / wedding services), what kind under it, the day and the district
 * (the same as the halls': the wedding's day picked once filters both), and the studios free that day.
 */
export default function StudiosScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const studios = useStudioData((s) => s.studios);
  const loaded = useStudioData((s) => s.loaded);
  useEffect(() => {
    void useStudioData.getState().load();
  }, []);
  const cat = useStudioPick((s) => s.cat);
  const sub = useStudioPick((s) => s.sub);
  const from = useHallPick((s) => s.from);
  const district = useHallPick((s) => s.district);
  const group = STUDIO_CATS.find((g) => g.id === cat) ?? STUDIO_CATS[0];
  const list = studios
    .filter((h) => h.category === cat && (!sub || h.subcats.includes(sub)) && (!from || !busyIn(h, from, from)) && (!district || h.district === district))
    .sort((a, b) => Number(b.top) - Number(a.top));

  return (
    <Screen
      header={<ScreenHeader title="Studio" right={<IconButton icon="event" label="My bookings" iconSize={21} onPress={() => router.push('/hall-bookings' as never)} />} />}
      animate={false}
      contentStyle={{ gap: 14, paddingHorizontal: 0 }}>
      <View style={{ paddingHorizontal: 20 }}>
        <Segmented options={STUDIO_CATS.map((g) => ({ k: g.id, l: g.label, icon: g.icon }))} value={cat} onChange={(k) => useStudioPick.getState().setCat(k)} />
      </View>

      {/* one row under the group: the day and the district, then what kind (it was two rows) */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20, alignItems: 'center' }} style={{ flexGrow: 0 }}>
        <FilterChip icon="event" label="Day" value={from ? fmtRange(from, from) : null} sheet="hallDate" onClear={() => useHallPick.getState().setRange(null, null)} />
        <FilterChip icon="location_on" label="District" value={district || null} sheet="hallDistrict" onClear={() => useHallPick.getState().setDistrict('')} />
        <View style={{ width: 1, height: 24, backgroundColor: c.line }} />
        <Chip label="All" on={!sub} onPress={() => useStudioPick.getState().setSub('')} />
        {group.subs.map((s) => (
          <Chip key={s.id} label={s.label} on={sub === s.id} onPress={() => useStudioPick.getState().setSub(sub === s.id ? '' : s.id)} />
        ))}
      </ScrollView>

      {!loaded ? <CardsLoading /> : null}

      {loaded && list.length === 0 ? (
        <View style={{ alignItems: 'center', gap: 10, paddingTop: 50, paddingHorizontal: 30 }}>
          <Icon name="event_busy" size={44} weight={300} color={c.text3} />
          <T w="b5" s={14.5} lh={1.5} className="text-text-3" center>
            Nobody free for this yet. Try another day.
          </T>
        </View>
      ) : null}

      <View style={{ gap: 14, paddingHorizontal: 20 }}>
        {list.map((h) => (
          <View key={h.id}>
            <Press
              onPress={() => router.push({ pathname: '/studio', params: { id: h.id } } as never)}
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
                {from ? <Tag label={'Free on ' + fmtRange(from, from)} style={{ position: 'absolute', left: 12, bottom: 12 }} /> : null}
              </View>
              <View style={{ padding: 16, gap: 4 }}>
                <T w="d8" s={19} ls={-0.02}>
                  {h.name}
                </T>
                <T w="b5" s={13.5} className="text-text-3">
                  {subsLabel(h.subcats) + ' · ' + h.district}
                </T>
                <T w="d8" s={17} tnum style={{ paddingTop: 6 }}>
                  {'from ' + money(h.price)}
                </T>
              </View>
            </Press>
          </View>
        ))}
      </View>
    </Screen>
  );
}
