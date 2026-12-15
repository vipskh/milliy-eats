import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { SheetBody, SheetFooter, SheetHandle } from '@/components/sheet/Sheet';
import { Radio, Toggle } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { ESORTS, type Diet } from '@/data/eats';
import { DEFAULT_FILTERS, filteredRestaurants, useEats, type EFilters } from '@/store/eats';
import { closeSheet } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const DIETS: Diet[] = ['Vegetarian', 'Vegan', 'Gluten-free', 'Halal'];
const QUICK: { k: 'offers' | 'fast' | 'top' | 'free'; l: string; icon: IconName }[] = [
  { k: 'offers', l: 'Offers & deals', icon: 'sell' },
  { k: 'fast', l: 'Under 30 minutes', icon: 'bolt' },
  { k: 'top', l: 'Rated 4.7 and up', icon: 'star' },
  { k: 'free', l: '$0 delivery fee', icon: 'two_wheeler' },
];

/** Eats "Filters & sort" sheet. Changes apply live; the CTA shows how many restaurants match. */
export default function EatsFilterSheet() {
  const { c } = useTheme();
  const eFil = useEats((s) => s.eFil);
  const eCat = useEats((s) => s.eCat);
  const eQ = useEats((s) => s.eQ);
  const setFilter = useEats((s) => s.setFilter);
  const toggleFilterArr = useEats((s) => s.toggleFilterArr);
  const n = filteredRestaurants({ eCat, eQ, eFil }).length;

  return (
    <>
      {/* Header sits above the sheet's drag strip; only Reset takes touches so the rest still drags. */}
      <View pointerEvents="box-none" style={{ zIndex: 3, paddingTop: 8, paddingHorizontal: 20, paddingBottom: 8, gap: 10 }}>
        <View pointerEvents="none">
          <SheetHandle />
        </View>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View pointerEvents="none" style={{ flex: 1 }}>
            <T w="d8" s={24} ls={-0.02}>
              Filters & sort
            </T>
          </View>
          <Press
            onPress={() => useEats.getState().set({ eFil: DEFAULT_FILTERS })}
            accessibilityRole="button"
            scale={0.95}
            style={{ height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: c.surface2, justifyContent: 'center' }}>
            <T w="b6" s={13}>
              Reset
            </T>
          </Press>
        </View>
      </View>

      <SheetBody style={{ paddingTop: 4, paddingBottom: 16, gap: 12 }}>
        <GroupTitle title="Sort by" />
        <View style={{ borderRadius: 20, overflow: 'hidden', gap: 1, backgroundColor: c.line }}>
          {ESORTS.map((l) => (
            <Row key={l} onPress={() => setFilter({ sort: l })} role="radio" checked={eFil.sort === l}>
              <Radio on={eFil.sort === l} />
              <T w="b6" s={15} style={{ flex: 1 }}>
                {l}
              </T>
            </Row>
          ))}
        </View>

        <GroupTitle title="Price range" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[1, 2, 3].map((p) => {
            const a = eFil.price.includes(p);
            return (
              <ChipCell key={p} on={a} onPress={() => toggleFilterArr('price', p)} style={{ flex: 1 }} height={46} radius={14} label={'$'.repeat(p)}>
                <T w="d8" s={15} ls={0.08} color={a ? c.invInk : c.text1}>
                  {'$'.repeat(p)}
                </T>
              </ChipCell>
            );
          })}
        </View>

        <GroupTitle title="Dietary" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {DIETS.map((l) => {
            const a = eFil.diet.includes(l);
            return (
              <ChipCell key={l} on={a} onPress={() => toggleFilterArr('diet', l)} height={40} radius={20} px={16} label={l}>
                <T w="b6" s={13.5} color={a ? c.invInk : c.text1}>
                  {l}
                </T>
              </ChipCell>
            );
          })}
        </View>

        <GroupTitle title="Quick filters" />
        <View style={{ borderRadius: 20, overflow: 'hidden', gap: 1, backgroundColor: c.line }}>
          {QUICK.map((q) => (
            <Row key={q.k} onPress={() => setFilter({ [q.k]: !eFil[q.k] } as Partial<EFilters>)} role="switch" checked={eFil[q.k]}>
              <Icon name={q.icon} size={21} />
              <T w="b6" s={15} style={{ flex: 1 }}>
                {q.l}
              </T>
              <Toggle on={eFil[q.k]} />
            </Row>
          ))}
        </View>
      </SheetBody>

      <SheetFooter>
        <Button title={n ? 'Show ' + n + ' result' + (n === 1 ? '' : 's') : 'No matches — adjust filters'} radius={16} fontSize={16.5} onPress={closeSheet} />
      </SheetFooter>
    </>
  );
}

function GroupTitle({ title }: { title: string }) {
  return (
    <View style={{ paddingTop: 6 }}>
      <T w="d8" s={17}>
        {title}
      </T>
    </View>
  );
}

function Row({ children, onPress, role, checked }: { children: ReactNode; onPress: () => void; role: 'radio' | 'switch'; checked: boolean }) {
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

/** Chip whose background cross-fades like the design (`transition: background 220ms`). */
function ChipCell({
  on,
  onPress,
  height,
  radius,
  px,
  label,
  style,
  children,
}: {
  on: boolean;
  onPress: () => void;
  height: number;
  radius: number;
  px?: number;
  label: string;
  style?: { flex: number };
  children: ReactNode;
}) {
  const { c } = useTheme();
  return (
    <Animated.View style={[{ borderRadius: radius, backgroundColor: on ? c.inv : c.surface2, transitionProperty: 'backgroundColor', transitionDuration: 220 }, style]}>
      <Press
        onPress={onPress}
        haptic="select"
        scale={0.96}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: on }}
        style={{ height, paddingHorizontal: px ?? 0, alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </Press>
    </Animated.View>
  );
}
