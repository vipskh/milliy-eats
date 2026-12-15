import { Image } from 'expo-image';
import { tr } from '@/i18n';
import { eatsOn } from '@/services/eatsApi';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { SheetFooter } from '@/components/sheet/Sheet';
import { Checkbox, Radio } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { DISHES, dishById, extrasOf, FLAGL, hasSpice, restById, sizesOf } from '@/data/eats';
import { Thumb, withAlpha } from '@/features/eats/ui';
import { useLayout } from '@/hooks/useLayout';
import { money } from '@/lib/format';
import { useEats } from '@/store/eats';
import { closeSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const HERO_H = 250;
const SPICES: ['Mild' | 'Medium' | 'Hot', IconName][] = [
  ['Mild', 'sentiment_satisfied'],
  ['Medium', 'local_fire_department'],
  ['Hot', 'whatshot'],
];

/** Item options sheet: photo, badges, size / spice / add-ons, note, pairings and the add-to-cart footer. */
export default function ItemSheet() {
  // reads module-level data that Eats on the server replaces in place (data/eats.ts): the React Compiler must not cache it
  'use no memo';
  const { c } = useTheme();
  const { sheetWidth } = useLayout();
  const item = useEats((s) => s.item);
  const iSize = useEats((s) => s.iSize);
  const iQty = useEats((s) => s.iQty);
  const iEx = useEats((s) => s.iEx);
  const iSpice = useEats((s) => s.iSpice);
  const iNote = useEats((s) => s.iNote);
  const set = useEats((s) => s.set);
  const [focus, setFocus] = useState(false);

  const d = dishById(item);
  const dr = restById(d.rid);
  const sizes = sizesOf(d);
  const extras = extrasOf(d);
  const si = Math.min(iSize, sizes.length - 1);
  const unit = d.price + sizes[si][1] + iEx.reduce((a, k) => a + (extras.find((e) => e[0] === k)?.[2] ?? 0), 0);
  const liked = 86 + (d.name.length % 12);
  const badges = [d.tag, ...d.flags.split(' ').filter(Boolean).map((f) => FLAGL[f])].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i);
  const pairs = DISHES.filter((x) => x.rid === d.rid && x.id !== d.id)
    .sort((a, b) => (a.sec === 'Drinks' || a.sec === 'Sides' ? -1 : 0) - (b.sec === 'Drinks' || b.sec === 'Sides' ? -1 : 0))
    .slice(0, 4);

  // The hero buttons live above the sheet's drag area, and follow the content as it scrolls.
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({ onScroll: (e) => (y.value = e.contentOffset.y) });
  const overlay = useAnimatedStyle(() => ({ transform: [{ translateY: -Math.max(0, y.value) }] }));

  const toggleEx = (k: string) =>
    set({ iEx: iEx.includes(k) ? iEx.filter((x) => x !== k) : iEx.length >= 3 ? iEx : [...iEx, k] });

  // `radial-gradient(circle at 30% 30%, --accent-soft, transparent 60%)` over the surface gradient.
  const rx = sheetWidth * 0.3;
  const ry = HERO_H * 0.3;
  const rr = Math.hypot(sheetWidth - rx, HERO_H - ry);

  return (
    <>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0, flexShrink: 1 }}>
        <View style={{ height: HERO_H, backgroundColor: c.surface2 }}>
          {d.img ? (
            <Image source={{ uri: d.img }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
          ) : (
            <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <Svg width={sheetWidth} height={HERO_H} style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient id="ish" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor={c.surface2} />
                    <Stop offset="1" stopColor={c.surface3} />
                  </LinearGradient>
                  <RadialGradient id="isr" cx={rx} cy={ry} r={rr} fx={rx} fy={ry} gradientUnits="userSpaceOnUse">
                    <Stop offset="0" stopColor={c.accentSoft} />
                    <Stop offset="0.6" stopColor={withAlpha(c.accentSoft, 0)} />
                  </RadialGradient>
                </Defs>
                <Rect x={0} y={0} width={sheetWidth} height={HERO_H} fill="url(#ish)" />
                <Rect x={0} y={0} width={sheetWidth} height={HERO_H} fill="url(#isr)" />
              </Svg>
              <Icon name={dr.logo} size={96} weight={300} color={c.text3} />
            </View>
          )}
        </View>

        <View style={{ paddingTop: 18, paddingHorizontal: 20, paddingBottom: 22, gap: 12 }}>
          <T w="b6" s={12.5} className="text-text-3">
            {dr.name}
          </T>
          <T w="d8" s={27} lh={1.05} ls={-0.025} style={{ marginTop: -6 }}>
            {d.name}
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {badges.map((l) => (
              <View key={l} style={{ height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: c.accentSoft, justifyContent: 'center' }}>
                <T w="b7" s={11.5} color={c.accentText}>
                  {l}
                </T>
              </View>
            ))}
          </View>
          <T w="b5" s={14.5} lh={1.5} className="text-text-2">
            {d.desc}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <T w="b7" s={18}>
              {money(d.price)}
            </T>
            {/* the demo's made-up "96% liked (170)": with the server there is no such number for a dish, so none is shown */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, display: eatsOn ? 'none' : 'flex' }}>
              <Icon name="thumb_up" size={16} fill color={c.text3} />
              <T w="b6" s={13} className="text-text-3">
                {liked + '% liked (' + (40 + d.name.length * 13) + ')'}
              </T>
            </View>
            {d.kcal ? (
              <T w="b6" s={13} className="text-text-3">
                {d.kcal + ' kcal'}
              </T>
            ) : null}
          </View>

          {sizes.length > 1 ? (
            <>
              <GroupTitle
                title="Choose size"
                right={
                  <View style={{ height: 22, paddingHorizontal: 9, borderRadius: 11, backgroundColor: c.inv, justifyContent: 'center' }}>
                    <T w="b7" s={10.5} color={c.invInk}>
                      Required
                    </T>
                  </View>
                }
              />
              <View style={{ borderRadius: 20, overflow: 'hidden', gap: 1, backgroundColor: c.line }}>
              {sizes.map(([l, p], i) => (
                <OptionRow key={l} onPress={() => set({ iSize: i })} role="radio" checked={si === i}>
                  <Radio on={si === i} />
                  <T w="b6" s={15} style={{ flex: 1 }}>
                    {l}
                  </T>
                  <T w="b5" s={13.5} className="text-text-3">
                    {p > 0 ? '+' + money(p) : p < 0 ? '-' + money(-p) : 'Included'}
                  </T>
                </OptionRow>
              ))}
              </View>
            </>
          ) : null}

          {hasSpice(d) ? (
            <>
              <GroupTitle title="Spice level" />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {SPICES.map(([l, icon]) => {
                  const a = iSpice === l;
                  return (
                    <Animated.View
                      key={l}
                      style={{ flex: 1, borderRadius: 16, backgroundColor: a ? c.inv : c.surface2, transitionProperty: 'backgroundColor', transitionDuration: 220 }}>
                      <Press
                        onPress={() => set({ iSpice: l })}
                        haptic="select"
                        scale={0.96}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: a }}
                        style={{ height: 64, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                        <Icon name={icon} size={21} color={a ? c.invInk : c.text1} />
                        <T w="b6" s={13} color={a ? c.invInk : c.text1}>
                          {l}
                        </T>
                      </Press>
                    </Animated.View>
                  );
                })}
              </View>
            </>
          ) : null}

          {extras.length ? (
            <>
              <GroupTitle
                title="Add-ons"
                right={
                  <T w="b6" s={12.5} className="text-text-3">
                    {iEx.length + ' of 3 selected'}
                  </T>
                }
              />
              <View style={{ borderRadius: 20, overflow: 'hidden', gap: 1, backgroundColor: c.line }}>
                {extras.map(([k, l, p]) => (
                  <OptionRow key={k} onPress={() => toggleEx(k)} role="checkbox" checked={iEx.includes(k)}>
                    <Checkbox on={iEx.includes(k)} size={24} radius={8} />
                    <T w="b6" s={15} style={{ flex: 1 }}>
                      {l}
                    </T>
                    <T w="b5" s={13.5} className="text-text-3">
                      {'+' + money(p)}
                    </T>
                  </OptionRow>
                ))}
              </View>
            </>
          ) : null}

          <GroupTitle
            title="Special instructions"
            right={
              <T w="b6" s={12} className="text-text-3">
                {iNote.length + '/120'}
              </T>
            }
          />
          <Animated.View
            style={{
              borderRadius: 16,
              borderWidth: 2,
              borderColor: focus ? c.text1 : 'transparent',
              backgroundColor: c.surface2,
              transitionProperty: 'borderColor',
              transitionDuration: 200,
            }}>
            <TextInput
              value={iNote}
              onChangeText={(v) => set({ iNote: v.slice(0, 120) })}
              onFocus={() => setFocus(true)}
              onBlur={() => setFocus(false)}
              multiline
              maxLength={120}
              placeholder={tr('e.g. No onions, sauce on the side')}
              placeholderTextColor={c.text3}
              selectionColor={c.text1}
              accessibilityLabel="Special instructions"
              style={{
                minHeight: 70,
                paddingTop: 13,
                paddingBottom: 13,
                paddingHorizontal: 15,
                fontFamily: 'Figtree_500Medium',
                fontSize: 15,
                lineHeight: 21.75,
                color: c.text1,
                textAlignVertical: 'top',
              }}
            />
          </Animated.View>

          <GroupTitle title="Goes well with" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 20 }}>
            {pairs.map((x) => (
              <View key={x.id} style={{ width: 136, gap: 6 }}>
                <View style={{ width: 136 }}>
                  <Thumb img={x.img} logo={dr.logo} width={136} height={96} radius={14} iconSize={36} />
                  <IconButton
                    icon="add"
                    label={'Add ' + x.name}
                    variant="bg"
                    size={32}
                    iconSize={19}
                    onPress={() => useEats.getState().quickAdd(x)}
                    style={{ position: 'absolute', right: 6, bottom: 6, boxShadow: '0px 3px 10px rgba(0,0,0,0.2)' }}
                  />
                </View>
                <T w="b6" s={13} lh={1.25} numberOfLines={2}>
                  {x.name}
                </T>
                <T w="b6" s={12.5} className="text-text-3">
                  {money(x.price)}
                </T>
              </View>
            ))}
          </ScrollView>
        </View>
      </Animated.ScrollView>

      {/* Handle + share/close over the photo (above the sheet's drag strip so they stay tappable). */}
      <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: 64, zIndex: 3 }, overlay]}>
        <View pointerEvents="none" style={{ position: 'absolute', top: 10, alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.75)' }} />
        <View pointerEvents="box-none" style={{ position: 'absolute', top: 16, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
          {/* the demo's made-up link (no dish pages on the web): only offline; an empty slot keeps Close on the right */}
          {eatsOn ? <View /> : <IconButton icon="ios_share" label="Share" variant="bg" size={40} iconSize={19} onPress={() => toast('Dish link copied', d.name + ' · ' + dr.name, 'link')} />}
          <IconButton icon="close" label="Close" variant="bg" size={40} iconSize={20} onPress={closeSheet} />
        </View>
      </Animated.View>

      <SheetFooter row style={{ gap: 10, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 58, paddingHorizontal: 6, borderRadius: 18, backgroundColor: c.surface2 }}>
          <Press
            onPress={() => set({ iQty: Math.max(1, iQty - 1) })}
            accessibilityRole="button"
            accessibilityLabel="Fewer"
            haptic="select"
            scale={0.92}
            style={{ width: 44, height: 46, borderRadius: 13, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="remove" size={20} />
          </Press>
          <T w="b7" s={17} center style={{ minWidth: 30 }}>
            {String(iQty)}
          </T>
          <Press
            onPress={() => set({ iQty: Math.min(20, iQty + 1) })}
            accessibilityRole="button"
            accessibilityLabel="More"
            haptic="select"
            scale={0.92}
            style={{ width: 44, height: 46, borderRadius: 13, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="add" size={20} />
          </Press>
        </View>
        <Press
          onPress={() => useEats.getState().addItem()}
          accessibilityRole="button"
          haptic="medium"
          scale={0.98}
          style={{ flex: 1, height: 58, paddingHorizontal: 18, borderRadius: 18, backgroundColor: c.inv, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Icon name="add_shopping_cart" size={20} color={c.invInk} />
          <T w="b7" s={16} color={c.invInk} numberOfLines={1}>
            {'Add ' + iQty + ' · ' + money(unit * iQty)}
          </T>
        </Press>
      </SheetFooter>
    </>
  );
}

function GroupTitle({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6 }}>
      <T w="d8" s={17}>
        {title}
      </T>
      {right}
    </View>
  );
}

function OptionRow({ children, onPress, role, checked }: { children: ReactNode; onPress: () => void; role: 'radio' | 'checkbox'; checked: boolean }) {
  const { c } = useTheme();
  return (
    <Press
      onPress={onPress}
      haptic="select"
      scale={1}
      activeBg={c.surface3}
      accessibilityRole={role}
      accessibilityState={{ checked }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 8, paddingHorizontal: 16, backgroundColor: c.surface2 }}>
      {children}
    </Press>
  );
}
