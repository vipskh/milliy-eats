import { useLocalSearchParams, useRouter } from 'expo-router';
import { Linking } from 'react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { kBlink } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { Bone, SkeletonPulse } from '@/components/ui/Skeleton';
import { Button, IconButton } from '@/components/ui/press';
import { Screen, useTopPad } from '@/components/ui/layout';
import { Initials, ProgressBar } from '@/components/ui/misc';
import { T } from '@/components/ui/text';
import { EPATH, ESTEPS, ESTEPS_PICKUP } from '@/data/eats';
import { ActionTile } from '@/features/trip/parts';
import { eatsApi, eatsOn } from '@/services/eatsApi';
import { mapkitOn } from '@/features/ride/map/YandexMap';
import { AnimatedGlyph, AnimatedLabel, Enter } from '@/features/eats/ui';
import { useLayout } from '@/hooks/useLayout';
import { fmtT, money, nowMinutes } from '@/lib/format';
import { along } from '@/lib/geo';
import { useEats } from '@/store/eats';
import { openSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const MAP_H = 300;
// Yandex MapKit draws the order's map in a native build; Expo Go has none, and there the old drawing below stays
// eslint-disable-next-line @typescript-eslint/no-require-imports
const EatsMapView: typeof import('@/features/eats/EatsMap').EatsMap = mapkitOn ? (require('@/features/eats/EatsMap') as typeof import('@/features/eats/EatsMap')).EatsMap : () => <View />;
/** Road grid from the design's map (percent of the map box): horizontal y's and vertical x's. */
const ROADS_H = [20, 44, 80, 62];
const ROADS_V = [30, 68, 50, 10, 88];

export default function OrderScreen() {
  // reads module-level data that Eats on the server replaces in place (data/eats.ts): the React Compiler must not cache it
  'use no memo';
  const { no } = useLocalSearchParams<{ no: string }>();
  const router = useRouter();
  const { c } = useTheme();
  const { stackWidth } = useLayout();
  const top = useTopPad();
  const [mapW, setMapW] = useState(stackWidth);

  const eActive = useEats((s) => s.eActive);
  const eOrders = useEats((s) => s.eOrders);
  const eStepLive = useEats((s) => s.eStep);
  const eTLive = useEats((s) => s.eT);
  // Eats on the taxi server: the order as the server has it (the courier, the status)
  const eSrv = useEats((s) => s.eSrv);
  const [reordering, setReordering] = useState(false);

  const live = !!eActive && (!no || eActive.no === no);
  const ao = live && eActive ? eActive : (eOrders.find((o) => o.no === no) ?? eActive ?? eOrders[0]);
  // opened before the orders came (a push, a reload): ask for them and wait, instead of reading an order that is not there
  useEffect(() => {
    if (eatsOn && !eActive && !eOrders.length) void useEats.getState().load(true);
  }, [eActive, eOrders.length]);
  // an order opened from Activity (a delivered one too): its full record from the server — the restaurant, the address, the courier —
  // so Yandex's map draws it; a live order is kept fresh by the poll anyway
  const aoId = ao?.id;
  const aoNo = ao?.no;
  useEffect(() => {
    if (!eatsOn || !aoId) return;
    const cur = useEats.getState().eSrv;
    if (cur && cur.number === aoNo) return;
    let off = false;
    eatsApi
      .order(aoId)
      .then((o) => {
        if (!off) useEats.getState().set({ eSrv: o });
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [aoId, aoNo]);
  if (!ao) {
    return (
      <Screen scroll={false} animate={false}>
        <SkeletonPulse style={{ flex: 1 }}>
          <View style={{ minHeight: MAP_H, flexGrow: 1, backgroundColor: c.surface2 }} />
          <View style={{ padding: 20, gap: 18 }}>
            <Bone w="56%" h={24} />
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <Bone w={36} h={36} />
                <Bone w={i % 2 ? '46%' : '60%'} h={14} />
              </View>
            ))}
          </View>
        </SkeletonPulse>
      </Screen>
    );
  }
  // a pickup order (Eats on the server): no courier; READY is its third step, "come and take it"
  const pickupOrder = eatsOn && eSrv?.number === ao.no && eSrv.mode === 'pickup';
  const STEPS = pickupOrder ? ESTEPS_PICKUP : ESTEPS;
  const step0 = live ? eStepLive : ao.status === 'Delivered' ? 3 : eStepLive;
  const step = pickupOrder && eSrv?.status === 'READY' ? 2 : step0;
  const eT = live ? eTLive : 0;

  const mins = [28, 22, 12, 0][step] - (step < 3 ? Math.round(eT * (step === 2 ? 2 : 1)) : 0);
  const cp = step < 2 ? along(EPATH, 0) : step === 2 ? along(EPATH, eT / 6) : along(EPATH, 1);
  const pct = Math.min(100, Math.round(((step + (step < 3 ? eT / 6 : 0)) / 3) * 100));
  const done = step === 3 && ao.status !== 'Cancelled';
  const cancelled = ao.status === 'Cancelled';
  const srv = eatsOn && eSrv && eSrv.number === ao.no ? eSrv : null;
  const cour = srv?.courier ?? null;
  // before a courier is assigned the step says "Your courier" (the demo's "Sam" is only for the offline demo)
  const first = cour ? cour.name.split(' ')[0] || 'Courier' : eatsOn ? 'Your courier' : 'Sam';
  const realMap = eatsOn && mapkitOn && !!srv;
  const courierAt = cour && cour.lat != null && cour.lng != null && (srv?.status === 'ASSIGNED' || srv?.status === 'PICKED') ? { lat: cour.lat, lon: cour.lng } : null;
  const canCancel = !!srv && (srv.status === 'PLACED' || srv.status === 'ACCEPTED');

  // Map geometry: the design's SVG is a 100×100 viewBox stretched over the map (preserveAspectRatio none).
  const sx = (x: number) => (x / 100) * mapW;
  const sy = (y: number) => (y / 100) * MAP_H;
  const roads = ROADS_H.map((y) => `M0 ${sy(y)}H${mapW}`).join('') + ROADS_V.map((x) => `M${sx(x)} 0V${MAP_H}`).join('');
  const route = EPATH.map((p, i) => (i ? 'L' : 'M') + sx(p[0]) + ' ' + sy(p[1])).join(' ');

  const orderAgain = async () => {
    if (!srv || reordering) return;
    setReordering(true);
    try {
      const r = await useEats.getState().reorder(srv);
      if (r.closed) return toast('Restaurant is closed now', srv.restaurant.name, 'storefront');
      if (!r.ok) return toast('Not on the menu now', r.missing.join(', '), 'info');
      toast('Added to cart', r.missing.length ? 'Not on the menu now: ' + r.missing.join(', ') : r.added + (r.added === 1 ? ' dish' : ' dishes'), 'shopping_bag');
      router.push('/cart');
    } finally {
      setReordering(false);
    }
  };


  const cancel = async () => {
    if (!srv) return;
    try {
      await eatsApi.cancel(srv.id);
      await useEats.getState().poll();
      toast('Order cancelled', srv.number, 'close');
    } catch (e) {
      toast('Could not cancel', e instanceof Error ? e.message : 'Try again', 'error');
    }
  };

  const rate = () => {
    router.dismissAll();
    router.navigate('/(tabs)/eats');
    useEats.getState().set({ eActive: null });
    toast('Thanks for your order', 'Rated 5 stars · tip added', 'favorite');
  };

  return (
    <Screen scroll={false} animate={false}>
      <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
        <View onLayout={(e) => setMapW(e.nativeEvent.layout.width)} style={{ minHeight: MAP_H, flexGrow: 1, backgroundColor: c.mapBg, overflow: 'hidden' }}>
          {realMap && srv ? (
            <EatsMapView
              restaurant={{ lat: srv.restaurant.lat, lon: srv.restaurant.lng }}
              home={{ lat: srv.lat, lon: srv.lng }}
              courier={courierAt}
              heading={cour?.heading ?? null}
            />
          ) : (
          <>
          <Svg width={mapW} height={MAP_H} style={{ position: 'absolute', top: 0, left: 0 }}>
            <Path d={roads} stroke={c.mapRoad} strokeWidth={8} fill="none" />
            <Path d={route} stroke={c.route} strokeWidth={5} fill="none" strokeLinejoin="round" />
          </Svg>
          <Pin x={sx(16)} y={sy(80)} size={40} bg={c.inv}>
            <Icon name="storefront" size={20} color={c.invInk} />
          </Pin>
          <Pin x={sx(84)} y={sy(20)} size={40} bg={c.accent}>
            <Icon name="home" size={20} fill color={c.accentInk} />
          </Pin>
          <Animated.View
            style={{
              position: 'absolute',
              left: sx(cp.x) - 22,
              top: sy(cp.y) - 22,
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: c.bg,
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: c.shadow,
              opacity: step >= 2 ? 1 : 0,
              transitionProperty: ['left', 'top', 'opacity'],
              transitionDuration: [1000, 1000, 400],
              transitionTimingFunction: ['linear', 'linear', 'ease'],
            }}>
            <Icon name="two_wheeler" size={24} />
          </Animated.View>
          </>
          )}
          <View style={{ position: 'absolute', top, left: 16 }}>
            <IconButton icon="arrow_back" label="Back" variant="bg" size={44} iconSize={22} onPress={() => router.back()} style={{ boxShadow: c.shadow }} />
          </View>
        </View>

        <Enter
          delay={120}
          op={380}
          tf={560}
          style={{ marginTop: -24, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: c.bg, paddingTop: 22, paddingHorizontal: 20, paddingBottom: 34, gap: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1, gap: 4 }}>
              <T w="b6" s={13} className="text-text-3">
                {ao.rest + ' · ' + ao.no}
              </T>
              <T w="d8" s={34} lh={1} ls={-0.03}>
                {cancelled ? 'Cancelled' : done ? 'Delivered' : Math.max(1, mins) + ' min'}
              </T>
              <T w="b5" s={13.5} className="text-text-2">
                {cancelled ? (srv?.cancel_reason ?? '') : done ? 'Enjoy your meal' : 'Estimated arrival ' + fmtT(nowMinutes() + Math.max(1, mins))}
              </T>
            </View>
            {!done && !cancelled ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: c.accentSoft }}>
                <Animated.View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: c.accentText,
                    animationName: kBlink,
                    animationDuration: 1200,
                    animationIterationCount: 'infinite',
                  }}
                />
                <T w="b7" s={12} color={c.accentText}>
                  Live
                </T>
              </View>
            ) : null}
          </View>

          <ProgressBar pct={pct} height={6} />

          <View>
            {STEPS.map(([l, s, icon], i) => {
              const bg = i < step ? c.text1 : i === step ? c.accent : c.surface2;
              const fg = i < step ? c.bg : i === step ? c.accentInk : c.text3;
              const lc = i < step ? c.text1 : c.lineStrong;
              const tc = i <= step ? c.text1 : c.text3;
              return (
                <View key={l} style={{ flexDirection: 'row', gap: 14 }}>
                  <View style={{ alignItems: 'center' }}>
                    <Animated.View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 18,
                        backgroundColor: bg,
                        alignItems: 'center',
                        justifyContent: 'center',
                        transitionProperty: 'backgroundColor',
                        transitionDuration: 400,
                      }}>
                      <AnimatedGlyph name={icon} size={19} color={fg} />
                    </Animated.View>
                    {i < STEPS.length - 1 ? (
                      <Animated.View style={{ width: 2, height: 22, backgroundColor: lc, transitionProperty: 'backgroundColor', transitionDuration: 400 }} />
                    ) : null}
                  </View>
                  <View style={{ flex: 1, gap: 2, paddingTop: 7 }}>
                    <AnimatedLabel w="b7" s={15} color={tc}>
                      {l.replace('Sam', first)}
                    </AnimatedLabel>
                    <T w="b5" s={12.5} className="text-text-3">
                      {s}
                    </T>
                  </View>
                </View>
              );
            })}
          </View>

          {eatsOn && !cour ? null : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
            <Initials text={cour ? cour.name.slice(0, 2).toUpperCase() : 'SR'} size={46} fontSize={15} />
            <View style={{ flex: 1, gap: 2 }}>
              <T w="b7" s={15}>
                {eatsOn && cour ? cour.name + ' · your courier' : 'Sam · your courier'}
              </T>
              <T w="b5" s={12.5} className="text-text-3">
                {eatsOn && cour ? [cour.car, cour.plate].filter(Boolean).join(' · ') : 'Honda PCX · 4.97 ★'}
              </T>
            </View>
            {eatsOn ? null : (
              <IconButton
                icon="chat_bubble"
                label="Message"
                variant="bg"
                size={42}
                iconSize={19}
                onPress={() => toast('Message sent to Sam', '“Please leave it at the door”', 'chat_bubble')}
              />
            )}
            <IconButton
              icon="call"
              label="Call"
              variant="bg"
              size={42}
              iconSize={19}
              fill
              onPress={() => (eatsOn && cour ? void Linking.openURL('tel:+' + cour.phone) : toast('Calling Sam', 'Masked number · your number is hidden', 'call'))}
            />
          </View>
          )}

          <View style={{ gap: 6, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.line }}>
            <T w="b7" s={14.5}>
              Order details
            </T>
            <T w="b5" s={13.5} lh={1.45} className="text-text-2">
              {ao.items}
            </T>
            <T w="b7" s={14.5}>
              {money(ao.total)}
            </T>
          </View>

          {canCancel ? <Button title="Cancel order" variant="secondary" onPress={() => void cancel()} /> : null}

          {/* the offline demo: Milliy's "Rate your order" */}
          {done && !eatsOn ? <Button title="Rate your order" icon="star" onPress={rate} /> : null}
          {/* a finished order: Milliy's tiles of a past trip (app/trip/[id].tsx) — its receipt, its rating (Milliy's sheet), the same dishes again */}
          {(done || cancelled) && eatsOn && srv ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <ActionTile icon="receipt_long" label="Receipt" onPress={() => router.push({ pathname: '/order-receipt/[id]', params: { id: String(srv.id) } })} />
              {done ? (
                <ActionTile icon="star" label={srv.review ? '★ ' + srv.review.rating : 'Rate'} onPress={() => (srv.review ? undefined : openSheet('eatsRate'))} />
              ) : null}
              {done ? <ActionTile icon="replay" label="Reorder" inv onPress={() => void orderAgain()} /> : null}
            </View>
          ) : null}
        </Enter>
      </ScrollView>
    </Screen>
  );
}

function Pin({ x, y, size, bg, children }: { x: number; y: number; size: number; bg: string; children: ReactNode }) {
  const { c } = useTheme();
  return (
    <View
      style={{
        position: 'absolute',
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: c.shadow,
      }}>
      {children}
    </View>
  );
}
