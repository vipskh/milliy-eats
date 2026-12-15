import { router } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { tr } from '@/i18n';
import { SheetBody, SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { fmtRange, useHallBookings, useHallData, useHallPick } from '@/data/halls';
import { closeSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RideSheetHeader, SheetCTA, SheetLabel } from './SheetParts';

/** Book the day that was picked at this hall: how many guests, a note. */
export default function HallRequestSheet() {
  const { c } = useTheme();
  const pickedId = useHallPick((s) => s.id);
  const h = useHallData((s) => s.halls).find((x) => x.id === pickedId);
  const from = useHallPick((s) => s.bookFrom);
  const to = useHallPick((s) => s.bookTo);
  const [guests, setGuests] = useState(200);
  const [note, setNote] = useState('');

  const [busy, setBusy] = useState(false);
  const book = async () => {
    if (!h || !from || busy) return;
    setBusy(true);
    const b = await useHallBookings.getState().add({ hallId: h.id, from, to: to ?? from, guests, note: note.trim() });
    setBusy(false);
    if (!b) return;
    closeSheet();
    toast('Booked ' + b.number, h.name + ' · ' + fmtRange(from, to), 'event_available');
    setTimeout(() => router.push('/hall-bookings' as never), 250);
  };

  return (
    <>
      <RideSheetHeader icon="event" title={h?.name ?? ''} sub={from ? fmtRange(from, to) : ''} />
      <SheetBody>
        <SheetIn delay={60}>
          <SheetLabel>Guests</SheetLabel>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 8, borderRadius: 18, backgroundColor: c.surface2 }}>
            <Press onPress={() => setGuests((g) => Math.max(10, g - 10))} scale={0.92} accessibilityRole="button" accessibilityLabel="Fewer" style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="remove" size={22} />
            </Press>
            <T w="d8" s={24} tnum>
              {String(guests)}
            </T>
            <Press onPress={() => setGuests((g) => Math.min(h?.capacity ?? 2000, g + 10))} scale={0.92} accessibilityRole="button" accessibilityLabel="More" style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="add" size={22} />
            </Press>
          </View>
          {h ? (
            <View style={{ flexDirection: 'row', gap: 4, paddingTop: 6 }}>
              <T w="b5" s={12} className="text-text-3">
                Guests up to
              </T>
              <T w="b6" s={12} className="text-text-3" tnum>
                {String(h.capacity)}
              </T>
            </View>
          ) : null}
        </SheetIn>
        <SheetIn delay={100}>
          <SheetLabel>Note</SheetLabel>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder={tr('What else should the hall know?')}
            placeholderTextColor={c.text3}
            multiline
            accessibilityLabel="Note"
            style={[font('b5', 15), { minHeight: 80, borderRadius: 16, padding: 14, backgroundColor: c.surface2, color: c.text1, textAlignVertical: 'top' }]}
          />
        </SheetIn>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title="Book" onPress={book} dim={!from || busy} />
      </SheetFooter>
    </>
  );
}
