import { BlurView } from 'expo-blur';
import { useTx } from '@/i18n';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ, FadeUp, kPop } from '@/components/motion';
import { Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { Bone, SkeletonPulse } from '@/components/ui/Skeleton';
import { useTopPad } from '@/components/ui/layout';
import { haptic, Press } from '@/components/ui/press';
import { Eyebrow, T } from '@/components/ui/text';
import { EATS_OFFERS, ECATS, RESTS, restById, type Dish, type Restaurant } from '@/data/eats';
import { Enter, feeLabel, priceLevel, ratingText, Thumb, useTabActive } from '@/features/eats/ui';
import { useLayout } from '@/hooks/useLayout';
import { eatsOn } from '@/services/eatsApi';
import { useEatsLive } from '@/services/live';
import { useRide } from '@/store/ride';
import { compact, mi, money } from '@/lib/format';
import { cartCount, cartRestaurant, cartSubtotal, filterCount, filteredRestaurants, matchingDishes, useEats } from '@/store/eats';
import { openSheet } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const OFFER_W = 300;
const OFFER_GAP = 10;

export default function EatsScreen() {
  // the lists read module-level data that Eats on the server replaces in place (data/eats.ts): the React Compiler must not cache them
  'use no memo';
  const tx = useTx();
  const router = useRouter();
  const { c, dark } = useTheme();
  const { wide, width, insets } = useLayout();
  const top = useTopPad(2);
  const on = useTabActive('eats');
  const focused = useIsFocused();

  const eQ = useEats((s) => s.eQ);
  const eCat = useEats((s) => s.eCat);
  const eFil = useEats((s) => s.eFil);
  const eMode = useEats((s) => s.eMode);
  const eCart = useEats((s) => s.eCart);
  const favs = useEats((s) => s.favs);
  const restOpen = useEats((s) => s.restOpen);
  // Eats on the taxi server: its data is replaced in place, so a version number makes the lists read again
  const eVer = useEats((s) => s.eVer);
  const pickup = useRide((s) => s.pickup);
  // the list is read for where the person is: again when the pickup moves by about 400 m (the GPS found him, or the pin was moved)
  const cell = Math.round(pickup.lat * 250) + ':' + Math.round(pickup.lng * 250);
  useEffect(() => {
    void useEats.getState().load(true);
  }, [cell]);
  // the list is kept fresh by the Eats socket (every change comes with its data); back on the tab without it — the socket is down, or
  // the last try did not reach the server — the list is asked again (it used to stay empty or old until the app was opened again);
  // pulling the list down asks at once
  useEffect(() => {
    if (focused && !(useEatsLive.getState().up && useEats.getState().eLoadedAt)) void useEats.getState().load().finally(() => setFirstWait(false));
  }, [focused]);
  // the first list not here yet: the cards' shapes pulse instead of "No matches nearby"
  const [firstWait, setFirstWait] = useState(() => eatsOn && !useEats.getState().eLoadedAt);
  const [pulling, setPulling] = useState(false);
  const pull = async () => {
    setPulling(true);
    await useEats.getState().load(true);
    setPulling(false);
  };
  const set = useEats((s) => s.set);
  const setFilter = useEats((s) => s.setFilter);
  const toggleFilterArr = useEats((s) => s.toggleFilterArr);
  const clearFilters = useEats((s) => s.clearFilters);

  const [focus, setFocus] = useState(false);

  const q = eQ.trim().toLowerCase();
  const nFil = filterCount(eFil);
  const filtering = eCat !== 'All' || !!q || nFil > 0;
  const list = useMemo(() => filteredRestaurants({ eCat, eQ, eFil, eMode }), [eCat, eQ, eFil, eMode, eVer]);
  const dishes = useMemo(() => matchingDishes(eQ), [eQ, eVer]);
  const isOpen = (id: string) => restOpen[id] !== false;
  const fast = useMemo(() => RESTS.filter((x) => restOpen[x.id] !== false).sort((a, b) => a.tmin - b.tmin).slice(0, 5), [restOpen, eVer]);
  const topRated = useMemo(() => [...RESTS].sort((a, b) => b.rating - a.rating).slice(0, 5), [eVer]);

  const n = cartCount({ eCart });
  const sub = cartSubtotal({ eCart });
  const cr = cartRestaurant({ eCart });
  const count = list.length + (list.length === 1 ? ' restaurant' : ' restaurants') + (eFil.sort !== 'Recommended' ? ' · ' + eFil.sort : '');
  const addr = (eMode === 'pickup' ? 'Pickup near ' : 'Deliver now · ') + (eatsOn ? pickup.text : '2190 Mission St');

  const openRest = (id: string) => router.push({ pathname: '/restaurant/[id]', params: { id } });
  const openDish = (d: Dish) => {
    openRest(d.rid);
    setTimeout(() => useEats.getState().openItem(d.id), 420);
  };
  const goCart = () => router.push('/cart');

  const quick: { l: string; on: boolean; go: () => void; icon?: 'tune' | 'swap_vert' }[] = [
    { l: nFil ? 'Filters · ' + nFil : 'Filters', on: nFil > 0, go: () => openSheet('efilter'), icon: 'tune' },
    { l: eFil.sort === 'Recommended' ? 'Sort' : eFil.sort, on: eFil.sort !== 'Recommended', go: () => openSheet('efilter'), icon: 'swap_vert' },
    { l: 'Offers', on: eFil.offers, go: () => setFilter({ offers: !eFil.offers }) },
    { l: 'Under 30 min', on: eFil.fast, go: () => setFilter({ fast: !eFil.fast }) },
    { l: 'Rated 4.7+', on: eFil.top, go: () => setFilter({ top: !eFil.top }) },
    { l: eatsOn ? 'Free delivery' : '$0 delivery', on: eFil.free, go: () => setFilter({ free: !eFil.free }) },
    { l: 'Vegetarian', on: eFil.diet.includes('Vegetarian'), go: () => toggleFilterArr('diet', 'Vegetarian') },
  ];

  // Floating "View cart" bar sits 12pt above the glass tab bar (14pt and centred at 540pt when wide).
  const tabBottom = Math.max(14, insets.bottom - 12);
  const barW = wide ? Math.min(540, width - 32) : width - 32;
  const gridW = wide ? (width - 40 - 32) / 3 : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {focused ? <StatusBar style={dark ? 'light' : 'dark'} /> : null}
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={eatsOn ? <RefreshControl refreshing={pulling} onRefresh={() => void pull()} progressViewOffset={top} /> : undefined}
        contentContainerStyle={{ paddingTop: top, paddingBottom: 200, gap: 16 }}>
        {/* Address + cart */}
        <Enter active={on} delay={0} dy={18} op={420} tf={640} style={{ paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <T w="d8" s={12} ls={0.1} upper className="text-text-3">
                Milliy Eats
              </T>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent }} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <T w="b7" s={17} numberOfLines={1} style={{ flexShrink: 1 }}>
                {addr}
              </T>
              <Icon name="expand_more" size={20} />
            </View>
          </View>
          <Press
            onPress={goCart}
            accessibilityRole="button"
            accessibilityLabel="Cart"
            scale={0.94}
            style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="shopping_bag" size={22} />
            {n > 0 ? (
              <Animated.View
                style={{
                  position: 'absolute',
                  top: 3,
                  right: 3,
                  minWidth: 19,
                  height: 19,
                  paddingHorizontal: 5,
                  borderRadius: 10,
                  borderWidth: 2,
                  borderColor: c.bg,
                  backgroundColor: c.accent,
                  alignItems: 'center',
                  justifyContent: 'center',
                  animationName: kPop,
                  animationDuration: 420,
                  animationTimingFunction: EZ.pop,
                  animationFillMode: 'both',
                }}>
                <T w="b7" s={10} lh={1.5} color={c.accentInk}>
                  {String(n)}
                </T>
              </Animated.View>
            ) : null}
          </Press>
        </Enter>

        {/* Search + Delivery/Pickup */}
        <Enter active={on} delay={60} dy={18} op={420} tf={640} style={{ paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Animated.View
              style={{
                height: 52,
                borderRadius: 26,
                borderWidth: 2,
                borderColor: focus ? c.text1 : 'transparent',
                backgroundColor: focus ? c.bg : c.surface2,
                transitionProperty: ['borderColor', 'backgroundColor'],
                transitionDuration: 200,
              }}>
              <TextInput
                value={eQ}
                onChangeText={(t) => set({ eQ: t })}
                onFocus={() => setFocus(true)}
                onBlur={() => setFocus(false)}
                placeholder={tx('Restaurants, dishes, groceries')}
                placeholderTextColor={c.text3}
                selectionColor={c.text1}
                returnKeyType="search"
                autoCorrect={false}
                accessibilityLabel="Search restaurants and dishes"
                style={{ flex: 1, paddingLeft: 48, paddingRight: 44, paddingVertical: 0, fontFamily: 'Figtree_500Medium', fontSize: 15, color: c.text1 }}
              />
            </Animated.View>
            <View pointerEvents="none" style={{ position: 'absolute', left: 16, top: 0, bottom: 0, justifyContent: 'center' }}>
              <Icon name="search" size={22} />
            </View>
            {q ? (
              <Animated.View
                style={{
                  position: 'absolute',
                  right: 10,
                  top: 12,
                  animationName: kPop,
                  animationDuration: 300,
                  animationFillMode: 'both',
                }}>
                <Press
                  onPress={() => set({ eQ: '' })}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  scale={0.9}
                  style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.surface3, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="close" size={16} />
                </Press>
              </Animated.View>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', padding: 4, borderRadius: 26, backgroundColor: c.surface2 }}>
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
                  style={{ borderRadius: 22, overflow: 'hidden', backgroundColor: a ? c.inv : c.surface2, transitionProperty: 'backgroundColor', transitionDuration: 220 }}>
                  <Press
                    onPress={() => set({ eMode: k })}
                    haptic="select"
                    scale={0.96}
                    accessibilityRole="button"
                    accessibilityState={{ selected: a }}
                    style={{ height: 44, paddingHorizontal: 12, justifyContent: 'center' }}>
                    <T w="b6" s={12.5} color={a ? c.invInk : c.text1}>
                      {l}
                    </T>
                  </Press>
                </Animated.View>
              );
            })}
          </View>
        </Enter>

        {/* Categories */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 2, paddingHorizontal: 20 }}>
          {ECATS.map(([l, icon], i) => {
            const a = eCat === l;
            return (
              <Enter key={l} active={on} delay={60 + i * 35} dy={18} op={420} tf={640}>
                <CatButton label={l} icon={icon} active={a} onPress={() => set({ eCat: a && l !== 'All' ? 'All' : l })} />
              </Enter>
            );
          })}
        </ScrollView>

        {/* Quick filters */}
        <Enter active={on} delay={140} dy={18} op={420} tf={640}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
            {quick.map((f) => (
              <Chip key={f.icon ?? f.l} label={f.l} on={f.on} onPress={f.go} icon={f.icon} height={38} px={14} fontSize={13.5} />
            ))}
          </ScrollView>
        </Enter>

        {!filtering ? (
          <>
            {/* Offers carousel (scroll-snap) */}
            <Enter active={on} delay={200} dy={18} op={420} tf={640}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                snapToInterval={OFFER_W + OFFER_GAP}
                snapToAlignment="start"
                decelerationRate="fast"
                disableIntervalMomentum
                contentContainerStyle={{ gap: OFFER_GAP, paddingHorizontal: 20 }}>
                {EATS_OFFERS.map((o) => (
                  <OfferCard key={o.rid} t={o.t} s={o.s} img={restById(o.rid).img} onPress={() => openRest(o.rid)} />
                ))}
              </ScrollView>
            </Enter>

            <RailHeader title="Fastest near you" right={<T w="b6" s={13} className="text-text-3">From 10 min</T>} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }}>
              {fast.map((r, i) => (
                <Enter key={r.id} active={on} delay={80 + i * 55} dy={18} op={420} tf={640}>
                  <RailCard r={r} onPress={() => openRest(r.id)} />
                </Enter>
              ))}
            </ScrollView>

            <RailHeader
              title="Top rated"
              right={
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Icon name="star" size={15} fill color={c.text3} />
                  <T w="b6" s={13} className="text-text-3">
                    4.7 and up
                  </T>
                </View>
              }
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }}>
              {topRated.map((r, i) => (
                <Enter key={r.id} active={on} delay={80 + i * 55} dy={18} op={420} tf={640}>
                  <RailCard r={r} onPress={() => openRest(r.id)} />
                </Enter>
              ))}
            </ScrollView>

            <RailHeader title="All restaurants" right={<T w="b6" s={13} className="text-text-3">{count}</T>} />
          </>
        ) : (
          <>
            <FadeUp duration={360} style={{ paddingHorizontal: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T w="b7" s={15}>
                {count}
              </T>
              <Press
                onPress={clearFilters}
                accessibilityRole="button"
                scale={0.95}
                style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: c.surface2, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Icon name="close" size={15} />
                <T w="b6" s={13}>
                  Clear all
                </T>
              </Press>
            </FadeUp>
            {q && dishes.length ? (
              <>
                <Eyebrow style={{ paddingHorizontal: 20 }}>Dishes</Eyebrow>
                <View style={{ marginHorizontal: 20, borderRadius: 22, overflow: 'hidden', gap: 1, backgroundColor: c.line }}>
                  {dishes.map((d) => (
                    <DishRow key={d.id} d={d} onPress={() => openDish(d)} />
                  ))}
                </View>
                <Eyebrow style={{ paddingTop: 6, paddingHorizontal: 20 }}>Restaurants</Eyebrow>
              </>
            ) : null}
          </>
        )}

        {/* All restaurants — list, or a 3-column grid on wide layouts */}
        <View style={[{ paddingHorizontal: 20 }, wide ? { flexDirection: 'row', flexWrap: 'wrap', rowGap: 20, columnGap: 16 } : { gap: 20 }]}>
          {firstWait && list.length === 0
            ? [0, 1, 2].map((i) => (
                <SkeletonPulse key={i} style={[{ gap: 10 }, gridW ? { width: gridW } : null]}>
                  <Bone w="100%" h={176} r={22} />
                  <Bone w="58%" h={16} />
                  <Bone w="40%" h={12} />
                </SkeletonPulse>
              ))
            : null}
          {list.map((r, i) => (
            <FadeUp key={r.id} delay={80 + i * 55} style={gridW ? { width: gridW } : null}>
              <RestCard r={r} fav={favs.includes(r.id)} closed={!isOpen(r.id)} onPress={() => openRest(r.id)} />
            </FadeUp>
          ))}
          {list.length === 0 && !firstWait ? (
            <FadeUp
              duration={400}
              style={[
                { paddingVertical: 40, paddingHorizontal: 24, borderRadius: 24, backgroundColor: c.surface2, alignItems: 'center', gap: 10 },
                wide ? { width: '100%' } : null,
              ]}>
              <Icon name="search_off" size={46} weight={300} />
              <T w="d8" s={19}>
                No matches nearby
              </T>
              <T w="b5" s={13.5} lh={1.45} center className="text-text-3">
                Try a different dish or loosen your filters.
              </T>
              <Press
                onPress={clearFilters}
                accessibilityRole="button"
                scale={0.96}
                style={{ marginTop: 6, height: 42, paddingHorizontal: 18, borderRadius: 21, backgroundColor: c.inv, justifyContent: 'center' }}>
                <T w="b7" s={14} color={c.invInk}>
                  Clear filters
                </T>
              </Press>
            </FadeUp>
          ) : null}
        </View>
      </ScrollView>

      {n > 0 ? (
        <FadeUp
          duration={460}
          style={{ position: 'absolute', zIndex: 5, left: (width - barW) / 2, width: barW, bottom: tabBottom + 72 + (wide ? 14 : 12) }}>
          <Press
            onPress={goCart}
            accessibilityRole="button"
            accessibilityLabel={'View cart, ' + n + (n === 1 ? ' item, ' : ' items, ') + money(sub)}
            scale={0.98}
            style={{
              height: 58,
              paddingLeft: 18,
              paddingRight: 8,
              borderRadius: 20,
              backgroundColor: c.inv,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              boxShadow: c.navShadow,
            }}>
            <View style={{ minWidth: 28, height: 28, borderRadius: 14, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
              <T w="b7" s={13} color={c.accentInk}>
                {String(n)}
              </T>
            </View>
            <T w="b7" s={15.5} color={c.invInk} numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
              {'View cart · ' + (cr?.name ?? '')}
            </T>
            <View style={{ height: 42, paddingHorizontal: 14, borderRadius: 14, backgroundColor: 'rgba(127,127,127,0.2)', justifyContent: 'center' }}>
              <T w="b7" s={15} color={c.invInk}>
                {money(sub)}
              </T>
            </View>
          </Press>
        </FadeUp>
      ) : null}
    </View>
  );
}

/** Category tile: 62pt rounded square that scales to .92 while pressed, label below. */
function CatButton({ label, icon, active, onPress }: { label: string; icon: (typeof ECATS)[number][1]; active: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const [down, setDown] = useState(false);
  return (
    <Pressable
      onPress={() => {
        haptic('select');
        onPress();
      }}
      onPressIn={() => setDown(true)}
      onPressOut={() => setDown(false)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={{ width: 64, alignItems: 'center', gap: 7 }}>
      <Animated.View
        style={{
          width: 62,
          height: 62,
          borderRadius: 21,
          backgroundColor: active ? c.inv : c.surface2,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ scale: down ? 0.92 : 1 }],
          transitionProperty: ['backgroundColor', 'transform'],
          transitionDuration: [240, 200],
        }}>
        <Icon name={icon} size={28} color={active ? c.invInk : c.text1} />
      </Animated.View>
      <T w={active ? 'b7' : 'b6'} s={12} numberOfLines={1}>
        {label}
      </T>
    </Pressable>
  );
}

function RailHeader({ title, right }: { title: string; right: ReactNode }) {
  return (
    <View style={{ paddingTop: 8, paddingHorizontal: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <T w="d8" s={20} ls={-0.02}>
        {title}
      </T>
      {right}
    </View>
  );
}

function OfferCard({ t, s, img, onPress }: { t: string; s: string; img: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t + ', ' + s}
      scale={0.98}
      style={{ width: OFFER_W, height: 156, borderRadius: 24, overflow: 'hidden', backgroundColor: c.surface2 }}>
      <Image source={{ uri: img }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" transition={200} />
      <LinearGradient
        colors={['rgba(0,0,0,0.85)', 'rgba(0,0,0,0.1)']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      />
      <View style={{ position: 'absolute', left: 18, top: 18, bottom: 18, right: 96, justifyContent: 'space-between' }}>
        <View style={{ gap: 5 }}>
          <T w="d8" s={22} lh={1.05} ls={-0.02} color="#FFFFFF">
            {t}
          </T>
          <T w="b5" s={12.5} lh={1.35} color="rgba(255,255,255,0.85)">
            {s}
          </T>
        </View>
        <View style={{ alignSelf: 'flex-start', height: 32, paddingHorizontal: 13, borderRadius: 16, backgroundColor: c.accent, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <T w="b7" s={12.5} color={c.accentInk}>
            Order now
          </T>
          <Icon name="arrow_forward" size={16} color={c.accentInk} />
        </View>
      </View>
    </Press>
  );
}

/** 232pt card used by "Fastest near you" and "Top rated". */
function RailCard({ r, onPress }: { r: Restaurant; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={r.name} scale={0.98} style={{ width: 232, gap: 8 }}>
      <View style={{ width: 232, height: 130, borderRadius: 18, overflow: 'hidden', backgroundColor: c.surface2 }}>
        <Image source={{ uri: r.img }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" transition={200} />
        {r.promo ? (
          <View style={{ position: 'absolute', left: 10, top: 10, height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: c.accent, justifyContent: 'center' }}>
            <T w="b7" s={11.5} color={c.accentInk}>
              {r.promo}
            </T>
          </View>
        ) : null}
        <View style={{ position: 'absolute', right: 10, bottom: 10, height: 24, paddingHorizontal: 8, borderRadius: 12, backgroundColor: c.bg, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <Icon name="star" size={13} fill />
          <T w="b7" s={11.5}>
            {ratingText(r)}
          </T>
        </View>
      </View>
      <View style={{ gap: 2, paddingHorizontal: 2 }}>
        <T w="b7" s={15} numberOfLines={1}>
          {r.name}
        </T>
        <T w="b5" s={12.5} className="text-text-3">
          {r.time + ' min · ' + feeLabel(r.fee)}
        </T>
      </View>
    </Press>
  );
}

/** "All restaurants" card: 176pt photo with promo, favourite, time and closed overlay. */
function RestCard({ r, fav, closed, onPress }: { r: Restaurant; fav: boolean; closed: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ opacity: closed ? 0.6 : 1 }}>
      <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={r.name} scale={0.98} style={{ gap: 10 }}>
        <View style={{ width: '100%', height: 176, borderRadius: 22, overflow: 'hidden', backgroundColor: c.surface2 }}>
          <Image source={{ uri: r.img }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" transition={200} />
          <LinearGradient
            colors={['rgba(0,0,0,0.25)', 'rgba(0,0,0,0)']}
            locations={[0, 0.45]}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          />
          {r.promo ? (
            <View style={{ position: 'absolute', left: 12, top: 12, height: 28, paddingHorizontal: 11, borderRadius: 14, backgroundColor: c.accent, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Icon name="sell" size={15} color={c.accentInk} />
              <T w="b7" s={12} color={c.accentInk}>
                {r.promo}
              </T>
            </View>
          ) : null}
          <View style={{ position: 'absolute', right: 12, bottom: 12, height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: c.bg, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="schedule" size={15} />
            <T w="b7" s={12}>
              {r.time + ' min'}
            </T>
          </View>
          {closed ? (
            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
              <T w="b7" s={14} color="#FFFFFF">
                Closed now · schedule for later
              </T>
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, paddingHorizontal: 2 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <T w="b7" s={17}>
              {r.name}
            </T>
            <T w="b5" s={13} className="text-text-3">
              {r.cuisine + ' · ' + priceLevel(r.price) + ' · ' + mi(r.dist) + ' · ' + feeLabel(r.fee)}
            </T>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <View style={{ height: 26, paddingHorizontal: 9, borderRadius: 13, backgroundColor: c.surface2, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              <Icon name="star" size={14} fill />
              <T w="b7" s={12.5}>
                {ratingText(r)}
              </T>
            </View>
            <T w="b5" s={11} className="text-text-3">
              {compact(r.reviews)}
            </T>
          </View>
        </View>
      </Press>
      {/* Favourite — a sibling over the photo so it isn't nested inside the card's button. */}
      <Pressable
        onPress={() => {
          haptic('select');
          useEats.getState().toggleFav(r.id);
        }}
        accessibilityRole="button"
        accessibilityLabel={fav ? 'Remove from favourites' : 'Save to favourites'}
        hitSlop={6}
        style={{ position: 'absolute', right: 12, top: 12, width: 38, height: 38, borderRadius: 19, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        {Platform.OS === 'ios' ? <BlurView intensity={18} tint="dark" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.42)' }} />
        <Icon name="favorite" size={20} fill={fav} color={fav ? c.accent : '#FFFFFF'} />
      </Pressable>
    </View>
  );
}

/** Dish search result row. */
function DishRow({ d, onPress }: { d: Dish; onPress: () => void }) {
  const { c } = useTheme();
  const rr = restById(d.rid);
  return (
    <FadeUp duration={380}>
      <Press
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={d.name + ', ' + rr.name}
        scale={1}
        activeBg={c.surface3}
        haptic="select"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: c.surface2 }}>
        <Thumb img={d.img} logo={rr.logo} width={56} height={56} radius={14} iconSize={21} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T w="b7" s={14.5} numberOfLines={1}>
            {d.name}
          </T>
          <T w="b5" s={12.5} className="text-text-3">
            {rr.name + ' · ' + money(d.price)}
          </T>
        </View>
        <Icon name="add_circle" size={24} />
      </Press>
    </FadeUp>
  );
}
