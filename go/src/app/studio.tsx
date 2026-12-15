import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, useWindowDimensions, View } from 'react-native';

import { Radio, Tag } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { BottomBar, Screen, useTopPad } from '@/components/ui/layout';
import { ListGroup, ListRow } from '@/components/ui/list';
import { Button, IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { fmtDay, useHallPick } from '@/data/halls';
import { STUDIO_CATS, subLabel, useStudioData, useStudioPick } from '@/data/studios';
import { GLASS_AFTER, GlassHeader, mapUrl } from '@/features/halls/GlassHeader';
import { money } from '@/lib/format';
import { useRide } from '@/store/ride';
import { openSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * One studio, built like the hall page (Milliy's restaurant page): the pictures on top, the information on a rounded sheet, and its price
 * list as the restaurant's menu rows (the service picked is the one booked); the day and "Book" in the bottom bar.
 */
const HERO_H = 270;

export default function StudioScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const btnTop = useTopPad();
  // the picture: Milliy's restaurant hero height; the glass header comes in once it has scrolled away
  const { width: winW } = useWindowDimensions();
  const heroH = HERO_H;
  const [scrolled, setScrolled] = useState(false);
  const [page, setPage] = useState(0);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const studios = useStudioData((s) => s.studios);
  // the day to book this studio: the one picked on its calendar, else the list's filter's (the filter stays as it was)
  const from = useHallPick((s) => s.bookFrom ?? s.from);
  const h = studios.find((x) => x.id === id) ?? studios[0];
  useEffect(() => {
    useHallPick.getState().setBook(null, null);
  }, [id]);
  const [item, setItem] = useState<string>('');
  const chosen = h?.priceList.find((x) => x.name === item);

  const specs: [IconName, string, string][] = h
    ? [
        [STUDIO_CATS.find((g) => g.id === h.category)?.icon ?? 'photo_camera', subLabel(h.subcats[0] ?? h.subcat), 'Service'],
        ['payments', money(h.price), 'From'],
        ['schedule', h.hours || '—', 'Open'],
      ]
    : [];

  const taxi = () => {
    if (!h) return;
    useRide.getState().pickDest({ id: 'studio-' + h.id, name: h.name, addr: h.address, km: 5, icon: 'location_on', lat: h.lat, lng: h.lng });
    if (router.canDismiss()) router.dismissAll();
    router.navigate('/(tabs)');
  };

  const book = () => {
    if (!h) return;
    if (!item) return toast('Choose a service', 'Tap one in the price list', 'list');
    // the day first (the calendar shows the halls' and studios' taken days alike); then the request
    if (!from) {
      // the day first: the calendar of this studio (its taken days crossed out), then straight on to the request
      useStudioPick.getState().pick(h.id, item);
      useHallPick.getState().setPlace({ section: 'studio', id: h.id });
      return openSheet('hallDate');
    }
    useHallPick.getState().setBook(from, from);
    useStudioPick.getState().pick(h.id, item);
    openSheet('studioRequest');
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
                  {money(chosen ? chosen.price : h.price)}
                </T>
                <T w="b5" s={12} className="text-text-3">
                  {from ? fmtDay(from) : 'Pick a day'}
                </T>
              </View>
              <View style={{ flex: 1 }}>
                <Button title={from ? 'Book' : 'Pick a day'} onPress={book} dim={!item} />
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
            <Icon name={h?.icon ?? 'photo_camera'} size={120} weight={300} color="rgba(0,0,0,0.25)" />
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

            {/* the price list, as the restaurant's menu: the service tapped is the one booked */}
            <View>
              <T w="d8" s={20} ls={-0.01} style={{ paddingBottom: 4 }}>
                Prices
              </T>
              {h.priceList.map((p) => (
                <Press
                  key={p.name}
                  onPress={() => setItem(p.name)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: item === p.name }}
                  accessibilityLabel={p.name + ', ' + money(p.price)}
                  scale={0.99}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: c.line }}>
                  <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                    <T w="b7" s={15.5}>
                      {p.name}
                    </T>
                    <T w="b6" s={14.5}>
                      {money(p.price)}
                    </T>
                  </View>
                  <Radio on={item === p.name} />
                </Press>
              ))}
            </View>

            {h.about ? (
              <T w="b5" s={15} lh={1.55} className="text-text-2">
                {h.about}
              </T>
            ) : null}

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
