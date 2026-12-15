import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { SheetBody, SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { font } from '@/components/ui/text';
import { RideSheetHeader, SheetCTA } from '@/features/ride/sheets/SheetParts';
import { RatingStars } from '@/features/trip/parts';
import { useL } from '@/lib/classinfo';
import { useEats } from '@/store/eats';
import { closeSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Rating a delivered Eats order: Milliy's note sheet (features/ride/sheets/OrderSheets.tsx NoteSheet: header, field, CTA) with Milliy's
 * stars (features/trip/parts RatingStars, the trip's rating). The stars are needed; the words are not.
 */
export default function EatsRateSheet() {
  const { c } = useTheme();
  const L = useL();
  const [stars, setStars] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!stars || busy) return;
    setBusy(true);
    const ok = await useEats.getState().sendReview(stars, text.trim() || undefined);
    setBusy(false);
    if (!ok) return;
    closeSheet();
    toast(L('Thanks for your review', 'Bahoingiz uchun rahmat', 'Спасибо за отзыв'), '★ ' + stars, 'favorite');
  };
  return (
    <>
      <RideSheetHeader icon="star" title={L('Rate your order', 'Buyurtmani baholang', 'Оцените заказ')} sub="" />
      <SheetBody>
        <SheetIn delay={60}>
          <View style={{ alignItems: 'center', paddingBottom: 14 }}>
            <RatingStars value={stars} onChange={setStars} />
          </View>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={L('A few words (optional)', 'Bir necha so‘z (ixtiyoriy)', 'Пару слов (необязательно)')}
            placeholderTextColor={c.text3}
            multiline
            maxLength={500}
            accessibilityLabel="Review"
            style={[font('b5', 16), { minHeight: 110, borderRadius: 16, padding: 14, backgroundColor: c.surface2, color: c.text1, textAlignVertical: 'top' }]}
          />
        </SheetIn>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title={busy ? L('Sending…', 'Yuborilmoqda…', 'Отправка…') : L('Send', 'Yuborish', 'Отправить')} onPress={() => void send()} />
      </SheetFooter>
    </>
  );
}
