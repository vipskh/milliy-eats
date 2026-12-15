import { Image } from 'expo-image';
import { useTx } from '@/i18n';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ, FadeUp } from '@/components/motion';
import { Chip, Radio, Toggle } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { AddTile, PayTile } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { restById } from '@/data/eats';
import { DashedRule, Enter } from '@/features/eats/ui';
import { fmtT, money, nowMinutes } from '@/lib/format';
import { eatsApi, eatsOn, type SrvAddress } from '@/services/eatsApi';
import { useRide } from '@/store/ride';
import { cartCount, cartRestaurant, cartSubtotal, checkoutTotals, useEats } from '@/store/eats';
import { openSheet } from '@/store/ui';
import { useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';

const DROPS: ['door' | 'hand' | 'out', string, IconName][] = [
  ['door', 'Leave at door', 'door_front'],
  ['hand', 'Hand to me', 'front_hand'],
  ['out', 'Meet outside', 'directions_walk'],
];

export default function CheckoutScreen() {
  // reads module-level data that Eats on the server replaces in place (data/eats.ts): the React Compiler must not cache it
  'use no memo';
  const tx = useTx();
  const router = useRouter();
  const { c } = useTheme();
  const [sumOpen, setSumOpen] = useState(false);

  const eCart = useEats((s) => s.eCart);
  const eMode = useEats((s) => s.eMode);
  const eSpeed = useEats((s) => s.eSpeed);
  const eTip = useEats((s) => s.eTip);
  const dropoff = useEats((s) => s.dropoff);
  const eNote = useEats((s) => s.eNote);
  const ePayErr = useEats((s) => s.ePayErr);
  const set = useEats((s) => s.set);
  // Eats on the taxi server: the price is the server's (a quote for this cart), the address is the app's pin, and only cash is taken
  const eQuote = useEats((s) => s.eQuote);
  const eQuoteErr = useEats((s) => s.eQuoteErr);
  const eCode = useEats((s) => s.eCode);
  const eBusy = useEats((s) => s.eBusy);
  const pickupPin = useRide((s) => s.pickup);
  // the delivery addresses kept on the server: one tap makes one the address of this order
  const [addrs, setAddrs] = useState<SrvAddress[]>([]);
  useEffect(() => {
    if (eatsOn) void eatsApi.addresses().then(setAddrs).catch(() => {});
  }, []);
  useEffect(() => {
    if (!eatsOn) return;
    const id = setTimeout(() => void useEats.getState().requote(), 250);
    return () => clearTimeout(id);
    // the delivery fee is the road to the address: a new address is a new price
  }, [eCart, eTip, eCode, eMode, pickupPin.lat, pickupPin.lng]);

  const pays = useWallet((s) => s.pays);
  const payId = useWallet((s) => s.pay);
  const useCash = useWallet((s) => s.useCash);
  const milliyCash = useWallet((s) => s.milliyCash);

  const cr = cartRestaurant({ eCart }) ?? restById('');
  // pickup: the demo always; on the server when the cart's restaurant allows it (the toggle shows then)
  const pick = eMode === 'pickup' && (!eatsOn || !!cr.pickup);
  const n = cartCount({ eCart });
  const t = eatsOn
    ? {
        subtotal: eQuote?.subtotal ?? cartSubtotal({ eCart }),
        fee: eQuote?.delivery_fee ?? 0,
        service: eQuote?.service_fee ?? 0,
        tip: eQuote?.tip ?? 0,
        total: eQuote?.total ?? NaN,
        cash: 0,
        due: eQuote?.total ?? NaN,
      }
    : checkoutTotals({ eCart, eMode, eSpeed, eTip }, useCash, milliyCash);
  const p = (eatsOn ? pays.find((x) => x.id === 'cash') : pays.find((x) => x.id === payId)) ?? pays[0];
  const apple = p.id === 'apple';
  const gp = p.id === 'gpay';
  const now = nowMinutes();

  const cta = eatsOn ? (eBusy ? 'Placing order…' : 'Place order · pay cash') : apple ? 'Pay with Apple Pay' : gp ? 'Pay with Google Pay' : p.id === 'later' ? 'Pay in 4' : p.id === 'cash' ? 'Place order · pay cash' : 'Place order';
  const ctaIcon: IconName = apple ? 'phone_iphone' : gp ? 'g_mobiledata' : p.id === 'cash' ? 'payments' : 'lock';

  const rows: { l: string; v: string; ok?: boolean }[] = [
    { l: 'Subtotal', v: money(t.subtotal) },
    { l: pick ? 'Pickup' : 'Delivery fee', v: eatsOn && !eQuote ? '…' : t.fee ? money(t.fee) : 'Free', ok: !!eQuote && !t.fee },
    ...(eatsOn && !t.service ? [] : [{ l: 'Service fee', v: money(t.service) }]),
    ...(eQuote?.discount ? [{ l: eQuote.offer?.title ?? 'Discount', v: '-' + money(eQuote.discount), ok: true }] : []),
    ...(t.tip ? [{ l: 'Courier tip', v: money(t.tip) }] : []),
    ...(t.cash ? [{ l: 'Milliy Cash', v: '-' + money(t.cash), ok: true }] : []),
  ];

  const place = () => {
    const s = useEats.getState();
    if (!s.eCart.length) return;
    if (eatsOn) {
      // the server prices it again and refuses what cannot be ordered; only cash is taken
      if (!eBusy) s.placeOrder(0);
      return;
    }
    if (p.id === 'cash') {
      s.placeOrder(t.total);
      return;
    }
    s.startPay(t.due);
  };

  const pickPay = (id: string) => {
    useWallet.getState().setPay(id);
    set({ ePayErr: '' });
  };

  return (
    <Screen
      animate={false}
      keyboard
      header={
        <ScreenHeader
          title="Checkout"
          border
          style={{ paddingBottom: 10 }}
          right={
            <View style={{ height: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: c.accentSoft, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon name="lock" size={15} fill color={c.accentText} />
              <T w="b7" s={11.5} color={c.accentText}>
                Secure
              </T>
            </View>
          }
        />
      }
      contentStyle={{ paddingTop: 14, paddingBottom: 24, gap: 12 }}
      footer={
        <BottomBar>
          <Press
            onPress={place}
            accessibilityRole="button"
            accessibilityLabel={cta + ', ' + money(t.due)}
            haptic="medium"
            scale={0.98}
            style={{ height: 60, paddingLeft: 22, paddingRight: 8, borderRadius: 20, backgroundColor: c.inv, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
              <Icon name={ctaIcon} size={21} fill color={c.invInk} />
              <T w="b7" s={16.5} color={c.invInk} numberOfLines={1} style={{ flexShrink: 1 }}>
                {cta}
              </T>
            </View>
            <View style={{ height: 44, paddingHorizontal: 14, borderRadius: 14, backgroundColor: 'rgba(127,127,127,0.22)', justifyContent: 'center' }}>
              <T w="d8" s={16} color={c.invInk}>
                {money(t.due)}
              </T>
            </View>
          </Press>
        </BottomBar>
      }>
      {/* Restaurant summary */}
      <Enter delay={40} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 22, backgroundColor: c.surface2 }}>
        <Image source={{ uri: cr.img }} style={{ width: 52, height: 52, borderRadius: 15, backgroundColor: c.surface3 }} contentFit="cover" transition={200} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T w="b6" s={15}>
            {cr.name}
          </T>
          <T w="b5" s={12.5} lh={1.35} className="text-text-3">
            {n + (n === 1 ? ' item' : ' items') + ' · arrives ' + fmtT(now + (pick ? cr.tmin : cr.tmax))}
          </T>
        </View>
        <Press
          onPress={() => setSumOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityState={{ expanded: sumOpen }}
          accessibilityLabel="Items"
          scale={0.95}
          style={{ height: 34, paddingLeft: 12, paddingRight: 10, borderRadius: 17, backgroundColor: c.bg, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <T w="b6" s={12.5}>
            Items
          </T>
          <Animated.View
            style={{
              transform: [{ rotate: sumOpen ? '180deg' : '0deg' }],
              transitionProperty: 'transform',
              transitionDuration: 300,
              transitionTimingFunction: EZ.ez,
            }}>
            <Icon name="expand_more" size={18} />
          </Animated.View>
        </Press>
      </Enter>

      {sumOpen ? (
        <FadeUp duration={320} style={{ paddingVertical: 4, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: c.line }}>
          {eCart.map((i) => (
            <View key={i.key} style={{ flexDirection: 'row', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.line }}>
            <View style={{ minWidth: 26, height: 22, borderRadius: 7, paddingHorizontal: 3, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
              <T w="b7" s={12}>
                {i.qty + '×'}
              </T>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T w="b6" s={14}>
                {i.name}
              </T>
              <T w="b5" s={12} className="text-text-3">
                {i.opts}
              </T>
            </View>
            <T w="b6" s={14}>
              {money(i.unit * i.qty)}
            </T>
          </View>
        ))}
        <Press onPress={() => router.back()} accessibilityRole="button" scale={0.97} style={{ height: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <Icon name="edit" size={16} />
          <T w="b6" s={13.5}>
            Edit cart
          </T>
        </Press>
      </FadeUp>
      ) : null}

      {/* 1 · Delivery details */}
      <StepHeader n={1} title="Delivery details" />
      {eatsOn && !cr.pickup ? null : (
      <Enter delay={80} style={{ flexDirection: 'row', padding: 4, borderRadius: 18, backgroundColor: c.surface2 }}>
        {(
          [
            ['delivery', 'Delivery', 'two_wheeler'],
            ['pickup', 'Pickup', 'storefront'],
          ] as const
        ).map(([k, l, icon]) => {
          const a = eMode === k;
          return (
            <Animated.View
              key={k}
              style={{ flex: 1, borderRadius: 14, backgroundColor: a ? c.inv : c.surface2, transitionProperty: 'backgroundColor', transitionDuration: 220 }}>
              <Press
                onPress={() => set({ eMode: k })}
                haptic="select"
                scale={0.97}
                accessibilityRole="button"
                accessibilityState={{ selected: a }}
                style={{ height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Icon name={icon} size={19} color={a ? c.invInk : c.text1} />
                <T w="b6" s={14} color={a ? c.invInk : c.text1}>
                  {l}
                </T>
              </Press>
            </Animated.View>
          );
        })}
      </Enter>
      )}

      <Enter delay={110}>
        <View style={{ borderRadius: 22, overflow: 'hidden', gap: 1, backgroundColor: c.line }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 62, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: c.surface2 }}>
            <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={pick ? 'storefront' : 'home'} size={21} fill color={c.accent} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T w="b6" s={15}>
                {pick ? cr.name : eatsOn ? pickupPin.text : '2190 Mission St, Apt 3'}
              </T>
              {/* the address's second line only when it says more than the first (Yandex often gives the same line twice) */}
              {pick || !eatsOn || (pickupPin.addr && pickupPin.addr !== pickupPin.text) ? (
                <T w="b5" s={12.5} lh={1.35} className="text-text-3">
                  {pick ? cr.addr + ' · ready ' + fmtT(now + cr.tmin) : eatsOn ? pickupPin.addr : 'San Francisco, CA 94110'}
                </T>
              ) : null}
            </View>
            {pick ? null : eatsOn ? (
              <Press onPress={() => router.push('/pick-dest?for=pickup&keep=1' as never)} scale={0.94} accessibilityRole="button" accessibilityLabel="Change the address on the map" style={{ paddingVertical: 8, paddingLeft: 8 }}>
                <T w="b6" s={13}>
                  Edit
                </T>
              </Press>
            ) : (
              <T w="b6" s={13}>
                Edit
              </T>
            )}
          </View>
          {eatsOn && !pick && addrs.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: c.surface2 }}>
              {addrs.map((a) => {
                const on = Math.abs(a.lat - pickupPin.lat) < 1e-4 && Math.abs(a.lng - pickupPin.lng) < 1e-4;
                return (
                  <Chip
                    key={a.id}
                    label={a.label || a.address}
                    on={on}
                    height={34}
                    onPress={() => {
                      useRide.getState().setPickup({ lat: a.lat, lng: a.lng, text: a.label || a.address, addr: a.address });
                      void eatsApi.selectAddress(a.id).then(setAddrs).catch(() => {});
                    }}
                  />
                );
              })}
            </View>
          ) : null}
          {!pick ? (
            <View style={{ gap: 10, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: c.surface2 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, display: eatsOn ? 'none' : 'flex' }}>
                {DROPS.map(([k, l, icon]) => {
                  const a = dropoff === k;
                  return (
                    <Press
                      key={k}
                      onPress={() => set({ dropoff: k })}
                      haptic="select"
                      scale={0.95}
                      accessibilityRole="button"
                      accessibilityState={{ selected: a }}
                      style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: a ? c.inv : c.surface2, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Icon name={icon} size={16} color={a ? c.invInk : c.text1} />
                      <T w="b6" s={12.5} color={a ? c.invInk : c.text1}>
                        {l}
                      </T>
                    </Press>
                  );
                })}
              </View>
              <TextInput
                value={eNote}
                onChangeText={(v) => set({ eNote: v })}
                placeholder={tx(eatsOn ? 'Instructions for the courier (gate code, floor…)' : 'Instructions for Sam (gate code, floor…)')}
                placeholderTextColor={c.text3}
                selectionColor={c.text1}
                accessibilityLabel="Delivery instructions"
                style={{ height: 44, borderRadius: 12, backgroundColor: c.bg, paddingHorizontal: 12, fontFamily: 'Figtree_500Medium', fontSize: 14, color: c.text1 }}
              />
            </View>
          ) : null}
        </View>
      </Enter>

      {!pick && !eatsOn ? (
        <Enter delay={140} style={{ flexDirection: 'row', gap: 8 }}>
          {(
            [
              ['Standard', cr.time + ' min', 0, 'schedule'],
              ['Priority', 'Direct to you · ' + Math.max(8, cr.tmin - 6) + ' min', 2.49, 'bolt'],
            ] as const
          ).map(([l, s, pr, icon], i) => {
            const a = eSpeed === i;
            return (
              <Animated.View
                key={l}
                style={{
                  flex: 1,
                  minWidth: 0,
                  borderRadius: 20,
                  borderWidth: 2,
                  borderColor: a ? c.text1 : c.line,
                  backgroundColor: c.surface2,
                  transitionProperty: 'borderColor',
                  transitionDuration: 200,
                }}>
                <Press
                  onPress={() => set({ eSpeed: i })}
                  haptic="select"
                  scale={0.98}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: a }}
                  style={{ alignItems: 'flex-start', gap: 6, padding: 14, borderRadius: 18 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', alignSelf: 'stretch' }}>
                    <Icon name={icon} size={22} />
                    <Radio on={a} size={24} />
                  </View>
                  <T w="b7" s={15}>
                    {l}
                  </T>
                  <T w="b5" s={12} className="text-text-3">
                    {s}
                  </T>
                  <T w="b7" s={12.5}>
                    {pr ? '+' + money(pr) : 'Included'}
                  </T>
                </Press>
              </Animated.View>
            );
          })}
        </Enter>
      ) : null}

      {/* 2 · Payment */}
      <StepHeader
        n={2}
        title="Payment"
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="lock" size={14} fill color={c.text3} />
            <T w="b6" s={11.5} className="text-text-3">
              {eatsOn ? 'Cash to the courier' : 'Powered by Stripe'}
            </T>
          </View>
        }
      />
      {ePayErr ? (
        <FadeUp key={ePayErr} duration={360} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 14, paddingHorizontal: 16, borderRadius: 20, backgroundColor: c.errSoft }}>
          <Icon name="error" size={22} fill color={c.err} />
          <View style={{ flex: 1, gap: 3 }}>
            <T w="b7" s={14.5} color={c.err}>
              {eatsOn ? 'Order failed' : 'Payment failed'}
            </T>
            <T w="b5" s={13} lh={1.45} className="text-text-2">
              {ePayErr}
            </T>
          </View>
        </FadeUp>
      ) : null}
      <Enter delay={170}>
        <View style={{ borderRadius: 22, overflow: 'hidden', gap: 1, backgroundColor: c.line }}>
          {pays
            .filter((x) => x.id !== 'kcash' && (!eatsOn || x.id === 'cash'))
            .map((x) => (
              <Press
                key={x.id}
                onPress={() => pickPay(x.id)}
                haptic="select"
                scale={1}
                activeBg={c.surface3}
                accessibilityRole="radio"
                accessibilityState={{ checked: x.id === payId }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 62, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: c.surface2 }}>
                <PayTile method={x} width={48} height={34} radius={9} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <T w="b6" s={15}>
                    {x.t}
                  </T>
                  <T w="b5" s={12.5} lh={1.35} className="text-text-3">
                    {x.test === 'decline' ? 'Test card · will decline' : x.test === '3ds' ? 'Test card · requires 3D Secure' : x.s}
                  </T>
                </View>
                <Radio on={x.id === payId} size={24} />
              </Press>
            ))}
          {eatsOn ? null : (
          <Press
            onPress={() => openSheet('stripe')}
            haptic="select"
            scale={1}
            activeBg={c.surface3}
            accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 62, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: c.surface2 }}>
            <AddTile width={48} height={34} radius={9}>
              <Icon name="add" size={19} />
            </AddTile>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T w="b6" s={15}>
                Add a new payment method
              </T>
              <T w="b5" s={12.5} lh={1.35} className="text-text-3">
                Card, Apple Pay, Google Pay or pay later
              </T>
            </View>
            <Icon name="chevron_right" size={20} color={c.text3} />
          </Press>
          )}
        </View>
      </Enter>
      {eatsOn ? null : (
      <Enter delay={190}>
        <Press
          onPress={() => useWallet.getState().toggleCash()}
          haptic="select"
          scale={1}
          accessibilityRole="switch"
          accessibilityState={{ checked: useCash }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 62, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 20, backgroundColor: c.surface2 }}>
          <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="toll" size={21} fill color={c.accentInk} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T w="b6" s={15}>
              Use Milliy Cash
            </T>
            <T w="b5" s={12.5} lh={1.35} className="text-text-3">
              {money(milliyCash) + ' available'}
            </T>
          </View>
          <Toggle on={useCash} />
        </Press>
      </Enter>
      )}

      {/* 3 · Tip */}
      {!pick ? (
        <>
          <StepHeader
            n={3}
            title={eatsOn ? 'Tip your courier' : 'Tip Sam'}
            right={
              <T w="b6" s={11.5} className="text-text-3">
                100% goes to your courier
              </T>
            }
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(eatsOn ? [0, 2000, 5000, 10000] : [0, 2, 3, 5]).map((tip) => {
              const a = eTip === tip;
              return (
                <Animated.View
                  key={tip}
                  style={{ flex: 1, borderRadius: 16, backgroundColor: a ? c.inv : c.surface2, transitionProperty: 'backgroundColor', transitionDuration: 220 }}>
                  <Press
                    onPress={() => set({ eTip: tip })}
                    haptic="select"
                    scale={0.96}
                    accessibilityRole="button"
                    accessibilityState={{ selected: a }}
                    style={{ height: 52, alignItems: 'center', justifyContent: 'center', gap: 1 }}>
                    <T w="b7" s={15} color={a ? c.invInk : c.text1}>
                      {tip ? (eatsOn ? money(tip) : '$' + tip) : 'None'}
                    </T>
                    <T w="b5" s={10.5} color={a ? c.invInk : c.text1} style={{ opacity: 0.7 }}>
                      {tip ? Math.round((tip / Math.max(1, t.subtotal)) * 100) + '%' : '—'}
                    </T>
                  </Press>
                </Animated.View>
              );
            })}
          </View>
        </>
      ) : null}

      {eatsOn ? (
        <TextInput
          value={eCode}
          onChangeText={(v) => set({ eCode: v })}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder={tx('Promo code')}
          placeholderTextColor={c.text3}
          selectionColor={c.text1}
          accessibilityLabel="Promo code"
          style={{ height: 44, borderRadius: 12, backgroundColor: c.surface2, paddingHorizontal: 12, fontFamily: 'Figtree_500Medium', fontSize: 14, color: c.text1 }}
        />
      ) : null}

      {/* Totals */}
      <View style={{ marginTop: 6, padding: 16, borderRadius: 22, backgroundColor: c.surface2, gap: 10 }}>
        {rows.map((r) => (
          <View key={r.l} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T w="b5" s={14} className="text-text-2">
              {r.l}
            </T>
            <T w="b5" s={14} color={r.ok ? c.ok : c.text1}>
              {r.v}
            </T>
          </View>
        ))}
        <DashedRule color={c.lineStrong} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 0 }}>
          <T w="d8" s={17}>
            Total
          </T>
          <T w="d8" s={24} ls={-0.02}>
            {money(t.due)}
          </T>
        </View>
      </View>

      {eatsOn && eQuoteErr ? (
        <T w="b6" s={13} lh={1.4} color={c.err} style={{ paddingHorizontal: 4 }}>
          {eQuoteErr}
        </T>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 4 }}>
        <Icon name="verified_user" size={16} fill color={c.ok} />
        <T w="b5" s={11.5} lh={1.5} className="text-text-3" style={{ flex: 1 }}>
          {eatsOn
            ? 'You pay the courier in cash when the order arrives. The price is worked out by the server, so what you see here is what you pay.'
            : 'Payments are processed securely by Stripe. Milliy never stores your full card number. You’ll be charged when the restaurant accepts your order.'}
        </T>
      </View>
    </Screen>
  );
}

function StepHeader({ n, title, right }: { n: number; title: string; right?: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10, paddingHorizontal: 2 }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
        <T w="d8" s={12} color={c.invInk}>
          {String(n)}
        </T>
      </View>
      <T w="d8" s={18} ls={-0.01} style={{ flex: 1 }}>
        {title}
      </T>
      {right}
    </View>
  );
}
