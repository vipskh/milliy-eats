import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Modal, Pressable, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';

import { FadeUp, TypingDots } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import type { IconName } from '@/components/ui/icon-glyphs';
import { Screen, useBottomPad, useTopPad } from '@/components/ui/layout';
import { IconButton, Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { AssistantMark, RichText, StatusLine, SuggestionCard } from '@/features/assistant/ui';
import { useKeyboardShown } from '@/hooks/useKeyboardShown';
import { useLayout } from '@/hooks/useLayout';
import { supportImageSource } from '@/services/assistant';
import { useT, type I18nKey } from '@/lib/i18n';
import { useAssistant, type AssistantMessage } from '@/store/assistant';
import { useTheme } from '@/theme/ThemeProvider';

/** What is asked most (this app's own: the server gives the AI this app's tools). */
const SUGGESTIONS: { icon: IconName; key: I18nKey }[] = [
  { icon: 'help', key: 'supQ1' },
  { icon: 'workspace_premium', key: 'supQ2' },
  { icon: 'account_balance_wallet', key: 'supQ3' },
  { icon: 'receipt_long', key: 'supQ4' },
  { icon: 'sell', key: 'supQ5' },
  { icon: 'support_agent', key: 'supQ6' },
];

/**
 * Milliy Assistant — Milliy Go's support chat (go/src/app/assistant.tsx) in Milliy Driver: the AI answers from the account with this app's
 * tools (taxi-server src/aitools.js) and hands the chat to the operators when it cannot help; their answers come into it.
 */
export default function AssistantScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const top = useTopPad();
  const bottom = useBottomPad();
  const kb = useKeyboardShown();
  // Short viewports (iPhone Duo unfolded is 594pt tall, landscape phones) get a compact empty state.
  const { short } = useLayout();
  const t = useT();
  const mode = useAssistant((s) => s.mode);
  const messages = useAssistant((s) => s.messages);
  const streaming = useAssistant((s) => s.streaming);
  const support = useAssistant((s) => s.support);
  const operatorName = [...messages].reverse().find((m) => m.role === 'operator')?.name;
  const [draft, setDraft] = useState('');
  const list = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    void useAssistant.getState().init();
    void useAssistant.getState().sync();
  }, []);
  // with the operators: their answers come by a live note and a push; asking every 15 s too while this screen is open (a dropped socket)
  useEffect(() => {
    if (support !== 'waiting' && support !== 'operator') return;
    const id = setInterval(() => void useAssistant.getState().sync(), 15000);
    return () => clearInterval(id);
  }, [support]);

  const send = (text: string) => {
    if (!text.trim() || streaming) return;
    void useAssistant.getState().send(text);
    setDraft('');
  };

  const subtitle =
    support === 'waiting'
      ? t('supWaiting')
      : support === 'operator'
        ? (operatorName ? operatorName + ' · ' : '') + 'Milliy Support'
        : mode === 'live'
          ? t('supSub')
          : mode === 'offline'
            ? t('supOffline')
            : t('supConnecting');

  const header = (
    <View style={{ paddingTop: top, paddingHorizontal: 16, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <IconButton icon="arrow_back" label={t('back')} iconSize={22} onPress={() => router.back()} />
      <AssistantMark size={40} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T w="b7" s={16}>
          {t('supAssistant')}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: support === 'waiting' ? c.warn : mode === 'live' ? c.ok : mode === 'offline' ? c.warn : c.text3 }} />
          <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
            {subtitle}
          </T>
        </View>
      </View>
      {messages.length ? <IconButton icon="add" label={t('supNew')} iconSize={22} onPress={() => useAssistant.getState().reset()} /> : <View style={{ width: 44 }} />}
    </View>
  );

  const footer = (
    <View style={{ paddingTop: 8, paddingHorizontal: 16, paddingBottom: kb ? 10 : bottom, flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        onSubmitEditing={() => send(draft)}
        submitBehavior="submit"
        returnKeyType="send"
        multiline
        maxLength={2000}
        placeholder={t('supPlaceholder')}
        placeholderTextColor={c.text3}
        selectionColor={c.text1}
        cursorColor={c.text1}
        accessibilityLabel={t('supPlaceholder')}
        maxFontSizeMultiplier={1.3}
        style={[
          font('b5', 15, 1.35),
          { flex: 1, minWidth: 0, minHeight: 48, maxHeight: 132, borderRadius: 24, backgroundColor: c.surface2, paddingHorizontal: 18, paddingTop: 13, paddingBottom: 13, color: c.text1 },
        ]}
      />
      {streaming ? (
        <IconButton icon="stop_circle" label={t('supStop')} size={48} iconSize={26} fill onPress={() => useAssistant.getState().stop()} />
      ) : (
        <IconButton icon="arrow_upward" label={t('supSend')} variant="inv" size={48} iconSize={21} disabled={!draft.trim()} style={{ opacity: draft.trim() ? 1 : 0.4 }} onPress={() => send(draft)} />
      )}
    </View>
  );

  return (
    <Screen header={header} footer={footer} scroll={false} keyboard>
      <ScrollView
        // Remount between chat and empty state so a "New chat" doesn't keep the old scroll offset.
        key={messages.length ? 'chat' : 'empty'}
        ref={list}
        style={{ flex: 1 }}
        contentContainerStyle={
          messages.length ? { padding: 16, gap: 14 } : { flexGrow: 1, paddingHorizontal: 20, paddingVertical: short ? 14 : 24, gap: short ? 10 : 14, justifyContent: 'center' }
        }
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        onContentSizeChange={() => messages.length && list.current?.scrollToEnd({ animated: true })}>
        {messages.length ? (
          <>
            <T w="b5" s={12} lh={1.45} center className="text-text-3" style={{ paddingHorizontal: 24 }}>
              {t('supNote')}
            </T>
            {messages.map((m) =>
              m.role === 'user' ? <UserBubble key={m.id} m={m} /> : m.role === 'operator' ? <OperatorBubble key={m.id} m={m} /> : <AssistantBubble key={m.id} m={m} />,
            )}
          </>
        ) : (
          <>
            <FadeUp style={{ alignItems: 'center', gap: short ? 4 : 6 }}>
              {short ? <AssistantMark size={40} /> : <AssistantMark size={44} hero />}
              <T w="d8" s={short ? 24 : 28} lh={1.08} ls={-0.03} center style={short ? { marginTop: 6 } : null}>
                {t('supHi')}
              </T>
              <T w="b5" s={14.5} lh={1.45} center className="text-text-2" style={{ maxWidth: 300 }}>
                {t('supLede')}
              </T>
            </FadeUp>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: short ? 4 : 10 }}>
              {SUGGESTIONS.map((s, i) => (
                <SuggestionCard key={s.key} icon={s.icon} text={t(s.key)} delay={120 + i * 50} compact={short} onPress={() => send(t(s.key))} />
              ))}
            </View>
            {mode === 'offline' ? (
              <FadeUp delay={480} style={{ flexDirection: 'row', gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: c.line }}>
                <Icon name="info" size={18} color={c.text3} />
                <T w="b5" s={12.5} lh={1.45} className="text-text-3" style={{ flex: 1 }}>
                  {t('supOfflineNote')}
                </T>
              </FadeUp>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

/** The person → --inv bubble (20/20/6/20), like the trip chat. */
function UserBubble({ m }: { m: AssistantMessage }) {
  const { c } = useTheme();
  return (
    <FadeUp duration={320} style={{ alignItems: 'flex-end' }}>
      <View style={{ maxWidth: '82%', paddingVertical: 10, paddingHorizontal: 14, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderBottomRightRadius: 6, borderBottomLeftRadius: 20, backgroundColor: c.inv }}>
        <T w="b5" s={15} lh={1.4} color={c.invInk}>
          {m.text}
        </T>
      </View>
    </FadeUp>
  );
}

/** Assistant → mark + --surface-2 bubble (20/20/20/6) with live status, then shortcuts or an error. */
/** A person of Milliy's support answering in the chat: their initials and name over the bubble, set apart from the AI's by an accent edge. */
function OperatorBubble({ m }: { m: AssistantMessage }) {
  const { c } = useTheme();
  const t = useT();
  const name = m.name || 'Milliy';
  const ini = name
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <FadeUp duration={320} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
        <T w="b7" s={11.5} color={c.accentInk}>
          {ini}
        </T>
      </View>
      <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-start', gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T w="b7" s={12.5}>
            {name}
          </T>
          <View style={{ height: 18, paddingHorizontal: 7, borderRadius: 9, backgroundColor: c.accentSoft, justifyContent: 'center' }}>
            <T w="b7" s={10.5} color={c.accentText}>
              {t('supBadge')}
            </T>
          </View>
        </View>
        {m.img && m.sid ? <ChatPhoto id={m.sid} /> : null}
        {m.text ? (
        <View
          accessibilityLabel={name + ', Milliy Support: ' + m.text}
          style={{ maxWidth: '94%', paddingVertical: 11, paddingHorizontal: 14, borderTopLeftRadius: 6, borderTopRightRadius: 20, borderBottomRightRadius: 20, borderBottomLeftRadius: 20, backgroundColor: c.surface2, borderWidth: 1.5, borderColor: c.accent }}>
          <RichText text={m.text} color={c.text1} />
        </View>
        ) : null}
      </View>
    </FadeUp>
  );
}

/** A photo an operator sent (the server gives it only to this chat's person): a square in the chat, full screen on a tap. */
function ChatPhoto({ id }: { id: number }) {
  const { c } = useTheme();
  const t = useT();
  const top = useTopPad();
  const [src, setSrc] = useState<{ uri: string; headers: Record<string, string> } | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let off = false;
    void supportImageSource(id).then((s) => {
      if (!off) setSrc(s);
    });
    return () => {
      off = true;
    };
  }, [id]);
  return (
    <>
      <Press
        onPress={() => setOpen(true)}
        scale={0.98}
        accessibilityRole="imagebutton"
        accessibilityLabel={t('supPhoto')}
        style={{ width: 220, height: 220, borderRadius: 18, overflow: 'hidden', backgroundColor: c.surface2, borderWidth: 1.5, borderColor: c.accent }}>
        {src ? <Image source={src} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} /> : null}
      </Press>
      <Modal visible={open} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', justifyContent: 'center' }}>
          {src ? <Image source={src} style={{ width: '100%', height: '82%' }} contentFit="contain" /> : null}
          <View style={{ position: 'absolute', top: top + 8, right: 16 }}>
            <IconButton icon="close" label={t('supClose')} variant="bg" size={44} iconSize={22} onPress={() => setOpen(false)} />
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

function AssistantBubble({ m }: { m: AssistantMessage }) {
  const { c } = useTheme();
  const t = useT();
  const live = m.state === 'streaming';
  return (
    <FadeUp duration={320} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
      <AssistantMark size={28} />
      <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-start', gap: 8 }}>
        <View
          accessibilityLabel={m.text || m.status || t('supAssistant')}
          // list rows (flex: 1 text) measured wrong inside a shrink-wrapped bubble on Android: the text overflowed the bubble, so lists get a definite width
          style={{ ...(/^\s*(?:[-•*]|\d+\.)\s/m.test(m.text) ? { width: '94%' } : { maxWidth: '94%' }), paddingVertical: 11, paddingHorizontal: 14, borderTopLeftRadius: 6, borderTopRightRadius: 20, borderBottomRightRadius: 20, borderBottomLeftRadius: 20, backgroundColor: c.surface2, gap: 10 }}>
          {m.text ? <RichText text={m.text} color={c.text1} caret={live && !m.status} /> : null}
          {live && m.status ? <StatusLine label={m.status} /> : null}
          {live && !m.text && !m.status ? (
            <View style={{ flexDirection: 'row', gap: 4, paddingVertical: 4 }}>
              <TypingDots color={c.text2} />
            </View>
          ) : null}
          {!live && !m.text ? (
            <T w="b5" s={14} className="text-text-3">
              {m.state === 'stopped' ? t('supStopped') : t('supNoAnswer')}
            </T>
          ) : null}
        </View>
        {m.state === 'stopped' && m.text ? (
          <T w="b5" s={12} className="text-text-3">
            {t('supStopped')}
          </T>
        ) : null}
        {m.state === 'error' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Icon name="error" size={16} color={c.err} />
            <T w="b5" s={13} lh={1.4} color={c.err} style={{ flexShrink: 1 }}>
              {m.error || t('supNoReach')}
            </T>
            <Press onPress={() => useAssistant.getState().retry(m.id)} scale={0.95} accessibilityRole="button" accessibilityLabel={t('supTryAgain')} style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: c.surface2, justifyContent: 'center' }}>
              <T w="b7" s={12.5}>
                {t('supTryAgain')}
              </T>
            </Press>
          </View>
        ) : null}
      </View>
    </FadeUp>
  );
}
