import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';

import { Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { AButton, AdminSection, AdminStackScreen, AdminTitle, AToggle } from '@/features/admin/ui';
import { supportApi, type AiSettings } from '@/features/admin/support';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Milliy Admin · AI assistant: on or off, the Gemini model, and the API key — pasted here, tried with Gemini before it is kept, kept
 * encrypted on the server and never shown again (only its last 4 characters). Off or without a key every passenger message goes to the
 * operators (Support).
 */
export default function AdminAiScreen() {
  const { c } = useTheme();
  const [s, setS] = useState<AiSettings | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  // removing the key takes two taps (the console has no confirm sheet)
  const [arm, setArm] = useState(false);

  useEffect(() => {
    supportApi
      .ai()
      .then(setS)
      .catch((e) => toast(e instanceof Error ? e.message : 'Yuklanmadi', undefined, 'error'));
  }, []);

  const save = async (b: Parameters<typeof supportApi.saveAi>[0], ok?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      setS(await supportApi.saveAi(b));
      if (b.key) setKey('');
      if (ok) toast(ok, undefined, 'check_circle');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Saqlanmadi', undefined, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminStackScreen>
      <AdminTitle title="AI assistant" lede="Mijozlarga Gemini javob beradi. Yordam bera olmasa, suhbat Support’ga operatorga o‘tadi." />

      <Press
        onPress={() => s && void save({ on: !s.on }, s.on ? 'AI o‘chirildi' : 'AI yoqildi')}
        scale={0.98}
        haptic="select"
        accessibilityRole="switch"
        accessibilityState={{ checked: !!s?.on }}
        accessibilityLabel="AI assistant"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.line }}>
        <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: s?.on && s.has_key ? c.accent : c.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="chat_bubble" size={22} color={s?.on && s.has_key ? c.accentInk : c.text3} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T w="b7" s={14.5}>
            {s?.on ? 'AI javob beradi' : 'AI o‘chirilgan'}
          </T>
          <T w="b5" s={12.5} className="text-text-3">
            {!s ? '…' : !s.has_key ? 'Kalit yo‘q: hamma savollar operatorga boradi' : s.on ? 'Yordam bera olmasa, operatorga o‘tadi' : 'Hamma savollar operatorga boradi'}
          </T>
        </View>
        <AToggle on={!!s?.on} />
      </Press>

      <AdminSection>Model</AdminSection>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(s?.models ?? []).map((m) => (
          <Chip key={m} label={m.includes('pro') ? 'Pro · aqlliroq, qimmatroq' : 'Flash · tez, arzon'} on={s?.model === m} onPress={() => void save({ model: m }, 'Model saqlandi')} />
        ))}
      </View>

      <AdminSection>Gemini API kaliti</AdminSection>
      {s?.has_key ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
          <Icon name="key" size={20} />
          <T w="b6" s={14} style={{ flex: 1 }}>
            {'Saqlangan · …' + (s.last4 ?? '????') + (s.from === 'secret' ? ' (server sozlamasi)' : '')}
          </T>
          {s.from === 'admin' ? (
            <Press
              onPress={() => {
                if (!arm) {
                  setArm(true);
                  return toast('Yana bir bosing', 'Kalit o‘chadi va savollar operatorga boradi', 'delete');
                }
                setArm(false);
                void save({ remove: true }, 'Kalit o‘chirildi');
              }}
              scale={0.9}
              accessibilityRole="button"
              accessibilityLabel={arm ? 'O‘chirishni tasdiqlash' : 'Kalitni o‘chirish'}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {arm ? (
                <T w="b7" s={12.5} color={c.err}>
                  Tasdiqlang
                </T>
              ) : null}
              <Icon name="delete" size={20} color={c.err} />
            </Press>
          ) : null}
        </View>
      ) : null}
      <TextInput
        value={key}
        onChangeText={setKey}
        placeholder={s?.has_key ? 'Yangi kalit bilan almashtirish' : 'AIza… kalitini shu yerga joylang'}
        placeholderTextColor={c.text3}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        style={[font('b6', 15), { height: 52, borderRadius: 16, paddingHorizontal: 16, backgroundColor: c.surface2, color: c.text1 }]}
      />
      <AButton label={busy ? 'Tekshirilmoqda…' : 'Tekshirib saqlash'} icon="check" onPress={() => key.trim() && void save({ key: key.trim() }, 'Kalit ishlaydi va saqlandi')} />
      <T w="b5" s={12} lh={1.45} className="text-text-3">
        Kalit Google AI Studio’da olinadi. Saqlashdan oldin Gemini’da tekshiriladi, serverda shifrlangan holda turadi va qayta ko‘rsatilmaydi.
      </T>
    </AdminStackScreen>
  );
}
