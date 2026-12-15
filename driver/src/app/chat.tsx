import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';

import { Screen, useBottomPad, useTopPad } from '@/components/ui/layout';
import { Initials } from '@/components/ui/misc';
import { IconButton, Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { useKeyboardShown } from '@/hooks/useKeyboardShown';
import { ini } from '@/lib/format';
import { useT, type I18nKey } from '@/lib/i18n';
import type { ChatMsg } from '@/services/taxi';
import { useLive } from '@/services/live';
import { useDrive } from '@/store/drive';
import { useTheme } from '@/theme/ThemeProvider';

const QUICK: I18nKey[] = ['qrHere', 'qrTwoMin', 'qrWhere', 'qrCall'];

const clock = (s: number) => {
  const d = new Date(s * 1000);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};

/** Chat with the passenger of the trip in hand (the phone numbers stay hidden until the driver accepts). */
export default function ChatScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const top = useTopPad();
  const bottom = useBottomPad();
  const a = useDrive((s) => s.active);
  const msgs = useDrive((s) => s.chat);
  const [draft, setDraft] = useState('');
  const kb = useKeyboardShown();
  const list = useRef<ScrollViewInstance>(null);

  // the messages of this trip, now and every few seconds while the screen is open
  useEffect(() => {
    void useDrive.getState().loadChat();
    // with the live socket up a new message is announced (see _layout): then only every 15 s, as a safety net
    let n = 0;
    const iv = setInterval(() => {
      if (!useLive.getState().up || ++n % 6 === 0) void useDrive.getState().loadChat();
    }, 2500);
    return () => clearInterval(iv);
  }, []);
  // the trip ended (the passenger cancelled): nothing to talk about
  useEffect(() => {
    if (!a && router.canGoBack()) router.back();
  }, [a, router]);

  const toEnd = () => list.current?.scrollToEnd({ animated: true });
  const send = (text: string) => {
    if (!text.trim()) return;
    void useDrive.getState().sendChat(text);
    setDraft('');
  };
  const name = a?.passenger.name || t('passenger');

  const header = (
    <View style={{ paddingTop: top, paddingHorizontal: 16, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <IconButton icon="arrow_back" label={t('back')} iconSize={22} onPress={() => router.back()} />
      <Initials text={ini(name) || '?'} size={42} fontSize={14} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T w="b7" s={16} numberOfLines={1}>
          {name}
        </T>
        <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
          {a ? a.number + ' · ' + a.car.name : ''}
        </T>
      </View>
      <IconButton icon="call" label={t('call')} iconSize={21} fill onPress={() => a?.passenger.phone && Linking.openURL('tel:+' + a.passenger.phone)} />
    </View>
  );

  const footer = (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ paddingVertical: 8, paddingHorizontal: 16, gap: 8 }}>
        {QUICK.map((k) => (
          <Press
            key={k}
            onPress={() => send(t(k))}
            scale={0.95}
            accessibilityRole="button"
            accessibilityLabel={t(k)}
            style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: c.lineStrong, justifyContent: 'center' }}>
            <T w="b6" s={13.5} numberOfLines={1}>
              {t(k)}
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
          maxLength={500}
          placeholder={t('writeMessage')}
          placeholderTextColor={c.text3}
          selectionColor={c.text1}
          accessibilityLabel={t('writeMessage')}
          maxFontSizeMultiplier={1.3}
          style={[font('b5', 15), { flex: 1, minWidth: 0, height: 48, borderRadius: 24, backgroundColor: c.surface2, paddingHorizontal: 18, paddingVertical: 0, color: c.text1 }]}
        />
        <IconButton icon="arrow_upward" label={t('send')} variant="inv" size={48} iconSize={21} onPress={() => send(draft)} />
      </View>
    </View>
  );

  return (
    <Screen header={header} footer={footer} scroll={false} keyboard>
      <ScrollView ref={list} style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 10 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" onContentSizeChange={toEnd} onLayout={toEnd}>
        <View style={{ alignSelf: 'center', maxWidth: 280, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.surface2 }}>
          <T w="b5" s={12} lh={1.45} center className="text-text-3">
            {t('chatPrivacy')}
          </T>
        </View>
        {msgs.map((m) => (
          <Bubble key={m.id} m={m} />
        ))}
      </ScrollView>
    </Screen>
  );
}

/** Me → --inv bubble (20/20/6/20), the passenger → --surface-2 (20/20/20/6), time underneath. */
function Bubble({ m }: { m: ChatMsg }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: m.mine ? 'flex-end' : 'flex-start', gap: 4 }}>
      <View
        style={{
          maxWidth: '78%',
          paddingVertical: 10,
          paddingHorizontal: 14,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          borderBottomRightRadius: m.mine ? 6 : 20,
          borderBottomLeftRadius: m.mine ? 20 : 6,
          backgroundColor: m.mine ? c.inv : c.surface2,
        }}>
        <T w="b5" s={15} lh={1.4} color={m.mine ? c.invInk : c.text1}>
          {m.text}
        </T>
      </View>
      <T w="b5" s={11} className="text-text-3">
        {clock(m.at)}
      </T>
    </View>
  );
}
