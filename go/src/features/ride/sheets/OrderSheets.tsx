import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { SheetBody, SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { Toggle } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { ORDER_OPTIONS, useL, useLangKey } from '@/lib/classinfo';
import { useRide } from '@/store/ride';
import { closeSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RideSheetHeader, SheetCTA } from './SheetParts';

/** "What do we tell the driver?": the special needs as switches (they cost nothing). */
export function SpecialSheet() {
  const { c } = useTheme();
  const L = useL();
  const k = useLangKey();
  const extras = useRide((s) => s.extras);
  const items = ORDER_OPTIONS.filter((o) => o.kind === 'special');
  return (
    <>
      <RideSheetHeader icon="accessible" title={L('What do we tell the driver?', 'Haydovchiga nima deylik?', 'Что сказать водителю?')} sub="" />
      <SheetBody>
        {items.map((o) => (
          <Press key={o.id} onPress={() => useRide.getState().toggleExtra(o.id)} scale={1} haptic="select" accessibilityRole="switch" accessibilityState={{ checked: extras.includes(o.id) }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, borderBottomWidth: 1, borderBottomColor: c.line }}>
            <T w="b5" s={16} style={{ flex: 1 }}>
              {o.label[k]}
            </T>
            <Toggle on={extras.includes(o.id)} />
          </Press>
        ))}
      </SheetBody>
      <SheetFooter>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center', paddingBottom: 10 }}>
          <Icon name="favorite" size={20} fill color="#E8573A" />
          <T w="b5" s={13.5}>
            {L('These wishes cost nothing extra', 'Bu istaklar uchun qo‘shimcha pul to‘lash shart emas', 'Эти пожелания не требуют доплаты')}
          </T>
        </View>
        <SheetCTA title={L('Done', 'Tayyor', 'Готово')} onPress={closeSheet} />
      </SheetFooter>
    </>
  );
}

/** A note for the driver (the entrance, the gate code...). */
export function NoteSheet() {
  const { c } = useTheme();
  const L = useL();
  const [text, setText] = useState(useRide.getState().orderNote);
  return (
    <>
      <RideSheetHeader icon="chat_bubble" title={L('Note for the driver', 'Haydovchiga izoh', 'Комментарий водителю')} sub="" />
      <SheetBody>
        <SheetIn delay={60}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={L('The entrance, the gate code, where to meet', 'Podyezd, eshik kodi, qayerda kutib olish', 'Подъезд, код домофона, где встретить')}
            placeholderTextColor={c.text3}
            multiline
            maxLength={200}
            accessibilityLabel="Note"
            style={[font('b5', 16), { minHeight: 110, borderRadius: 16, padding: 14, backgroundColor: c.surface2, color: c.text1, textAlignVertical: 'top' }]}
          />
        </SheetIn>
      </SheetBody>
      <SheetFooter>
        <SheetCTA
          title={L('Done', 'Tayyor', 'Готово')}
          onPress={() => {
            useRide.getState().setOrderNote(text.trim());
            closeSheet();
          }}
        />
      </SheetFooter>
    </>
  );
}

/** An order for another person: the driver calls that person at the pickup. */
export function ForOtherSheet() {
  const { c } = useTheme();
  const L = useL();
  const old = useRide((s) => s.forOther);
  const [name, setName] = useState(old?.name ?? '');
  const [phone, setPhone] = useState(old?.phone ?? '+998 ');
  const field = [font('b6', 15), { height: 48, borderRadius: 14, paddingHorizontal: 14, backgroundColor: c.surface2, color: c.text1 }] as const;
  const done = () => {
    if (name.trim().length < 2 || phone.replace(/\D/g, '').length < 9) {
      toast(L('Name and phone', 'Ism va telefon', 'Имя и телефон'), L('Enter who is riding', 'Kim ketishini kiriting', 'Укажите, кто поедет'), 'person_add');
      return;
    }
    useRide.getState().setForOther({ name: name.trim(), phone: phone.trim() });
    closeSheet();
  };
  return (
    <>
      <RideSheetHeader icon="person_add" title={L('Order for someone else', 'Boshqa odam nomiga buyurtma', 'Заказать для другого человека')} sub={L('The driver will call this person', 'Haydovchi shu odamga qo‘ng‘iroq qiladi', 'Водитель позвонит этому человеку')} />
      <SheetBody>
        <SheetIn delay={60}>
          <View style={{ gap: 8 }}>
            <TextInput value={name} onChangeText={setName} placeholder={L('Name', 'Ism', 'Имя')} placeholderTextColor={c.text3} accessibilityLabel="Name" style={field} />
            <TextInput value={phone} onChangeText={setPhone} placeholder="+998 90 123 45 67" placeholderTextColor={c.text3} keyboardType="phone-pad" accessibilityLabel="Phone" style={field} />
          </View>
        </SheetIn>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title={L('Done', 'Tayyor', 'Готово')} onPress={done} />
        {old ? (
          <Press
            onPress={() => {
              useRide.getState().setForOther(null);
              closeSheet();
            }}
            scale={0.97}
            accessibilityRole="button"
            style={{ height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <T w="b6" s={14}>
              {L('Order for myself', 'O‘zim uchun', 'Заказать для себя')}
            </T>
          </Press>
        ) : null}
      </SheetFooter>
    </>
  );
}
