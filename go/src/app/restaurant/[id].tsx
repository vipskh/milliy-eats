import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  scrollTo,
  type AnimatedRef,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { EZ, FadeUp } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { Bone, SkeletonPulse } from '@/components/ui/Skeleton';
import { Screen, useBottomPad, useTopPad } from '@/components/ui/layout';
import { IconButton, Press } from '@/components/ui/press';
import { Initials } from '@/components/ui/misc';
import { Tag } from '@/components/ui/controls';
import { T } from '@/components/ui/text';
import { DISHES, FLAGL, restById, reviewsOf, type Dish } from '@/data/eats';
import { AddBubble, Enter, feeLabel, likedText, minOrderText, priceLevel, ratingText, Thumb, useMounted, withAlpha } from '@/features/eats/ui';
import { useLayout } from '@/hooks/useLayout';
import { compact, ini, mi, money } from '@/lib/format';
import { eatsOn } from '@/services/eatsApi';
import { dayOffToday } from '@/features/eats/serverData';
import { cartCount, cartSubtotal, useEats } from '@/store/eats';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const HERO_H = 270;
/** Height of the sticky section-tab bar: 10 + 36 + 10 padding/row + 1px border. */
const TABS_H = 57;

export default function RestaurantScreen() {
  // reads module-level data that Eats on the server replaces in place (data/eats.ts): the React Compiler must not cache it
  'use no memo';
  const { id } = useLocalSearchParams<{ id: string }>();
  const r = restById(id ?? '');
  const router = useRouter();
  const { c, dark } = useTheme();
  const { insets, stackWidth } = useLayout();
  const btnTop = useTopPad();
  const hdrTop = Math.max(insets.top, 24);
  /** Design: the glass header is 104pt (52 status bar + 52) and the section tabs stick right under it. */
  const stickyTop = hdrTop + 52;
  /** Design: the cart bar's container is `padding: 14px 16px 30px` (30 = home-indicator zone - 4). */
  const bottomPad = Math.max(useBottomPad(16) - 4, 16);
  const mounted = useMounted();

  const eVer = useEats((s) => s.eVer);
  // a menu not here yet: its rows' shapes pulse until it comes
  const [menuWait, setMenuWait] = useState(() => eatsOn && !DISHES.some((d) => d.rid === id));
  useEffect(() => {
    if (id) void useEats.getState().loadMenu(id).finally(() => setMenuWait(false));
  }, [id]);
  const fav = useEats((s) => s.favs.includes(r.id));
  const eMode = useEats((s) => s.eMode);
  const eCart = useEats((s) => s.eCart);
  const closed = useEats((s) => s.restOpen[r.id] === false);
  const n = cartCount({ eCart });
  const sub = cartSubtotal({ eCart });
  const qtyOf = (dishId: string) => eCart.filter((x) => x.id === dishId).reduce((a, x) => a + x.qty, 0);

  const rd = useMemo(() => DISHES.filter((d) => d.rid === r.id), [r.id, eVer]);
  const secs = useMemo(() => [...new Set(rd.map((d) => d.sec))], [rd]);
  const popular = rd.filter((d) => d.sec === 'Popular');
  const sections = secs.filter((k) => k !== 'Popular').map((k) => ({ k, items: rd.filter((d) => d.sec === k) }));
  const reviews = reviewsOf(r.id).map(([nm0, st, t, w]) => {
    const nm = nm0 === 'Mijoz' ? 'Customer' : nm0;
    return { n: nm, ini: ini(nm), stars: '★'.repeat(st) + '☆'.repeat(5 - st), t: t.replace('{d}', rd[0]?.name ?? 'special'), w };
  });

  const [secIdx, setSecIdx] = useState(0);
  const [scrolled, setScrolled] = useState(false);

  // ── Scroll tracking (UI thread) ────────────────────────────────────────────────
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const y = useSharedValue(0);
  const tabsY = useSharedValue(0);
  const stuckSV = useSharedValue(false);
  const scrolledSV = useSharedValue(false);
  const railA = useAnimatedRef<Animated.ScrollView>();
  const railB = useAnimatedRef<Animated.ScrollView>();
  const railAX = useSharedValue(0);
  const railBX = useSharedValue(0);
  const onRailA = useAnimatedScrollHandler({ onScroll: (e) => (railAX.value = e.contentOffset.x) });
  const onRailB = useAnimatedScrollHandler({ onScroll: (e) => (railBX.value = e.contentOffset.x) });
  const offsets = useSharedValue<number[]>([]);
  const curSV = useSharedValue(0);
  const secY = useRef<Record<string, number>>({});
  const lockUntil = useRef(0);
  const activeLine = stickyTop + 66;

  const onSection = useCallback((i: number) => {
    if (Date.now() < lockUntil.current) return;
    setSecIdx(i);
  }, []);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const yy = e.contentOffset.y;
      y.value = yy;
      // Hand the horizontal offset over when the tabs stick / unstick so both copies line up.
      const stuck = tabsY.value > 0 && yy >= tabsY.value - stickyTop;
      if (stuck !== stuckSV.value) {
        stuckSV.value = stuck;
        if (stuck) scrollTo(railB, railAX.value, 0, false);
        else scrollTo(railA, railBX.value, 0, false);
      }
      const scd = yy > 180;
      if (scd !== scrolledSV.value) {
        scrolledSV.value = scd;
        scheduleOnRN(setScrolled, scd);
      }
      const offs = offsets.value;
      let cur = -1;
      for (let i = 0; i < offs.length; i++) if (offs[i] > 0 && offs[i] - activeLine <= yy) cur = i;
      if (cur >= 0 && cur !== curSV.value) {
        curSV.value = cur;
        scheduleOnRN(onSection, cur);
      }
    },
  });

  const recordSecLayout = (k: string, e: LayoutChangeEvent) => {
    secY.current[k] = e.nativeEvent.layout.y;
    offsets.value = secs.map((s) => secY.current[s] ?? 0);
  };

  const scrollToSec = (i: number) => {
    const k = secs[i];
    const top = secY.current[k];
    setSecIdx(i);
    curSV.value = i;
    lockUntil.current = Date.now() + 650;
    if (top === undefined) return;
    const target = Math.max(0, top - (stickyTop + 46));
    scheduleOnUI(() => {
      'worklet';
      scrollTo(scrollRef, 0, target, true);
    });
  };

  // Hero: parallax while scrolling, stretch on overscroll.
  const heroFrame = useAnimatedStyle(() => {
    const yy = y.value;
    return yy < 0 ? { transform: [{ translateY: yy / 2 }, { scale: 1 - yy / HERO_H }] } : { transform: [{ translateY: 0 }, { scale: 1 }] };
  });
  const heroImage = useAnimatedStyle(() => ({ transform: [{ translateY: Math.max(0, y.value) * 0.4 }] }));
  const stuckStyle = useAnimatedStyle(() => {
    const stuck = tabsY.value > 0 && y.value >= tabsY.value - stickyTop;
    return { opacity: stuck ? 1 : 0, transform: [{ translateY: stuck ? 0 : -2000 }] };
  });

  // Keep the active section tab in view (in both copies of the rail).
  const tabX = useRef<Record<number, { x: number; w: number }>>({});
  const railW = useRef(0);
  const onTabLayout = useCallback((i: number, x: number, w: number) => (tabX.current[i] = { x, w }), []);
  const onRailContent = useCallback((w: number) => (railW.current = w), []);
  useEffect(() => {
    const t = tabX.current[secIdx];
    if (!t) return;
    const x = Math.max(0, Math.min(t.x + t.w / 2 - stackWidth / 2, railW.current - stackWidth));
    scheduleOnUI(() => {
      'worklet';
      scrollTo(railA, x, 0, true);
      scrollTo(railB, x, 0, true);
    });
  }, [secIdx, stackWidth, railA, railB]);

  const toggleFav = () =>
    useEats.setState((s) => ({ favs: s.favs.includes(r.id) ? s.favs.filter((x) => x !== r.id) : [...s.favs, r.id] }));
  const share = () => toast('Link copied', 'milliy.example/eats/' + r.id, 'link');
  const openItem = (d: Dish) => useEats.getState().openItem(d.id);

  const halfW = (stackWidth - 40 - 12) / 2;
  const likedL = likedText(r);

  return (
    <Screen scroll={false} animate={false} statusBar={scrolled ? 'auto' : 'light'}>
      <Animated.ScrollView
        ref={scrollRef}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 130 }}
        style={{ flex: 1, backgroundColor: c.bg }}>
        {/* Hero */}
        <Animated.View style={[{ height: HERO_H, overflow: 'hidden', backgroundColor: c.surface2 }, heroFrame]}>
          <Animated.View style={[StyleSheet.absoluteFill, heroImage]}>
            <Animated.View
              style={{
                position: 'absolute',
                top: -10,
                left: -10,
                right: -10,
                bottom: -10,
                transform: [{ translateY: mounted ? 0 : 28 }],
                transitionProperty: 'transform',
                transitionDuration: 900,
                transitionTimingFunction: EZ.ez,
              }}>
              <Image source={{ uri: r.img }} style={{ flex: 1 }} contentFit="cover" transition={200} />
            </Animated.View>
          </Animated.View>
          <LinearGradient
            colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.35)']}
            locations={[0, 0.35, 0.6, 1]}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>

        {/* Hero buttons (scroll with the hero) */}
        <View style={{ position: 'absolute', top: btnTop, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
          <IconButton icon="arrow_back" label="Back" variant="bg" size={44} iconSize={22} onPress={() => router.back()} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <IconButton icon="favorite" label="Save" variant="bg" size={44} iconSize={21} fill={fav} onPress={toggleFav} />
            {/* the demo's made-up link: the restaurants have no web page yet, so no "Share" with the server */}
            {eatsOn ? null : <IconButton icon="ios_share" label="Share" variant="bg" size={44} iconSize={21} onPress={share} />}
          </View>
        </View>

        {/* Info */}
        <Enter delay={140} op={380} tf={560} style={{ marginTop: -34, paddingHorizontal: 20, gap: 12 }}>
          <View
            style={{
              width: 68,
              height: 68,
              borderRadius: 22,
              backgroundColor: c.inv,
              borderWidth: 4,
              borderColor: c.bg,
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0px 8px 20px rgba(0,0,0,0.2)',
            }}>
            {r.logoImg ? (
              <Image source={{ uri: r.logoImg }} contentFit="cover" style={{ width: '100%', height: '100%', borderRadius: 18 }} />
            ) : (
              <Icon name={r.logo} size={32} color={c.accent} />
            )}
          </View>
          <T w="d8" s={30} lh={1.02} ls={-0.03}>
            {r.name}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <Icon name="star" size={16} fill />
            <T w="b7" s={13.5}>
              {ratingText(r)}
            </T>
            <T w="b5" s={13.5} className="text-text-2">
              {'(' + compact(r.reviews) + ') · ' + r.cuisine + ' · ' + priceLevel(r.price)}
            </T>
          </View>
          <Press
            onPress={() => toast(r.name, r.addr + ' · ' + r.hours, 'info')}
            accessibilityRole="button"
            scale={0.98}
            style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="location_on" size={16} color={c.text3} />
            <T w="b5" s={13} className="text-text-3">
              {r.addr + ' · ' + mi(r.dist)}
            </T>
            <Icon name="info" size={15} color={c.text3} />
          </Press>
          {closed ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.errSoft }}>
              <Icon name="schedule" size={18} color={c.err} />
              <T w="b6" s={13.5} color={c.err} style={{ flex: 1 }}>
                {dayOffToday(r.id) ? 'Closed today · day off' : 'Closed right now · opens ' + r.hours}
              </T>
            </View>
          ) : null}
          {/* Delivery / Pickup: on the server only where the restaurant allows pickup; "Group order" is not built (hidden there) */}
          {eatsOn && !r.pickup ? null : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flexDirection: 'row', padding: 4, borderRadius: 22, backgroundColor: c.surface2 }}>
              {(
                [
                  ['delivery', 'Delivery'],
                  ['pickup', 'Pickup'],
                ] as const
              ).map(([k, l]) => {
                const a = eMode === k;
                return (
                  <Animated.View
                    key={k}
                    style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: a ? c.inv : c.surface2, transitionProperty: 'backgroundColor', transitionDuration: 220 }}>
                    <Press
                      onPress={() => useEats.getState().set({ eMode: k })}
                      haptic="select"
                      scale={0.96}
                      accessibilityRole="button"
                      accessibilityState={{ selected: a }}
                      style={{ height: 36, paddingHorizontal: 16, justifyContent: 'center' }}>
                      <T w="b6" s={13.5} color={a ? c.invInk : c.text1}>
                        {l}
                      </T>
                    </Press>
                  </Animated.View>
                );
              })}
            </View>
            <View style={{ flex: 1 }} />
            {eatsOn ? null : (
            <Press
              onPress={() => toast('Group order started', 'Share the link so friends can add items', 'group')}
              accessibilityRole="button"
              scale={0.96}
              style={{ height: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: c.lineStrong, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="group_add" size={19} />
              <T w="b6" s={13}>
                Group order
              </T>
            </Press>
            )}
          </View>
          )}
          <View style={{ flexDirection: 'row', borderRadius: 18, backgroundColor: c.surface2 }}>
            <Stat v={r.time} l="min delivery" />
            <Stat v={feeLabel(r.fee)} l={minOrderText(r)} border />
            <Stat v={likedL} l={compact(r.reviews) + ' ratings'} border />
          </View>
          {r.promo ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 12,
                paddingHorizontal: 14,
                borderRadius: 16,
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: c.accent,
                backgroundColor: c.accentSoft,
              }}>
              <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="sell" size={19} color={c.accentInk} />
              </View>
              <View style={{ gap: 1, flex: 1 }}>
                <T w="b7" s={14}>
                  {r.promo}
                </T>
                <T w="b5" s={12} className="text-text-2">
                  Applied automatically at checkout
                </T>
              </View>
            </View>
          ) : null}
          <T w="d8" s={18} style={{ marginTop: 6 }}>
            Reviews
          </T>
        </Enter>

        {/* Reviews */}
        {reviews.length === 0 ? (
          <View style={{ paddingHorizontal: 20, paddingTop: 10 }}>
            <T w="b5" s={13.5} lh={1.45} className="text-text-3">
              No reviews yet. Reviews appear after a delivered order.
            </T>
          </View>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingTop: 12, paddingHorizontal: 20, paddingBottom: 4 }}>
          {reviews.map((v, vi) => (
            <View key={v.n + vi} style={{ width: 240, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: c.line, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Initials text={v.ini} size={32} fontSize={11.5} />
                <View style={{ flex: 1, gap: 1 }}>
                  <T w="b7" s={13}>
                    {v.n}
                  </T>
                  <T w="b5" s={11} className="text-text-3">
                    {v.w}
                  </T>
                </View>
                <T w="b6" s={12} ls={0.04}>
                  {v.stars}
                </T>
              </View>
              <T w="b5" s={13} lh={1.45} className="text-text-2">
                {v.t}
              </T>
            </View>
          ))}
        </ScrollView>

        {/* Section tabs (in flow). Once they reach the glass header, the stuck copy below takes over. */}
        <View onLayout={(e) => (tabsY.value = e.nativeEvent.layout.y)} style={{ marginTop: 14 }}>
          <SectionTabs secs={secs} active={secIdx} onPick={scrollToSec} railRef={railA} onRailScroll={onRailA} onTabLayout={onTabLayout} onContentWidth={onRailContent} />
        </View>

        {/* Popular */}
        {popular.length ? (
          <View onLayout={(e) => recordSecLayout('Popular', e)} style={{ paddingTop: 18, paddingHorizontal: 20, paddingBottom: 4, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="local_fire_department" size={22} fill color={c.accentText} />
              <T w="d8" s={20} ls={-0.01}>
                Popular
              </T>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {popular.map((m, i) => (
                <Enter key={m.id} delay={60 + i * 50} op={400} tf={600} style={{ width: halfW }}>
                  <Press onPress={() => openItem(m)} accessibilityRole="button" accessibilityLabel={m.name + ', ' + money(m.price)} scale={0.98} style={{ gap: 8 }}>
                    <View>
                      <Thumb img={m.img} logo={r.logo} width="100%" height={150} radius={18} iconSize={57} />
                      <AddBubble qty={qtyOf(m.id)} />
                      {m.tag ? (
                        <View style={{ position: 'absolute', left: 8, top: 8, height: 22, paddingHorizontal: 8, borderRadius: 11, backgroundColor: c.accent, justifyContent: 'center' }}>
                          <T w="b7" s={10.5} color={c.accentInk}>
                            {m.tag}
                          </T>
                        </View>
                      ) : null}
                    </View>
                    <View style={{ gap: 2, paddingHorizontal: 2 }}>
                      <T w="b7" s={14.5} lh={1.25}>
                        {m.name}
                      </T>
                      <T w="b6" s={13.5}>
                        {money(m.price)}
                        {m.kcal ? <T w="b5" s={13.5} className="text-text-3">{' · ' + m.kcal + ' kcal'}</T> : null}
                      </T>
                    </View>
                  </Press>
                </Enter>
              ))}
            </View>
          </View>
        ) : null}

        {menuWait && rd.length === 0 ? (
          <SkeletonPulse style={{ paddingTop: 18, paddingHorizontal: 20 }}>
            <Bone w={120} h={20} style={{ marginBottom: 4 }} />
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 14, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: c.line }}>
                <View style={{ flex: 1, gap: 8 }}>
                  <Bone w={i % 2 ? '62%' : '78%'} h={15} />
                  <Bone w="92%" h={12} />
                  <Bone w="36%" h={13} />
                </View>
                <Bone w={104} h={104} r={16} />
              </View>
            ))}
          </SkeletonPulse>
        ) : null}

        {/* Menu sections */}
        {sections.map((s) => (
          <View key={s.k} onLayout={(e) => recordSecLayout(s.k, e)} style={{ paddingTop: 18, paddingHorizontal: 20 }}>
            <T w="d8" s={20} ls={-0.01} style={{ paddingBottom: 4 }}>
              {s.k}
            </T>
            {s.items.map((m) => (
              <MenuRow key={m.id} m={m} logo={r.logo} qty={qtyOf(m.id)} onPress={() => openItem(m)} />
            ))}
          </View>
        ))}

        {/* Hours & info */}
        <View style={{ marginTop: 22, marginHorizontal: 20, padding: 16, borderRadius: 20, backgroundColor: c.surface2, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="schedule" size={20} />
            <T w="b6" s={14} style={{ flex: 1 }}>
              {'Open ' + r.hours}
            </T>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="location_on" size={20} />
            <T w="b6" s={14} style={{ flex: 1 }}>
              {eatsOn ? r.addr : r.addr + ', San Francisco'}
            </T>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
            <Icon name="info" size={18} color={c.text3} />
            <T w="b5" s={12.5} lh={1.45} className="text-text-3" style={{ flex: 1 }}>
              {eatsOn ? 'Allergies? Add a note to any item: the restaurant sees it with the order.' : 'Allergies? Add a note to any item or message the restaurant after ordering.'}
            </T>
          </View>
        </View>
      </Animated.ScrollView>

      {/* Stuck section tabs — `position: sticky; top: 104px` in the design. */}
      <Animated.View style={[{ position: 'absolute', top: stickyTop, left: 0, right: 0, zIndex: 4 }, stuckStyle]}>
        <SectionTabs secs={secs} active={secIdx} onPick={scrollToSec} railRef={railB} onRailScroll={onRailB} />
      </Animated.View>

      {/* Glass header — fades in after 180pt */}
      <Animated.View
        pointerEvents={scrolled ? 'auto' : 'none'}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 5,
          height: stickyTop,
          paddingTop: hdrTop,
          paddingHorizontal: 16,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          borderBottomWidth: 1,
          borderBottomColor: c.line,
          overflow: 'hidden',
          opacity: scrolled ? 1 : 0,
          transitionProperty: 'opacity',
          transitionDuration: 260,
        }}>
        <BlurView
          intensity={Platform.OS === 'android' ? 30 : 50}
          tint={dark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}
          style={StyleSheet.absoluteFill}
        />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: c.glass }]} />
        <IconButton icon="arrow_back" label="Back" size={40} iconSize={21} onPress={() => router.back()} />
        <T w="d7" s={17} numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
          {r.name}
        </T>
        <IconButton icon="favorite" label="Save" size={40} iconSize={21} fill={fav} onPress={toggleFav} />
      </Animated.View>

      {/* View cart */}
      {n > 0 ? (
        <LinearGradient
          pointerEvents="box-none"
          colors={[withAlpha(c.bg, 0), c.bg, c.bg]}
          locations={[0, 0.32, 1]}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 6, paddingTop: 14, paddingHorizontal: 16, paddingBottom: bottomPad }}>
          <FadeUp duration={460}>
            <Press
              onPress={() => router.push('/cart')}
              accessibilityRole="button"
              accessibilityLabel={'View cart, ' + n + (n === 1 ? ' item, ' : ' items, ') + money(sub)}
              scale={0.98}
              style={{ height: 58, paddingLeft: 18, paddingRight: 8, borderRadius: 18, backgroundColor: c.inv, flexDirection: 'row', alignItems: 'center', gap: 12, boxShadow: c.navShadow }}>
              <View style={{ minWidth: 28, height: 28, paddingHorizontal: 4, borderRadius: 14, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                <T w="b7" s={13} color={c.accentInk}>
                  {String(n)}
                </T>
              </View>
              <T w="b7" s={16} color={c.invInk} style={{ flex: 1 }}>
                View cart
              </T>
              <View style={{ height: 42, paddingHorizontal: 14, borderRadius: 14, backgroundColor: 'rgba(127,127,127,0.2)', justifyContent: 'center' }}>
                <T w="b7" s={15} color={c.invInk}>
                  {money(sub)}
                </T>
              </View>
            </Press>
          </FadeUp>
        </LinearGradient>
      ) : null}
    </Screen>
  );
}

