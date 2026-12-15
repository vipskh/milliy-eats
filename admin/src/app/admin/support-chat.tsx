import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Screen, ScreenHeader, useBottomPad } from '@/components/ui/layout';
import { IconButton } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { StatusPill } from '@/features/admin/ui';
import { agoShort, supportApi, type SupportChat, type SupportMsg } from '@/features/admin/support';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const NAME_KEY = 'milliy.admin.operator';

/**
 * Milliy Admin · one chat handed to the operators: the passenger's messages, the AI's answers, and the operator's — the answer typed at
 * the bottom goes into the passenger's chat at once (a live note and a push). The operator's name (shown to the passenger) is kept on
 * this phone. "Close" ends the chat for the operators.
 */
export default function AdminSupportChatScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const bottom = useBottomPad();
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const [chat, setChat] = useState<SupportChat | null>(null);
  const [msgs, setMsgs] = useState<SupportMsg[]>([]);
  const [draft, setDraft] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<ScrollViewInstance>(null);

  const load = useCallback(async () => {
    try {
      const r = await supportApi.chat(id);
      setChat(r.chat);
      setMsgs(r.messages);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Yuklanmadi', undefined, 'error');
    }
  }, [id]);
  useEffect(() => {
    void load();
    void AsyncStorage.getItem(NAME_KEY).then((n) => n && setName(n));
    // the passenger may write meanwhile
    const t = setInterval(() => void load(), 10000);
    return () => clearInterval(t);
  }, [load]);

  const send = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    if (name.trim().length < 2) return toast('Ismingizni yozing', 'Mijoz uni javob ustida ko‘radi', 'badge');
    setBusy(true);
    try {
      await AsyncStorage.setItem(NAME_KEY, name.trim());
      await supportApi.reply(id, text, name.trim());
      setDraft('');
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Yuborilmadi', undefined, 'error');
    } finally {
      setBusy(false);
    }
  };
  // closing: the passenger's next question starts a new chat
  const close = async () => {
    await supportApi.close(id).catch(() => {});
    toast('Suhbat yopildi', undefined, 'task_alt');
    router.back();
  };

  const who = (m: SupportMsg) => (m.role === 'user' ? chat?.name || '+' + chat?.phone : m.role === 'operator' ? m.name : m.role === 'ai' ? 'AI' : 'Milliy');
  return (
    <Screen
      scroll={false}
      keyboard
      header={<ScreenHeader title={chat ? chat.name || '+' + chat.phone : 'Suhbat'} right={<IconButton icon="task_alt" label="Yopish" onPress={() => void close()} />} />}
      footer={
        <View style={{ paddingTop: 8, paddingHorizontal: 16, paddingBottom: bottom, gap: 8, borderTopWidth: 1, borderTopColor: c.line }}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Ismingiz (mijoz ko‘radi)"
            placeholderTextColor={c.text3}
            style={[font('b6', 13.5), { height: 36, paddingHorizontal: 14, borderRadius: 12, backgroundColor: c.surface2, color: c.text1 }]}
          />
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              multiline
              maxLength={2000}
              placeholder="Javob yozing…"
              placeholderTextColor={c.text3}
              style={[font('b5', 15, 1.35), { flex: 1, minHeight: 48, maxHeight: 132, borderRadius: 24, backgroundColor: c.surface2, paddingHorizontal: 18, paddingTop: 13, paddingBottom: 13, color: c.text1 }]}
            />
            <IconButton icon="arrow_upward" label="Yuborish" variant="inv" size={48} iconSize={21} disabled={!draft.trim() || busy} style={{ opacity: draft.trim() ? 1 : 0.4 }} onPress={() => void send()} />
          </View>
        </View>
      }>
      <ScrollView ref={list} style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 12 }} onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}>
        {chat?.topic ? (
          <View style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: 16, backgroundColor: c.surface2 }}>
            <Icon name="flag" size={18} color={c.text3} />
            <T w="b5" s={13} lh={1.4} className="text-text-2" style={{ flex: 1 }}>
              {chat.topic}
            </T>
            <StatusPill label={chat.status === 'waiting' ? 'Kutmoqda' : chat.status === 'operator' ? 'Javob berilgan' : chat.status} color={chat.status === 'waiting' ? c.warn : c.ok} />
          </View>
        ) : null}
        {msgs.map((m) => {
          const mine = m.role === 'operator';
          const user = m.role === 'user';
          return (
            <View key={m.id} style={{ alignItems: user ? 'flex-start' : 'flex-end', gap: 3 }}>
              <T w="b6" s={11.5} className="text-text-3">
                {who(m) + ' · ' + agoShort(m.at)}
              </T>
              <View
                style={{
                  maxWidth: '86%',
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  borderRadius: 18,
                  backgroundColor: mine ? c.inv : user ? c.surface2 : c.bg,
                  borderWidth: user || mine ? 0 : 1,
                  borderColor: c.line,
                }}>
                <T w="b5" s={14.5} lh={1.4} color={mine ? c.invInk : c.text1}>
                  {m.img ? '📷 Photo' + (m.text ? ' · ' + m.text : '') : m.text}
                </T>
              </View>
            </View>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
