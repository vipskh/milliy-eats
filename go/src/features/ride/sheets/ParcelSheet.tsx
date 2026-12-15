import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { tr } from '@/i18n';
import { SheetBody, SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { useRide, type ParcelSize } from '@/store/ride';
import { closeSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RideSheetHeader, SheetCTA, SheetLabel } from './SheetParts';

const SIZES: { id: ParcelSize; label: string }[] = [
  { id: 'doc', label: 'Document' },
  { id: 'small', label: 'Small' },
  { id: 'medium', label: 'Medium' },
  { id: 'large', label: 'Large' },
];

/** Delivery and cargo: who receives the parcel, how big it is and what it is (the courier calls the receiver). */
export default function ParcelSheet() {
  const { c } = useTheme();
  const old = useRide((s) => s.parcel);
  const [name, setName] = useState(old?.name ?? '');
  const [phone, setPhone] = useState(old?.phone ?? '+998 ');
  const [size, setSize] = useState<ParcelSize>(old?.size ?? 'small');
  const [note, setNote] = useState(old?.note ?? '');

  const done = () => {
    if (name.trim().length < 2 || phone.replace(/\D/g, '').length < 9) {
      toast('Receiver name', 'Enter the name and phone number of the receiver', 'person');
      return;
    }
    useRide.getState().setParcel({ name: name.trim(), phone: phone.trim(), size, note: note.trim() });
    closeSheet();
    // the order goes on to the pickup spot
    useRide.getState().confirmVehicle();
  };

  const field = [font('b6', 15), { height: 48, borderRadius: 14, paddingHorizontal: 14, backgroundColor: c.surface2, color: c.text1 }] as const;

  return (
    <>
      <RideSheetHeader icon="package_2" title="Parcel details" sub="The courier will call the receiver" />
      <SheetBody>
        <SheetIn delay={60}>
          <SheetLabel>Receiver</SheetLabel>
          <View style={{ gap: 8 }}>
            <TextInput value={name} onChangeText={setName} placeholder={tr('Receiver name')} placeholderTextColor={c.text3} accessibilityLabel="Receiver name" style={field} />
            <TextInput value={phone} onChangeText={setPhone} placeholder="+998 90 123 45 67" placeholderTextColor={c.text3} keyboardType="phone-pad" accessibilityLabel="Receiver phone" style={field} />
          </View>
        </SheetIn>
        <SheetIn delay={100}>
          <SheetLabel>Size</SheetLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {SIZES.map((s) => (
              <Press
                key={s.id}
                onPress={() => setSize(s.id)}
                scale={0.96}
                haptic="select"
                accessibilityRole="radio"
                accessibilityState={{ selected: size === s.id }}
                style={{ height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: size === s.id ? c.inv : c.surface2, justifyContent: 'center' }}>
                <T w="b6" s={14} color={size === s.id ? c.invInk : c.text1}>
                  {s.label}
                </T>
              </Press>
            ))}
          </View>
        </SheetIn>
        <SheetIn delay={140}>
          <SheetLabel>What are you sending?</SheetLabel>
          <TextInput value={note} onChangeText={setNote} placeholder={tr('Documents, a gift…')} placeholderTextColor={c.text3} accessibilityLabel="What are you sending" style={field} />
        </SheetIn>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title="Continue" onPress={done} />
      </SheetFooter>
    </>
  );
}