function SectionTabs({
  secs,
  active,
  onPick,
  railRef,
  onRailScroll,
  onTabLayout,
  onContentWidth,
}: {
  secs: string[];
  active: number;
  onPick: (i: number) => void;
  railRef: AnimatedRef<Animated.ScrollView>;
  onRailScroll: ReturnType<typeof useAnimatedScrollHandler>;
  onTabLayout?: (i: number, x: number, w: number) => void;
  onContentWidth?: (w: number) => void;
}) {
  const { c } = useTheme();
  return (
    <View style={{ height: TABS_H, backgroundColor: c.bg, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <Animated.ScrollView
        ref={railRef}
        horizontal
        onScroll={onRailScroll}
        onContentSizeChange={onContentWidth ? (w) => onContentWidth(w) : undefined}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6, paddingVertical: 10, paddingHorizontal: 20 }}>
        {secs.map((k, i) => {
          const a = i === active;
          return (
            <Animated.View
              key={k}
              onLayout={onTabLayout ? (e) => onTabLayout(i, e.nativeEvent.layout.x, e.nativeEvent.layout.width) : undefined}
              style={{
                borderRadius: 18,
                backgroundColor: a ? c.inv : withAlpha(c.inv, 0),
                transitionProperty: 'backgroundColor',
                transitionDuration: 250,
              }}>
              <Press
                onPress={() => onPick(i)}
                haptic="select"
                scale={0.96}
                accessibilityRole="tab"
                accessibilityState={{ selected: a }}
                style={{ height: 36, paddingHorizontal: 14, justifyContent: 'center' }}>
                <T w="b6" s={13.5} color={a ? c.invInk : c.text2}>
                  {k}
                </T>
              </Press>
            </Animated.View>
          );
        })}
      </Animated.ScrollView>
    </View>
  );
}

