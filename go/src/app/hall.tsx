import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, useWindowDimensions, View } from 'react-native';

import { Tag } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { BottomBar, Screen, useTopPad } from '@/components/ui/layout';
import { ListGroup, ListRow } from '@/components/ui/list';
import { Button, IconButton } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { fmtRange, HALL_SERVICE, useHallData, useHallPick } from '@/data/halls';
import { GLASS_AFTER, GlassHeader, mapUrl } from '@/features/halls/GlassHeader';
import { money } from '@/lib/format';
import { useRide } from '@/store/ride';
import { openSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * One hall, built like Milliy's restaurant page: the picture at the very top (under the status bar) with the back button on it, the
 * information on a rounded sheet over its lower edge, the price and "Book" in the bottom bar.
 */
const HERO_H = 270;

export default function HallScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const btnTop = useTopPad();
  // the picture: Milliy's restaurant hero height; the glass header comes in once it has scrolled away
  const { width: winW } = useWindowDimensions();
  const heroH = HERO_H;
  const [scrolled, setScrolled] = useState(false);
  const [page, setPage] = useState(0);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const halls = useHallData((s) => s.halls);
  // the days to book this hall: the ones picked on its calendar, else the list's filter's (the filter stays as it was)
  const from = useHallPick((s) => s.bookFrom ?? s.from);
  const to = useHallPick((s) => (s.bookFrom ? s.bookTo : s.to));
  const h = halls.find((x) => x.id === id) ?? halls[0];
  useEffect(() => {
    useHallPick.getState().setBook(null, null);
  }, [id]);

  const specs: [IconName, string, string][] = h
    ? [
        ['groups', String(h.capacity), 'Guests up to'],
        ['payments', money(h.price), 'Per event'],
        ['schedule', h.hours, 'Open'],
      ]
    : [];

  const taxi = () => {
    if (!h) return;
    // a ride to the hall: the destination is filled in
    useRide.getState().pickDest({ id: 'hall-' + h.id, name: h.name, addr: h.address, km: 5, icon: 'location_on', lat: h.lat, lng: h.lng });
    if (router.canDismiss()) router.dismissAll();
    router.navigate('/(tabs)');
  };

  return (
    <Screen
      scroll={false}
      animate={false}
      statusBar="light"
      footer={
        h ? (
          <BottomBar>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View style={{ gap: 2 }}>
                <T w="d8" s={19} tnum>
                  {money(h.price)}
                </T>
                {from ? (
                  <T w="b5" s={12} className="text-text-3">
                    {fmtRange(from, to)}
                  </T>
                ) : null}
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title={from ? 'Book' : 'Pick a day'}
                  onPress={() => {
                    // the day first, as on the studio page (the calendar shows the hall's taken days); then the request
                    if (!from) {
                      toast('Pick a day', 'The free days are shown in the calendar', 'event');
                      useHallPick.getState().setPlace({ section: 'hall', id: h.id });
                      return openSheet('hallDate');
                    }
                    useHallPick.getState().setBook(from, to);
                    useHallPick.getState().pick(h.id);
                    openSheet('hallRequest');
                  }}
                />
              </View>
            </View>
          </BottomBar>
        ) : undefined
      }>
      <ScrollView
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const past = e.nativeEvent.contentOffset.y > GLASS_AFTER;
          if (past !== scrolled) setScrolled(past);
        }}
        contentContainerStyle={{ paddingBottom: 24 }}
        style={{ flex: 1, backgroundColor: c.bg }}>
        <View style={{ height: heroH, backgroundColor: h?.tint ?? c.surface2, alignItems: 'center', justifyContent: 'center' }}>
          {h && h.photos.length ? (
            // the hall's pictures, one screen wide each, swiped sideways
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, winW)))}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
              {h.photos.map((p) => (
                <Image key={p} source={{ uri: p }} contentFit="cover" transition={200} style={{ width: winW, height: heroH }} />
              ))}
            </ScrollView>
          ) : (
            <Icon name={h?.icon ?? 'groups'} size={120} weight={300} color="rgba(0,0,0,0.25)" />
          )}
          {h && h.photos.length > 1 ? <Tag label={page + 1 + ' / ' + h.photos.length} tone="solid" style={{ position: 'absolute', right: 16, bottom: 40 }} /> : null}
        </View>

        <View style={{ position: 'absolute', top: btnTop, left: 16 }}>
          <IconButton icon="arrow_back" label="Back" variant="bg" size={44} iconSize={22} onPress={() => router.back()} />
        </View>

        {h ? (
          <View style={{ marginTop: -28, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: c.bg, padding: 20, gap: 16 }}>
            <View style={{ gap: 4 }}>
              <T w="d8" s={28} lh={1.05} ls={-0.03}>
                {h.name}
              </T>
              <T w="b5" s={14.5} className="text-text-3">
                {h.district}
              </T>
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              {specs.map(([icon, value, label]) => (
                <View key={label} style={{ flex: 1, paddingVertical: 14, paddingHorizontal: 6, borderRadius: 16, backgroundColor: c.surface2, alignItems: 'center', gap: 4 }}>
                  <Icon name={icon} size={20} />
                  <T w="d8" s={14.5} tnum center numberOfLines={1}>
                    {value}
                  </T>
                  <T w="b5" s={11} className="text-text-3">
                    {label}
                  </T>
                </View>
              ))}
            </View>

            {h.services.length ? (
              <View style={{ gap: 10 }}>
                <T w="d7" s={17}>
                  What the price includes
                </T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {h.services.map((s) => (
                    // a listed service by its id, or the owner's own words as he wrote them
                    <Tag key={s} label={HALL_SERVICE[s] ?? s} />
                  ))}
                </View>
              </View>
            ) : null}

            <T w="b5" s={15} lh={1.55} className="text-text-2">
              {h.about}
            </T>

            {/* where it is: the address, the landmark, and the place on Yandex Maps */}
            <ListGroup>
              <ListRow icon="map" title={h.address || h.district} sub={h.landmark || 'Open in Maps'} onPress={() => void Linking.openURL(mapUrl(h.lat, h.lng))} />
            </ListGroup>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Button title="Call" variant="secondary" icon="call" onPress={() => Linking.openURL('tel:+' + h.phone)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title="Take a taxi there" variant="secondary" icon="directions_car" onPress={taxi} />
              </View>
            </View>

          </View>
        ) : null}
      </ScrollView>
      <GlassHeader title={h?.name ?? ''} visible={scrolled} />
    </Screen>
  );
}
