import { useRouter } from 'expo-router';
import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import Animated from 'react-native-reanimated';

import { tr } from '@/i18n';
import { Radio } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, useTopPad } from '@/components/ui/layout';
import { Button, IconButton, Press } from '@/components/ui/press';
import { Eyebrow, font, T } from '@/components/ui/text';
import { COURIER_SIZES, courierPrice } from '@/data/misc';
import { PICKUP } from '@/data/places';
import { money } from '@/lib/format';
import { useRide } from '@/store/ride';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

export default function CourierScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const top = useTopPad();
  const [drop, setDrop] = useState('');
  const [size, setSize] = useState(1);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const ready = !!drop.trim() && !!name.trim();

  const request = () => {
    if (!ready) {
      toast('Almost there', 'Add a drop-off and recipient name', 'info');
      return;
    }
    useRide.getState().requestCourier(drop.trim(), name.trim());
    if (router.canDismiss()) router.dismissAll();
    router.navigate('/(tabs)');
  };

  return (
    <Screen
      keyboard
      header={
        <View style={{ paddingTop: top, paddingHorizontal: 16, flexDirection: 'row' }}>
          <IconButton icon="arrow_back" label="Back" iconSize={22} onPress={() => router.back()} />
        </View>
      }
      contentStyle={{ paddingTop: 12, paddingBottom: 20, gap: 12 }}
      footer={
        <BottomBar style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ gap: 2 }}>
            <T w="d8" s={22} lh={1} tnum>
              {money(courierPrice(size))}
            </T>
            <T w="b5" s={12} className="text-text-3">
              Arrives in ~45 min
            </T>
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Request courier" onPress={request} dim={!ready} />
          </View>
        </BottomBar>
      }>
      <T w="d8" s={32} lh={1} ls={-0.03}>
        Send a package
      </T>
      <T w="b5" s={14} className="text-text-3">
        Same-hour delivery across the city
      </T>

      <View style={{ marginTop: 4, flexDirection: 'row', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, borderWidth: 2, borderColor: c.text1 }}>
        <View style={{ alignItems: 'center', paddingVertical: 16 }}>
          <View style={{ width: 9, height: 9, borderRadius: 4.5, borderWidth: 2.5, borderColor: c.text1 }} />
          <View style={{ width: 2, flex: 1, minHeight: 12, backgroundColor: c.lineStrong, marginVertical: 3 }} />
          <View style={{ width: 9, height: 9, backgroundColor: c.text1 }} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <TextInput
            value={'Pickup · ' + PICKUP.short}
            editable={false}
            maxFontSizeMultiplier={1.3}
            style={[font('b5', 15), { height: 42, borderRadius: 10, backgroundColor: c.surface2, paddingHorizontal: 12, paddingVertical: 0, color: c.text2 }]}
          />
          <Input value={drop} onChangeText={setDrop} placeholder={tr('Drop-off address')} w="b6" style={{ height: 42, borderRadius: 10, paddingHorizontal: 12 }} returnKeyType="next" />
        </View>
      </View>

      <Eyebrow style={{ marginTop: 8 }}>Package size</Eyebrow>
      {COURIER_SIZES.map(([l, s, icon], i) => {
        const on = size === i;
        return (
          <Press
            key={l}
            onPress={() => setSize(i)}
            scale={0.98}
            haptic="select"
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${l}. ${s}`}>
            <Animated.View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                paddingVertical: 12,
                paddingHorizontal: 14,
                borderRadius: 16,
                borderWidth: 2,
                borderColor: on ? c.text1 : c.line,
                backgroundColor: on ? c.surface2 : 'transparent',
                transitionProperty: ['borderColor', 'backgroundColor'],
                transitionDuration: 200,
              }}>
              <Icon name={icon} size={26} />
              <View style={{ flex: 1, gap: 2 }}>
                <T w="b7" s={15}>
                  {l}
                </T>
                <T w="b5" s={12.5} className="text-text-3">
                  {s}
                </T>
              </View>
              <Radio on={on} />
            </Animated.View>
          </Press>
        );
      })}

      <Eyebrow style={{ marginTop: 8 }}>Recipient</Eyebrow>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Input value={name} onChangeText={setName} placeholder={tr('Name')} style={{ flex: 1, height: 50, borderRadius: 14, paddingHorizontal: 14 }} autoCapitalize="words" textContentType="name" />
        <Input
          value={phone}
          onChangeText={(t) => setPhone(t.replace(/[^\d+() -]/g, ''))}
          placeholder={tr('Phone')}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          style={{ flex: 1, height: 50, borderRadius: 14, paddingHorizontal: 14 }}
        />
      </View>
      <Input
        value={note}
        onChangeText={setNote}
        placeholder={tr('Notes for the courier (gate code, fragile…)')}
        multiline
        numberOfLines={2}
        lh={1.45}
        style={{ minHeight: 70, borderRadius: 14, paddingHorizontal: 14, paddingTop: 13, paddingBottom: 13, textAlignVertical: 'top' }}
      />
    </Screen>
  );
}

/** Filled input on --surface-2 (`border:none; background:var(--surface-2); font:500 15px var(--fb)`). */
function Input({ w = 'b5', lh, style, ...rest }: TextInputProps & { w?: 'b5' | 'b6'; lh?: number }) {
  const { c } = useTheme();
  return (
    <TextInput
      placeholderTextColor={c.text3}
      selectionColor={c.text1}
      cursorColor={c.text1}
      maxFontSizeMultiplier={1.3}
      {...rest}
      style={[font(w, 15, lh), { minWidth: 0, backgroundColor: c.surface2, paddingVertical: 0, color: c.text1 }, style]}
    />
  );
}