function Stat({ v, l, border }: { v: string; l: string; border?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[{ flex: 1, minWidth: 0, padding: 12, gap: 2 }, border ? { borderLeftWidth: 1, borderLeftColor: c.line } : null]}>
      <T w="b7" s={15}>
        {v}
      </T>
      <T w="b5" s={11.5} className="text-text-3">
        {l}
      </T>
    </View>
  );
}

function MenuRow({ m, logo, qty, onPress }: { m: Dish; logo: IconName; qty: number; onPress: () => void }) {
  const { c } = useTheme();
  const meta = [m.kcal ? m.kcal + ' kcal' : '', ...m.flags.split(' ').filter(Boolean).map((f) => FLAGL[f])].filter(Boolean).join(' · ');
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={m.name + ', ' + money(m.price)}
      scale={0.99}
      style={{ flexDirection: 'row', gap: 14, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        {m.tag ? <Tag label={m.tag} /> : null}
        <T w="b7" s={15.5}>
          {m.name}
        </T>
        <T w="b5" s={13} lh={1.4} numberOfLines={2} className="text-text-3">
          {m.desc}
        </T>
        <T w="b6" s={14.5} style={{ marginTop: 2 }}>
          {money(m.price)}
          {meta ? <T w="b5" s={14.5} className="text-text-3">{' · ' + meta}</T> : null}
        </T>
      </View>
      <View style={{ width: 104 }}>
        <Thumb img={m.img} logo={logo} width={104} height={104} radius={16} iconSize={40} />
        <AddBubble qty={qty} />
      </View>
    </Press>
  );
}
