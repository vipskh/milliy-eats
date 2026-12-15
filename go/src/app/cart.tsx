import { Image } from 'expo-image';
import { useNavigation, useRouter } from 'expo-router';
import { View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { Toggle } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { money } from '@/lib/format';
import { cartRestaurant, cartSubtotal, useEats, type CartLine } from '@/store/eats';
import { useTheme } from '@/theme/ThemeProvider';

export default function CartScreen() {
  // reads module-level data that Eats on the server replaces in place (data/eats.ts): the React Compiler must not cache it
  'use no memo';
  const router = useRouter();
  const navigation = useNavigation();
  const { c } = useTheme();
  const eCart = useEats((s) => s.eCart);
  const utensils = useEats((s) => s.utensils);
  const cr = cartRestaurant({ eCart });
  const sub = cartSubtotal({ eCart });
  const has = eCart.length > 0 && !!cr;

  /** "Add items": back to the cart's restaurant (pop if we came from it, otherwise open it). */
  const addMore = () => {
    if (!cr) return;
    const st = navigation.getState();
    const prev = st && st.index > 0 ? st.routes[st.index - 1] : undefined;
    const prevId = prev?.params && typeof prev.params === 'object' && 'id' in prev.params ? String((prev.params as { id: unknown }).id) : '';
    if (prev?.name === 'restaurant/[id]' && prevId === cr.id) router.back();
    else router.replace({ pathname: '/restaurant/[id]', params: { id: cr.id } });
  };

  const browse = () => {
    router.dismissAll();
    router.navigate('/(tabs)/eats');
  };

  return (
    <Screen
      header={<ScreenHeader title="Your cart" titleSize={18} />}
      contentStyle={{ paddingTop: 4, paddingBottom: 34, gap: 12 }}
      footer={
        has ? (
          <BottomBar>
            <Button title="Go to checkout" onPress={() => router.push('/checkout')} />
          </BottomBar>
        ) : undefined
      }>
      {has && cr ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Image source={{ uri: cr.img }} style={{ width: 52, height: 52, borderRadius: 14 }} contentFit="cover" transition={200} />
            <View style={{ flex: 1, gap: 2 }}>
              <T w="d8" s={22} lh={1.05} ls={-0.02}>
                {cr.name}
              </T>
              <T w="b5" s={13} className="text-text-3">
                {'Delivery in ' + cr.time + ' min'}
              </T>
            </View>
          </View>

          <View>
            {eCart.map((l) => (
              <CartRow key={l.key} line={l} />
            ))}
          </View>

          <Press
            onPress={addMore}
            accessibilityRole="button"
            scale={0.96}
            style={{ alignSelf: 'flex-start', height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: c.surface2, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="add" size={18} />
            <T w="b6" s={14}>
              Add items
            </T>
          </Press>

          <Press
            onPress={() => useEats.getState().set({ utensils: !utensils })}
            accessibilityRole="switch"
            accessibilityState={{ checked: utensils }}
            scale={1}
            haptic="select"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 62, paddingHorizontal: 2, borderBottomWidth: 1, borderBottomColor: c.line }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T w="b6" s={15}>
                Request utensils & napkins
              </T>
              <T w="b5" s={12.5} className="text-text-3">
                Only ask if you need them — it helps reduce waste
              </T>
            </View>
            <Toggle on={utensils} small />
          </Press>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 6 }}>
            <T w="b7" s={16}>
              Subtotal
            </T>
            <T w="b7" s={16}>
              {money(sub)}
            </T>
          </View>
        </>
      ) : (
        <View style={{ paddingVertical: 60, paddingHorizontal: 20, alignItems: 'center', gap: 10 }}>
          <Icon name="shopping_bag" size={56} weight={300} />
          <T w="d8" s={22} center>
            Your cart is empty
          </T>
          <T w="b5" s={14} center className="text-text-3">
            Add dishes from a restaurant to get started
          </T>
          <Button title="Browse restaurants" variant="secondary" height={52} fontSize={15} onPress={browse} style={{ marginTop: 8, paddingHorizontal: 20 }} />
        </View>
      )}
    </Screen>
  );
}

function CartRow({ line }: { line: CartLine }) {
  const { c } = useTheme();
  const { incLine, decLine } = useEats.getState();
  return (
    <FadeUp duration={460} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <Image source={{ uri: line.img }} style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: c.surface2 }} contentFit="cover" transition={200} />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <T w="b7" s={15}>
          {line.name}
        </T>
        <T w="b5" s={12.5} className="text-text-3">
          {line.opts}
        </T>
        <T w="b6" s={14}>
          {money(line.unit * line.qty)}
        </T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 36, paddingHorizontal: 3, borderRadius: 18, backgroundColor: c.surface2 }}>
        <Press
          onPress={() => decLine(line.key)}
          accessibilityRole="button"
          accessibilityLabel={line.qty > 1 ? 'Decrease' : 'Remove'}
          haptic="select"
          scale={0.9}
          style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={line.qty > 1 ? 'remove' : 'delete'} size={17} />
        </Press>
        <T w="b7" s={14} center style={{ minWidth: 24 }}>
          {String(line.qty)}
        </T>
        <Press
          onPress={() => incLine(line.key)}
          accessibilityRole="button"
          accessibilityLabel="Increase"
          haptic="select"
          scale={0.9}
          style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="add" size={17} />
        </Press>
      </View>
    </FadeUp>
  );
}
