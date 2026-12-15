import { router } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { tr } from '@/i18n';
import { SheetBody, SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { Icon } from '@/components/ui/icon';
import { font, T } from '@/components/ui/text';
import { fmtDay, useHallBookings, useHallPick } from '@/data/halls';
import { useStudioData, useStudioPick } from '@/data/studios';
import { money } from '@/lib/format';
import { closeSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RideSheetHeader, SheetCTA, SheetLabel } from './SheetParts';

/** Book the service picked at this studio on the day picked: what it is, a note (as the hall's request sheet, with the service for the guests). */
export default function StudioRequestSheet() {
  const { c } = useTheme();
  const pickedId = useStudioPick((s) => s.id);
  const item = useStudioPick((s) => s.item);
  const h = useStudioData((s) => s.studios).find((x) => x.id === pickedId);
  const price = h?.priceList.find((x) => x.name === item)?.price ?? 0;
  const from = useHallPick((s) => s.bookFrom);
  const [note, setNote] = useState('');

  const [busy, setBusy] = useState(false);
  const book = async () => {
    if (!h || !from || busy) return;
    setBusy(true);
    // a studio is booked for one day
    const b = await useHallBookings.getState().add({ hallId: h.id, from, to: from, guests: 0, note: note.trim(), item });
    setBusy(false);
    if (!b) return;
    void useStudioData.getState().load();
    closeSheet();
    toast('Booked ' + b.number, h.name + ' · ' + fmtDay(from), 'event_available');
    setTimeout(() => router.push('/hall-bookings' as never), 250);
  };

  return (
    <>
      <RideSheetHeader icon="event" title={h?.name ?? ''} sub={from ? fmtDay(from) : ''} />
      <SheetBody>
        <SheetIn delay={60}>
          <SheetLabel>Service</SheetLabel>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 18, backgroundColor: c.surface2 }}>
            <Icon name={h?.icon ?? 'photo_camera'} size={22} />
            <T w="b7" s={15.5} style={{ flex: 1 }} numberOfLines={2}>
              {item}
            </T>
            <T w="d8" s={16} tnum>
              {money(price)}
            </T>
          </View>
        </SheetIn>
        <SheetIn delay={100}>
          <SheetLabel>Note</SheetLabel>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder={tr('The time, the place, anything else')}
            placeholderTextColor={c.text3}
            multiline
            accessibilityLabel="Note"
            style={[font('b5', 15), { minHeight: 80, borderRadius: 16, padding: 14, backgroundColor: c.surface2, color: c.text1, textAlignVertical: 'top' }]}
          />
        </SheetIn>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title="Book" onPress={book} dim={!from || !item || busy} />
      </SheetFooter>
    </>
  );
}
