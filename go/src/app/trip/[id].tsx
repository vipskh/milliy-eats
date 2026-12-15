import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { taxi, taxiOn } from '@/services/taxi';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { KV } from '@/components/ui/list';
import { Screen, useBottomPad, useTopPad } from '@/components/ui/layout';
import { IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { ActionTile, DriverCard, RouteStops, TripMapHeader } from '@/features/trip/parts';
import { fareLines, rebookTrip, useTrip } from '@/features/trip/trip';
import { mi, money } from '@/lib/format';
import { useRide } from '@/store/ride';
import { useTheme } from '@/theme/ThemeProvider';
import { mapkitOn } from '@/features/ride/map/YandexMap';
import type { P } from '@/features/ride/map/MapKitMap';

// Yandex MapKit's live map in a native build (zoom, drag); Expo Go keeps the drawn one
const TripMapView: typeof import('@/features/trip/TripMap').TripMap | null = mapkitOn
  ? (require('@/features/trip/TripMap') as typeof import('@/features/trip/TripMap')).TripMap
  : null;

/** How many days after a trip a lost item can be reported (the server's src/inbox.js LOST_DAYS). */
const LOST_DAYS = 7;

/** Past trip details: map, driver, route, fare breakdown, lost item, receipt / help / rebook. */
export default function TripDetailScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const top = useTopPad();
  const bottom = useBottomPad(34);
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTrip(id, 'first');
  // a trip of the taxi server ('b<id>'): the road it really took, from its booking
  const [track, setTrack] = useState<[number, number][] | undefined>();
  const [ends, setEnds] = useState<{ from: P | null; to: P | null }>({ from: null, to: null });
  useEffect(() => {
    if (!taxiOn || !/^b\d+$/.test(t.id)) return;
    let on = true;
    taxi
      .get(Number(t.id.slice(1)))
      .then((r) => {
        if (!on) return;
        setTrack(r.booking.meter.track);
        const bk = r.booking;
        setEnds({ from: bk.from ? { lat: bk.from.lat, lon: bk.from.lng } : null, to: bk.to ? { lat: bk.to.lat, lon: bk.to.lng } : null });
      })
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [t.id]);
  // a lost item: only the last finished trip's driver is asked
  const lastDone = useRide((s) => s.trips.find((x) => x.status === 'done')?.id);
  const canceled = t.status === 'canceled';
  const total = canceled ? '$0.00' : money(t.price);

  const rebook = () => {
    rebookTrip(t);
    if (router.canDismiss()) router.dismissAll();
    router.navigate('/(tabs)');
  };

  return (
    <Screen contentStyle={{ paddingTop: 0, paddingHorizontal: 0, paddingBottom: bottom, gap: 16 }}>
      {TripMapView && taxiOn ? (
        <View style={{ height: 300, overflow: 'hidden', backgroundColor: c.mapBg }}>
          <TripMapView track={track} from={ends.from} to={ends.to} />
          <View style={{ position: 'absolute', top, left: 16 }}>
            <IconButton icon="arrow_back" label="Back" variant="bg" iconSize={22} onPress={() => router.back()} style={{ boxShadow: c.shadow }} />
          </View>
        </View>
      ) : (
        <TripMapHeader track={track}>
          <View style={{ position: 'absolute', top, left: 16 }}>
            <IconButton icon="arrow_back" label="Back" variant="bg" iconSize={22} onPress={() => router.back()} style={{ boxShadow: c.shadow }} />
          </View>
        </TripMapHeader>
      )}

      <View style={{ paddingHorizontal: 20, gap: 6 }}>
        <T w="d8" s={26} lh={1.1} ls={-0.025}>
          {t.dest}
        </T>
        <T w="b5" s={14} className="text-text-3">
          {`${t.date} · ${t.time} · ${t.veh}`}
        </T>
        <T w="b7" s={18} style={{ marginTop: 4 }}>
          {total}
        </T>
      </View>

      {canceled ? (
        <View
          style={{
            marginHorizontal: 20,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingVertical: 12,
            paddingHorizontal: 14,
            borderRadius: 14,
            backgroundColor: c.errSoft,
          }}>
          <Icon name="cancel" size={20} color={c.err} />
          <T w="b6" s={14} color={c.err} style={{ flex: 1 }}>
            You canceled this trip · no fee charged
          </T>
        </View>
      ) : (
        <DriverCard
          ini={t.dini}
          title={'Your driver, ' + t.driver}
          sub={`${t.car} · ${mi(t.km)} · ${t.dur} min`}
          style={{ marginHorizontal: 20 }}
        />
      )}

      <View style={{ marginHorizontal: 20 }}>
        <RouteStops from={t.from} fromSub={t.time} to={t.addr} toSub={t.endTime} />
      </View>

      <View style={{ marginHorizontal: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: c.line, gap: 10 }}>
        <T w="d7" s={17}>
          Payment
        </T>
        {fareLines(t).map((r) => (
          <KV key={r.l} l={r.l} v={r.v} />
        ))}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingTop: 6 }}>
          <T w="b7" s={15.5} style={{ flex: 1 }} numberOfLines={1}>
            {t.pay}
          </T>
          <T w="b7" s={15.5}>
            {total}
          </T>
        </View>
      </View>

      {/* a lost item: a finished trip of the last 7 days (the server checks it too) */}
      {!taxiOn || (t.id === lastDone && t.at && Date.now() / 1000 - t.at < LOST_DAYS * 86400) ? (
      <View style={{ marginHorizontal: 20 }}>
        <Press
          onPress={() => router.push({ pathname: '/lost-item', params: { id: t.id } })}
          scale={0.98}
          accessibilityRole="button"
          accessibilityLabel="Find a lost item"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.line }}>
          <Icon name="backpack" size={22} />
          <T w="b6" s={15} style={{ flex: 1 }}>
            Find a lost item
          </T>
          <Icon name="chevron_right" size={20} color={c.text3} />
        </Press>
      </View>
      ) : null}

      <View style={{ marginHorizontal: 20, flexDirection: 'row', gap: 8 }}>
        <ActionTile icon="receipt_long" label="Receipt" onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: t.id } })} />
        <ActionTile
          icon="support"
          label="Get help"
          onPress={() => router.push({ pathname: '/assistant', params: { from: `trip/${t.id}`, q: `I need help with my trip to ${t.dest} on ${t.date}.` } })}
        />
        <ActionTile icon="replay" label="Rebook" inv onPress={rebook} />
      </View>
    </Screen>
  );
}
