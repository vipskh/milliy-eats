import { useRouter } from 'expo-router';
import { useState } from 'react';
import { TextInput } from 'react-native';

import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { Button } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { font } from '@/components/ui/text';
import { useTx } from '@/i18n';
import { taxi } from '@/services/taxi';
import { useRide } from '@/store/ride';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** Report a safety issue: what felt wrong (about the trip in hand, if there is one). It goes to the service's administrators. */
export default function ReportScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const tx = useTx();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const ok = text.trim().length >= 3;

  const send = async () => {
    if (!ok || sending) return;
    setSending(true);
    try {
      await taxi.report({ text: text.trim(), booking_id: useRide.getState().booking?.id });
      toast('Report sent', 'We will look into it', 'report');
      router.back();
    } catch {
      toast('Couldn’t send', 'Check the connection and try again', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen
      keyboard
      header={<ScreenHeader title="Report a safety issue" />}
      footer={
        <BottomBar>
          <Button title="Send report" onPress={send} disabled={sending} dim={!ok} radius={16} fontSize={16.5} />
        </BottomBar>
      }>
      <T w="b5" s={14.5} lh={1.45} className="text-text-2">
        Tell us about anything that felt wrong
      </T>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder={tx('Describe what happened')}
        placeholderTextColor={c.text3}
        multiline
        maxLength={1000}
        textAlignVertical="top"
        selectionColor={c.text1}
        style={[font('b5', 15), { minHeight: 160, borderRadius: 18, backgroundColor: c.surface2, padding: 16, color: c.text1 }]}
      />
    </Screen>
  );
}
