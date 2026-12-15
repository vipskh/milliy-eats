import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';

import { TypingDots } from '@/components/motion';
import { Screen, useBottomPad, useTopPad } from '@/components/ui/layout';
import { Initials } from '@/components/ui/misc';
import { IconButton, Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { QUICK_REPLIES } from '@/data/misc';
import { carLabel, DRIVER } from '@/data/vehicles';
import { useKeyboardShown } from '@/hooks/useKeyboardShown';
import { useLive } from '@/services/live';
import { taxiOn } from '@/services/taxi';
import { useTx } from '@/i18n';
import { useRide, type ChatMsg } from '@/store/ride';
import { useTheme } from '@/theme/ThemeProvider';

/** Chat with the assigned driver (anonymised in-app messaging). */
export default function ChatScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const top = useTopPad();
  const bottom = useBottomPad();
  const msgs = useRide((s) => s.msgs);
  const typing = useRide((s) => s.typing);
  const veh = useRide((s) => s.veh);
  const [draft, setDraft] = useState('');
  const tx = useTx();
  const kb = useKeyboardShown();
  const list = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    useRide.getState().markChatRead();
    if (!taxiOn) return;
    // the taxi server: the driver's messages, now and every few seconds while the screen is open
    void useRide.getState().loadChat();
    // with the live socket up a new message is announced (hooks/useSimulation): then only every 15 s, as a safety net
    let n = 0;
    const iv = setInterval(() => {
      if (!useLive.getState().up || ++n % 6 === 0) void useRide.getState().loadChat();
    }, 2500);
    return () => clearInterval(iv);
  }, []);

  const toEnd = () => list.current?.scrollToEnd({ animated: true });

  const send = (text: string) => {
    if (!text.trim()) return;
    useRide.getState().send(text);
    setDraft('');
  };

  const openCall = () => {
    if (taxiOn) {
      const phone = useRide.getState().booking?.driver?.phone;
      if (phone) void Linking.openURL('tel:+' + phone);
      return;
    }
    useRide.getState().startCall();
    router.push('/call');
  };

  const header = (
    <View
      style={{
        paddingTop: top,
        paddingHorizontal: 16,
        paddingBottom: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderBottomWidth: 1,
        borderBottomColor: c.line,
      }}>
      <IconButton icon="arrow_back" label="Back" iconSize={22} onPress={() => router.back()} />
      <Initials text={DRIVER.ini} size={42} fontSize={14} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T w="b7" s={16}>
          {DRIVER.first}
        </T>
        <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
          {carLabel(veh) + ' · ' + DRIVER.plate}
        </T>
      </View>
      <IconButton icon="call" label="Call" iconSize={21} fill onPress={openCall} />
    </View>
  );

  const footer = (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ paddingVertical: 8, paddingHorizontal: 16, gap: 8 }}>
        {QUICK_REPLIES.map((l) => (
          <Press
            key={l}
            onPress={() => send(l)}
            scale={0.95}
            accessibilityRole="button"
            accessibilityLabel={l}
            style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: c.lineStrong, justifyContent: 'center' }}>
            <T w="b6" s={13.5} numberOfLines={1}>
              {l}
            </T>
          </Press>
        ))}
      </ScrollView>
      <View style={{ paddingTop: 6, paddingHorizontal: 16, paddingBottom: kb ? 10 : bottom, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={() => send(draft)}
          submitBehavior="submit"
          returnKeyType="send"
          placeholder={tx('Message ' + DRIVER.first)}
          placeholderTextColor={c.text3}
          selectionColor={c.text1}
          accessibilityLabel={'Message ' + DRIVER.first}
          maxFontSizeMultiplier={1.3}
          style={[
            font('b5', 15),
            { flex: 1, minWidth: 0, height: 48, borderRadius: 24, backgroundColor: c.surface2, paddingHorizontal: 18, paddingVertical: 0, color: c.text1 },
          ]}
        />
        <IconButton icon="arrow_upward" label="Send" variant="inv" size={48} iconSize={21} onPress={() => send(draft)} />
      </View>
    </View>
  );

  return (
    <Screen header={header} footer={footer} scroll={false} keyboard>
      <ScrollView
        ref={list}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        onContentSizeChange={toEnd}
        onLayout={toEnd}>
        <View style={{ alignSelf: 'center', maxWidth: 280, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.surface2 }}>
          <T w="b5" s={12} lh={1.45} center className="text-text-3">
            Messages are anonymised — your phone number stays private.
          </T>
        </View>
        {msgs.map((m, i) => (
          <Bubble key={m.id ?? i} m={m} />
        ))}
        {typing ? (
          <View
            accessibilityLabel={DRIVER.first + ' is typing'}
            style={{
              alignSelf: 'flex-start',
              flexDirection: 'row',
              gap: 4,
              paddingVertical: 14,
              paddingHorizontal: 16,
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              borderBottomRightRadius: 20,
              borderBottomLeftRadius: 6,
              backgroundColor: c.surface2,
            }}>
            <TypingDots color={c.text2} />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

/** Me → --inv bubble (20/20/6/20), driver → --surface-2 (20/20/20/6), time underneath. */
function Bubble({ m }: { m: ChatMsg }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: m.me ? 'flex-end' : 'flex-start', gap: 4 }}>
      <View
        style={{
          maxWidth: '78%',
          paddingVertical: 10,
          paddingHorizontal: 14,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          borderBottomRightRadius: m.me ? 6 : 20,
          borderBottomLeftRadius: m.me ? 20 : 6,
          backgroundColor: m.me ? c.inv : c.surface2,
        }}>
        <T w="b5" s={15} lh={1.4} color={m.me ? c.invInk : c.text1}>
          {m.t}
        </T>
      </View>
      <T w="b5" s={11} className="text-text-3">
        {m.time}
      </T>
    </View>
  );
}
