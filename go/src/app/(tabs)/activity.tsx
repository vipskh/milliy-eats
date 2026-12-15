import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ, FadeUp } from '@/components/motion';
import { Chip } from '@/components/ui/controls';
import { eatsApi, eatsOn } from '@/services/eatsApi';
import { Icon } from '@/components/ui/icon';
import { useTopPad } from '@/components/ui/layout';
import { MiniRouteMap } from '@/components/ui/misc';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import type { EatsOrder } from '@/data/eats';
import type { Trip, Upcoming } from '@/data/trips';
import { PillAction } from '@/features/trip/parts';
import { rebookTrip, tripTotal } from '@/features/trip/trip';
import { useLayout } from '@/hooks/useLayout';
import { useTabEntrance } from '@/hooks/useTabEntrance';
import { money } from '@/lib/format';
import { useEats } from '@/store/eats';
import { useRide, type ActivitySeg } from '@/store/ride';
import { openSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const SEGS: [ActivitySeg, string][] = [
  ['up', 'Upcoming'],
  ['past', 'Rides'],
  ['orders', 'Eats'],
];

/** Activity tab: upcoming reservations, past rides and Eats orders. */
export default function ActivityScreen() {
  const { c } = useTheme();
  const { wide } = useLayout();
  const top = useTopPad();
  const seg = useRide((s) => s.activitySeg);
  const upcoming = useRide((s) => s.upcoming);
  const trips = useRide((s) => s.trips);
  const orders = useEats((s) => s.eOrders);

  // Content fades in and rises 18px each time this tab is selected
  // (`transition: opacity 380ms 120ms, transform 560ms var(--ez) 120ms`).
  const shown = useTabEntrance('activity');

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Animated.View
        style={{
          flex: 1,
          opacity: shown ? 1 : 0,
          transform: [{ translateY: shown ? 0 : 18 }],
          transitionProperty: ['opacity', 'transform'],
          transitionDuration: [380, 560],
          transitionDelay: 120,
          transitionTimingFunction: ['ease', EZ.ez],
        }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            { paddingTop: top + 10, paddingHorizontal: 20, paddingBottom: 120, gap: 14 },
            wide ? { maxWidth: 660, alignSelf: 'center', width: '100%' } : null,
          ]}>
          <T w="d8" s={34} lh={1} ls={-0.03} accessibilityRole="header">
            Activity
          </T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
            {SEGS.map(([k, l]) => (
              <Chip key={k} label={l} on={seg === k} onPress={() => useRide.getState().setActivitySeg(k)} height={38} px={18} fontSize={14} />
            ))}
          </View>

          {seg === 'up' ? (
            <View style={{ gap: 10 }}>
              {upcoming.map((u) => (
                <UpcomingCard key={u.id} u={u} />
              ))}
              {upcoming.length === 0 ? (
                <View style={{ paddingVertical: 36, paddingHorizontal: 20, borderRadius: 20, backgroundColor: c.surface2, alignItems: 'center', gap: 10 }}>
                  <Icon name="event" size={44} weight={300} />
                  <T w="d7" s={17} center>
                    No upcoming rides
                  </T>
                  <T w="b5" s={13.5} center className="text-text-3">
                    Reserve a ride up to 7 days ahead
                  </T>
                </View>
              ) : null}
              <Button title="Reserve a ride" height={52} fontSize={16} onPress={() => openSheet('schedule')} />
            </View>
          ) : null}

          {seg === 'past' ? (
            <View>
              {trips.map((t) => (
                <PastRide key={t.id} t={t} />
              ))}
            </View>
          ) : null}

          {seg === 'orders' ? (
            <View>
              {orders.map((o) => (
                <FadeUp key={o.no} duration={420}>
                  <OrderRow o={o} />
                </FadeUp>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </Animated.View>
    </View>
  );
}


/** Reserved ride card with Cancel / Change time. */
function UpcomingCard({ u }: { u: Upcoming }) {
  const { c } = useTheme();
  const cancel = () => {
    useRide.getState().cancelUpcoming(u.id);
    toast('Reservation canceled', 'No fee — more than 60 min before pickup', 'event_busy');
  };
  return (
    <View style={{ padding: 16, borderRadius: 20, borderWidth: 1, borderColor: c.line, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="event_available" size={22} color={c.accentInk} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T w="b7" s={15.5}>
            {u.when}
          </T>
          <T w="b5" s={13} className="text-text-3" numberOfLines={1}>
            {u.veh + ' to ' + u.dest}
          </T>
        </View>
        <T w="b7" s={15}>
          {u.price}
        </T>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <CardButton label="Cancel" onPress={cancel} />
        <CardButton label="Change time" onPress={() => openSheet('schedule')} />
      </View>
    </View>
  );
}

function CardButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Press
        onPress={onPress}
        scale={0.97}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{ height: 40, borderRadius: 12, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <T w="b6" s={14}>
          {label}
        </T>
      </Press>
    </View>
  );
}

/** Past ride row: mini route map, destination, date, total (red "Canceled"), Rebook. */
function PastRide({ t }: { t: Trip }) {
  const router = useRouter();
  const { c } = useTheme();
  const rebook = () => {
    rebookTrip(t);
    router.navigate('/(tabs)');
  };
  return (
    <Press
      onPress={() => router.push({ pathname: '/trip/[id]', params: { id: t.id } })}
      scale={0.98}
      haptic="select"
      accessibilityRole="button"
      accessibilityLabel={`${t.dest}, ${t.date}, ${tripTotal(t)}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <MiniRouteMap size={72} radius={14} />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <T w="b6" s={15.5} numberOfLines={1}>
          {t.dest}
        </T>
        <T w="b5" s={13} className="text-text-3">
          {t.date + ' · ' + t.time}
        </T>
        <T w="b6" s={14} color={t.status === 'canceled' ? c.err : c.text1}>
          {tripTotal(t)}
        </T>
      </View>
      <PillAction icon="replay" label="Rebook" onPress={rebook} />
    </Press>
  );
}

/** Eats order row: live orders open tracking; a tap opens the order; a delivered one's "Reorder" puts its dishes in the cart again. */
function OrderRow({ o }: { o: EatsOrder }) {
  const router = useRouter();
  const { c } = useTheme();
  const delivered = o.status === 'Delivered';
  // a cancelled order is over too: nothing to track (red, opened as a receipt)
  const cancelled = o.status === 'Cancelled';
  const ended = delivered || cancelled;
  const go = () => {
    // with the server a delivered order opens its page too (Milliy's demo "re-adds" it, which added nothing)
    if (!delivered || eatsOn) {
      useEats.getState().set({ eActive: o });
      router.push({ pathname: '/order/[no]', params: { no: o.no } });
    } else toast('Reorder added', o.items, 'replay');
  };
  // the same dishes again, from today's menu and prices (the order page's "Order again": useEats reorder), straight into the cart
  const reorder = async () => {
    if (!o.id) return go();
    try {
      const srv = await eatsApi.order(o.id);
      const r = await useEats.getState().reorder(srv);
      if (r.closed) return toast('Restaurant is closed now', srv.restaurant.name, 'storefront');
      if (!r.ok) return toast('Not on the menu now', r.missing.join(', '), 'info');
      toast('Added to cart', r.missing.length ? 'Not on the menu now: ' + r.missing.join(', ') : r.added + (r.added === 1 ? ' dish' : ' dishes'), 'shopping_bag');
      router.push('/cart');
    } catch {
      toast('Could not reorder', 'Check your connection and try again', 'error');
    }
  };
  return (
    <Press
      onPress={go}
      scale={0.98}
      haptic="select"
      accessibilityRole="button"
      accessibilityLabel={`${o.rest}, ${o.status}, ${ended ? (cancelled ? 'View order' : 'Reorder') : 'Track order'}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <Image source={{ uri: o.img }} contentFit="cover" transition={200} style={{ width: 72, height: 72, borderRadius: 14, backgroundColor: c.surface2 }} />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <T w="b6" s={15.5} numberOfLines={1}>
          {o.rest}
        </T>
        <T w="b5" s={13} className="text-text-3" numberOfLines={1}>
          {o.items}
        </T>
        <T w="b6" s={13.5}>
          {money(o.total) + ' · '}
          <T w="b6" s={13.5} color={cancelled ? c.err : delivered ? c.text3 : c.ok}>
            {o.status}
          </T>
        </T>
      </View>
      {/* with the server a tap opens the order (a delivered one: its receipt and map); Milliy's demo "re-adds" it */}
      {delivered && eatsOn ? (
        <PillAction icon="replay" label="Reorder" onPress={() => void reorder()} />
      ) : (
        <PillAction icon={ended ? (eatsOn || cancelled ? 'receipt_long' : 'replay') : 'delivery_dining'} label={ended ? (eatsOn || cancelled ? 'View' : 'Reorder') : 'Track'} />
      )}
    </Press>
  );
}
