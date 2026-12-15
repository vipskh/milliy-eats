import { LAYM_ON } from '@/lib/features';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';

import { EZ, FadeUp, kOutUp, kUp } from '@/components/motion';
import { Pill } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { LaymMark } from '@/components/ui/LaymMark';
import { Button, haptic, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import type { Promo } from '@/data/payments';
import { PICKUP } from '@/data/places';
import { VEH, type Vehicle } from '@/data/vehicles';
import { confirmRide } from '@/lib/confirm';
import { grouped, money } from '@/lib/format';
import { taxiOn } from '@/services/taxi';
import { requote, useRide, type When } from '@/store/ride';
import { fareText, isMetered } from '@/lib/pricing';
import { openSheet, toast } from '@/store/ui';
import { searchStart } from '@/features/ride/sheets/SearchSheet';
import { laymOff, paysByCard, selectedPay, useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';
import { ShadowArt } from '../parts';
import { fareOf, usePhaseContent, useRideQuote } from '../useRideLayout';

const ART_SPRING = cubicBezier(0.34, 1.5, 0.64, 1);

/** One class in the row (Yandex Go style): the car, the minutes it takes to come, its name and the price. The chosen one is on grey, the rest faded. */
function VehicleCard({
  v,
  sel,
  delay,
  km,
  promo,
  tag,
}: {
  v: Vehicle;
  sel: boolean;
  delay: number;
  km: number;
  promo: Promo | null;
  tag: string;
}) {
  // not memoised by the React Compiler: the price comes from the quotes the server sent (module state, not props), so the card must work
  // it out again on every render, or a new price (the minute's refresh) would not show until the card is mounted again
  'use no memo';
  const { c } = useTheme();
  const router = useRouter();
  // a new price (the server's answer, the minute's refresh) bumps the tick: the card reads it again
  useRide((s) => s.tick);
  const q = fareOf(v, km, promo);
  const metered = useRide((s) => isMetered(s.dest));
  // laym comes off the price too (on a trip paid by card)
  const off = useWallet((s) => (LAYM_ON ? laymOff(s, q.total) : 0));
  const { fare } = q;
  const disc = q.disc + off;
  const total = q.total - off;
  // the picture of a class not chosen yet only chooses it (as the rest of the card does); on the chosen one it opens the class details
  const openInfo = () => {
    const r = useRide.getState();
    if (!sel) {
      r.setVeh(v.id);
      return;
    }
    r.setVeh(v.id);
    r.setVSel(v.id);
    openSheet('vehicle');
  };
  return (
    <FadeUp delay={delay} duration={480}>
      <Press
        onPress={() => useRide.getState().setVeh(v.id)}
        scale={0.97}
        haptic="select"
        accessibilityRole="button"
        accessibilityState={{ selected: sel }}
        accessibilityLabel={`${v.name}, ${fareText(total, v.id, metered)}`}
      >
        <Animated.View
          style={{
            // as wide as its price needs (as Yandex Go's): Milliy's 120 at least, so a short price keeps Milliy's card; at most 200
            minWidth: 120,
            maxWidth: 200,
            paddingTop: 0,
            paddingBottom: 8,
            paddingHorizontal: 10,
            gap: 2,
            alignItems: 'flex-start',
            borderRadius: 22,
            backgroundColor: sel ? c.surface2 : 'transparent',
            opacity: sel ? 1 : 0.62,
            transitionProperty: ['backgroundColor', 'opacity'],
            transitionDuration: 220,
          }}
        >
          {/* the class's mark ("Eko"): the Services tile's accent pill, at the card's right edge (it follows a wider card), before the
              picture so the car is drawn over it */}
          {taxiOn && v.tag ? (
            <View style={{ position: 'absolute', top: 2, right: 10 }}>
              <Pill label={v.tag} />
            </View>
          ) : null}
          {/* the picture keeps Milliy's 120 card's place (its inner 100): a wider card (a long price) does not move the car */}
          <View style={{ width: 100, paddingBottom: 11, marginTop: -4 }}>
            <Press
              onPress={openInfo}
              scale={0.96}
              accessibilityRole="button"
              accessibilityLabel={`${v.name} details`}
            >
              <Animated.View
                style={{
                  alignItems: 'center',
                  transform: [{ scale: sel ? 1.04 : 1 }],
                  transitionProperty: 'transform',
                  transitionDuration: 460,
                  transitionTimingFunction: ART_SPRING,
                }}
              >
                <ShadowArt xml={v.art} width={96} height={46} />
              </Animated.View>
            </Press>
            <View
              style={{
                position: 'absolute',
                left: -2,
                bottom: 0,
                height: 20,
                paddingHorizontal: 6,
                borderRadius: 7,
                backgroundColor: c.bg,
                justifyContent: 'center',
              }}
            >
              <T w="b7" s={12} tnum numberOfLines={1}>
                {tag}
              </T>
            </View>
          </View>
          <T w="b6" s={13} numberOfLines={1}>
            {v.name}
          </T>
          <RollPrice text={fareText(total, v.id, metered)} />
          {disc > 0 ? (
            <T w="b5" s={12} className="text-text-3" tnum style={{ textDecorationLine: 'line-through' }}>
              {money(fare)}
            </T>
          ) : null}
        </Animated.View>
      </Press>
    </FadeUp>
  );
}

/** "Minimal 12 500 so‘m" -> its words before, the number, its words after ("so‘m" stays where it is; only digits roll). */
function splitPrice(t: string) {
  const m = /^(\D*?)(\d[\d ]*\d|\d)(\D*)$/.exec(t);
  return m ? { pre: m[1], num: m[2], post: m[3] } : null;
}

const ROLL_MS = 650;
const ROLL_H = 18;

/**
 * A price that changes like a counter: only the digits that changed move, each old one going up and fading away while the new one comes
 * up from below and fades in (Milliy's k-up, slower); "so‘m", the spaces and the digits that stayed do not move. The first price, coming
 * after the dots, just shows.
 */
function RollPrice({ text }: { text: string }) {
  // what is shown, worked out while rendering (not after it), so the new digits move from their very first frame
  const [roll, setRoll] = useState<{ cur: string; old: string | null; n: number }>({
    cur: text,
    old: null,
    n: 0,
  });
  if (roll.cur !== text) {
    const a = splitPrice(roll.cur);
    const b = splitPrice(text);
    const rolls = !!a && !!b && a.pre === b.pre && a.post === b.post;
    setRoll({ cur: text, old: rolls ? roll.cur : null, n: roll.n + 1 });
  }
  useEffect(() => {
    if (!roll.old) return;
    const id = setTimeout(() => setRoll((r) => (r.n === roll.n ? { ...r, old: null } : r)), ROLL_MS + 50);
    return () => clearTimeout(id);
  }, [roll.n, roll.old]);

  const now = splitPrice(roll.cur);
  // the same layout whether it is moving or not (digit by digit), so nothing shifts when the roll ends
  const was = (roll.old ? splitPrice(roll.old) : null) ?? now;
  if (!now || !was) {
    return (
      <T w="d8" s={14} tnum numberOfLines={1}>
        {roll.cur}
      </T>
    );
  }
  // the two numbers lined up from the right (the units under the units); a digit that is new on the left came with a longer number
  const len = Math.max(now.num.length, was.num.length);
  const nd = now.num.padStart(len, '\u0000').split('');
  const od = was.num.padStart(len, '\u0000').split('');
  const anim = (name: typeof kUp) => ({
    animationName: name,
    animationDuration: ROLL_MS,
    animationTimingFunction: EZ.ez,
    animationFillMode: 'both' as const,
  });
  const ch = (x: string) => (x === '\u0000' ? '' : x);
  return (
    // never cut with "…": when it does not fit, "Minimal" goes to the line above the number
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignSelf: 'stretch' }}>
      {/* "Minimal" smaller than the number, as Yandex Go's ("so‘m" stays the number's size) */}
      {now.pre ? (
        <T w="d8" s={11.5} style={{ marginRight: 1 }}>
          {now.pre}
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', height: ROLL_H }}>
        {nd.map((d, k) =>
          d === od[k] ? (
            ch(d) ? (
              <T key={k} w="d8" s={14} tnum>
                {ch(d)}
              </T>
            ) : null
          ) : (
            <View key={k} style={{ height: ROLL_H, overflow: 'hidden', justifyContent: 'center' }}>
              {ch(od[k]) ? (
                <Animated.View
                  key={'o' + roll.n}
                  style={[{ position: 'absolute', left: 0, right: 0, top: 0 }, anim(kOutUp)]}
                >
                  <T w="d8" s={14} tnum>
                    {ch(od[k])}
                  </T>
                </Animated.View>
              ) : null}
              <Animated.View key={'n' + roll.n} style={anim(kUp)}>
                <T w="d8" s={14} tnum>
                  {ch(d) || ' '}
                </T>
              </Animated.View>
            </View>
          ),
        )}
        {now.post ? (
          <T w="d8" s={14}>
            {now.post}
          </T>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Laym, where Milliy has "Add promo": the balance (lime with what it takes off when the ride uses it); a tap opens the laym sheet.
 * Laym works only on a trip paid by card.
 */
function LaymPill() {
  const { c } = useTheme();
  const laym = useWallet((s) => s.laym);
  const on = useWallet((s) => s.useLaym);
  const card = useWallet(paysByCard);
  const { total } = useRideQuote();
  const off = useWallet((s) => laymOff(s, total));
  const active = on && card && off > 0;
  // the bonus is switched on in the payment sheet (Milliy's "Apply Milliy Cash" card), where the card is chosen too
  const press = () => openSheet('pay');
  return (
    <Press
      onPress={press}
      scale={0.95}
      haptic="select"
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={'Bonus ' + laym}
      style={{
        height: 36,
        paddingHorizontal: 12,
        borderRadius: 18,
        backgroundColor: active ? c.accent : c.surface2,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
      }}
    >
      <LaymMark size={18} />
      <T w="b6" s={13} color={active ? c.accentInk : c.text1} numberOfLines={1} tnum>
        {active ? '\u2212' + grouped(off) : grouped(laym)}
      </T>
      {card ? null : <Icon name="lock" size={15} color={c.text2} />}
    </Press>
  );
}

/** The minutes line of a card: how long the car takes to come (the time picked, when it is reserved). */
const tagFor = (v: Vehicle, when: When | null) => (when ? when.short : v.eta + ' min');

/** Ride sheet · choose: vehicle list with prices, payment / promo row and the Choose / Reserve CTA. */
export function ChoosePhase({ bottomPad }: { bottomPad: number }) {
  // the prices follow demand: asked again every minute while the list is open (they roll over when they change)
  useEffect(() => {
    if (!taxiOn) return;
    const id = setInterval(() => requote(false, true), 60_000);
    return () => clearInterval(id);
  }, []);
  const router = useRouter();
  const { c } = useTheme();
  const veh = useRide((s) => s.veh);
  const when = useRide((s) => s.when);
  const pay = useWallet(selectedPay);
  const { v, d, promo, minutes } = useRideQuote();
  const stop = useRide((s) => s.stop);
  const stopPlace = useRide((s) => s.stopPlace);
  const pickupText = useRide((s) => s.pickup.text);

  const cat = v.category ?? 'taxi';
  const [tab, setTab] = useState<'taxi' | 'delivery' | 'cargo'>(cat);
  const tabs = (['taxi', 'delivery', 'cargo'] as const).filter((k) =>
    VEH.some((x) => (x.category ?? 'taxi') === k),
  );
  const shown = VEH.filter((x) => (x.category ?? 'taxi') === tab);
  const pickTab = (k: 'taxi' | 'delivery' | 'cargo') => {
    setTab(k);
    const first = VEH.find((x) => (x.category ?? 'taxi') === k);
    if (first) useRide.getState().setVeh(first.id);
  };

  const confirm = () => confirmRide(router);

  return (
    // as tall as its content: the sheet takes that height (useRideLayout), so there is no empty band above the buttons
    <View
      onLayout={(e) => {
        const h = Math.round(e.nativeEvent.layout.height);
        if (Math.abs(usePhaseContent.getState().choose - h) > 1) usePhaseContent.getState().set('choose', h);
      }}
    >
      <FadeUp duration={480}>
        {/* the trip, like Yandex Go's: where from, (the stop,) where to and how long it takes, with the "+" for a stop */}
        <View style={{ paddingHorizontal: 20, paddingBottom: 4 }}>
          <Press
            onPress={() => {
              // the pickup's row: the search opens on the pickup field
              searchStart.field = 'pickup';
              openSheet('search');
            }}
            scale={1}
            activeBg={c.surface2}
            accessibilityRole="button"
            accessibilityLabel="Pickup"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 50 }}
          >
            <Icon name="directions_walk" size={22} />
            <T w="b6" s={15.5} numberOfLines={1} style={{ flex: 1 }}>
              {pickupText || PICKUP.short}
            </T>
          </Press>
          <View style={{ height: 1, marginLeft: 36, backgroundColor: c.line }} />
          {stop ? (
            <>
              <Press
                onPress={() => openSheet('search')}
                scale={1}
                activeBg={c.surface2}
                accessibilityRole="button"
                accessibilityLabel="Stop"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 50 }}
              >
                <View style={{ width: 22, alignItems: 'center' }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.text3 }} />
                </View>
                <T w="b6" s={15.5} numberOfLines={1} style={{ flex: 1 }}>
                  {stopPlace?.name || 'Add a stop'}
                </T>
                <Press
                  onPress={() => useRide.getState().toggleStop()}
                  scale={0.92}
                  accessibilityRole="button"
                  accessibilityLabel="Remove stop"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 16,
                    backgroundColor: c.surface2,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="close" size={18} />
                </Press>
              </Press>
              <View style={{ height: 1, marginLeft: 36, backgroundColor: c.line }} />
            </>
          ) : null}
          <Press
            onPress={() => openSheet('search')}
            scale={1}
            activeBg={c.surface2}
            accessibilityRole="button"
            accessibilityLabel="Destination"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 50 }}
          >
            <Icon name="flag" size={22} />
            <T w="b6" s={15.5} numberOfLines={1} style={{ flex: 1 }}>
              {d.name}
            </T>
            {/* the taxi: the destination row is the name only (the distance is in the search results) */}
            {taxiOn ? null : (
              <T w="b5" s={14} className="text-text-3" numberOfLines={1} tnum>
                {'· ' + minutes + ' min'}
              </T>
            )}
          </Press>
        </View>
        <View style={{ height: 1, marginHorizontal: 20, backgroundColor: c.line, marginBottom: 6 }} />

        {tabs.length > 1 ? (
          <View style={{ flexDirection: 'row', gap: 22, paddingHorizontal: 20, paddingBottom: 4 }}>
            {tabs.map((k) => (
              <Press
                key={k}
                onPress={() => pickTab(k)}
                scale={0.96}
                haptic="select"
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === k }}
              >
                <T w="d8" s={13} upper ls={0.04} color={tab === k ? c.text1 : c.text3}>
                  {k === 'taxi' ? 'Taxi' : k === 'delivery' ? 'Delivery' : 'Cargo'}
                </T>
              </Press>
            ))}
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 6, gap: 6 }}
        >
          {shown.map((x, i) => (
            <VehicleCard
              key={x.id}
              v={x}
              sel={x.id === veh}
              delay={90 + i * 55}
              km={d.km}
              promo={promo}
              tag={tagFor(x, when)}
            />
          ))}
        </ScrollView>

        <View
          style={{
            paddingTop: 8,
            paddingHorizontal: 16,
            paddingBottom: bottomPad,
            borderTopWidth: 1,
            borderTopColor: c.line,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Press
                onPress={() => openSheet('pay')}
                scale={0.98}
                haptic="select"
                accessibilityRole="button"
                accessibilityLabel={`Pay with ${pay.t}`}
                style={{
                  height: 40,
                  paddingHorizontal: 4,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Icon name={pay.icon} size={21} />
                <T w="b6" s={14} numberOfLines={1} style={{ flexShrink: 1 }}>
                  {pay.t}
                </T>
                <Icon name="expand_more" size={18} />
              </Press>
            </View>
            {taxiOn ? (
              LAYM_ON ? <LaymPill /> : null
            ) : (
              <Press
                onPress={() => openSheet('promo')}
                scale={0.95}
                haptic="select"
                accessibilityRole="button"
                accessibilityLabel={promo ? `Promotion ${promo.code}` : 'Add promo'}
                style={{
                  height: 36,
                  paddingHorizontal: 12,
                  borderRadius: 18,
                  backgroundColor: promo ? c.accent : c.surface2,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Icon name="sell" size={17} color={promo ? c.accentInk : c.text1} />
                <T w="b6" s={13} color={promo ? c.accentInk : c.text1} numberOfLines={1}>
                  {promo ? promo.code + ' applied' : 'Add promo'}
                </T>
              </Press>
            )}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button title={(when ? 'Reserve ' : 'Choose ') + v.name} onPress={confirm} />
            </View>
            <Press
              onPress={() => openSheet('schedule')}
              scale={0.95}
              accessibilityRole="button"
              accessibilityLabel="Schedule"
              style={{
                width: 56,
                height: 56,
                borderRadius: 14,
                backgroundColor: c.surface2,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="calendar_month" size={24} />
            </Press>
          </View>
        </View>
      </FadeUp>
    </View>
  );
}
