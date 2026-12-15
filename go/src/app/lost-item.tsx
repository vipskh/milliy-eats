import { useRouter } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { tr } from '@/i18n';
import { Screen, ScreenHeader, useBottomPad } from '@/components/ui/layout';
import { Button } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { taxi, taxiOn } from '@/services/taxi';
import { DriverCard } from '@/features/trip/parts';
import { useTrip } from '@/features/trip/trip';
import { useRide } from '@/store/ride';
import { useAssistant } from '@/store/assistant';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const STEPS = [
  ['Call your driver', 'We’ll connect you on a private line. If they don’t answer, leave a short voicemail.'],
  ['Arrange a return', 'Agree on a time and place. A $15 return fee goes to the driver.'],
] as const;

/** Lost item help: always the last finished trip — only its driver is asked (the server allows no other). */
export default function LostItemScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const bottom = useBottomPad(34);
  const last = useRide((s) => s.trips.find((x) => x.status === 'done'));
  const t = useTrip(last?.id, 'first');

  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const report = async () => {
    if (taxiOn) {
      const bid = Number((t.id || '').slice(1));
      if (text.trim().length < 3 || !Number.isFinite(bid)) {
        toast('Nimani unutdingiz?', 'Qisqacha yozing', 'backpack');
        return;
      }
      setBusy(true);
      try {
        const { item } = await taxi.lostCreate(bid, text.trim());
        // it is a Support chat: the passenger goes to it; the driver's answer and the operator's come there
        if (item.chat_id) {
          useAssistant.getState().openSupport(String(item.chat_id), text.trim(), 'Murojaatingiz operatorga yuborildi. Haydovchidan ham so‘radik — javob shu suhbatga keladi.');
          router.replace('/assistant');
          return;
        }
      } catch (e) {
        setBusy(false);
        toast('Yuborilmadi', e instanceof Error ? e.message : 'Qayta urinib ko‘ring', 'error');
        return;
      }
    }
    router.back();
    toast('Report sent', 'We’ll reach out within 24 hours', 'backpack');
  };

  return (
    <Screen header={<ScreenHeader style={{ paddingBottom: 0 }} />} contentStyle={{ paddingTop: 12, paddingBottom: bottom, gap: 12 }}>
      <View style={{ gap: 6 }}>
        <T w="d8" s={32} lh={1.02} ls={-0.03}>
          Find a lost item
        </T>
        <T w="b5" s={14} lh={1.45} className="text-text-3">
          {taxiOn
            ? 'Write what you left. We ask the driver at once, and an operator answers you in the chat.'
            : 'The best way to get something back is to call your driver directly.'}
        </T>
      </View>

      {/* the demo's private line and return fee do not exist in the taxi: there the report goes to Milliy (the admin answers it) */}
      {taxiOn ? null : (
      <View style={{ gap: 12 }}>
        {STEPS.map(([title, body], i) => (
          <View key={title} style={{ flexDirection: 'row', gap: 14 }}>
            <View
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: i === 0 ? c.inv : c.surface3,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <T w="b7" s={14} color={i === 0 ? c.invInk : c.text1}>
                {String(i + 1)}
              </T>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2, paddingTop: 5 }}>
              <T w="b7" s={15}>
                {title}
              </T>
              <T w="b5" s={13} lh={1.45} className="text-text-2">
                {body}
              </T>
            </View>
          </View>
        ))}
      </View>
      )}

      <DriverCard ini={t.dini || 'K'} title={t.driver || 'Your driver'} sub={`${t.date} · ${t.dest}`} subSize={12.5} />

      {taxiOn ? (
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={tr('What did you leave in the car?')}
          placeholderTextColor={c.text3}
          multiline
          accessibilityLabel="What did you leave"
          style={[font('b5', 15), { minHeight: 90, borderRadius: 16, padding: 14, backgroundColor: c.surface2, color: c.text1, textAlignVertical: 'top' }]}
        />
      ) : null}
      {taxiOn ? null : <Button title="Call driver" icon="call" onPress={() => toast('Calling your driver', 'Masked line · stays private', 'call')} />}
      <Button title={taxiOn ? 'Send report' : 'Report item instead'} variant="secondary" height={52} fontSize={15} onPress={report} disabled={busy} />
    </Screen>
  );
}
