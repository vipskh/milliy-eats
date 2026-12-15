import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { agoShort, staffApi, type StaffRow } from '@/features/admin/support';
import { AButton, AdminSection, AdminStackScreen, AdminTitle, AToggle, StatusPill } from '@/features/admin/ui';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Milliy Admin · Staff: support operators (the Support website) and admins, each with their own login. Add one (login, name shown to the
 * passengers, role, password); switch one off (signed out at once); give a new password (it unlocks a locked login too).
 */
export default function AdminStaffScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const [list, setList] = useState<StaffRow[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ login: '', name: '', password: '', role: 'support' as 'support' | 'admin' });
  const [pwFor, setPwFor] = useState<number | null>(null);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : 'Xatolik', undefined, 'error');

  const load = useCallback(async () => {
    try {
      setList((await staffApi.list()).staff);
    } catch (e) {
      fail(e);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await staffApi.add({ ...f, login: f.login.trim().toLowerCase(), name: f.name.trim() });
      toast('Xodim qo‘shildi', f.login.trim().toLowerCase() + ' · ' + (f.role === 'admin' ? 'admin' : 'operator'), 'person_add');
      setF({ login: '', name: '', password: '', role: 'support' });
      setAdding(false);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const update = async (s: StaffRow, b: Parameters<typeof staffApi.update>[1], ok: string) => {
    try {
      await staffApi.update(s.id, b);
      toast(ok, s.name, 'check_circle');
      await load();
    } catch (e) {
      fail(e);
    }
  };

  const input = [font('b6', 15), { height: 48, borderRadius: 14, paddingHorizontal: 14, backgroundColor: c.surface2, color: c.text1 }];
  return (
    <AdminStackScreen>
      <AdminTitle title="Xodimlar" lede="Operatorlar Support saytida, adminlar shu ilovada o‘z logini bilan ishlaydi." />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <AButton label={adding ? 'Bekor qilish' : 'Xodim qo‘shish'} icon={adding ? 'close' : 'person_add'} tone={adding ? 'surface' : undefined} onPress={() => setAdding((a) => !a)} />
        </View>
        <View style={{ flex: 1 }}>
          <AButton label="Audit" icon="history" tone="surface" onPress={() => router.push('/admin/audit' as never)} />
        </View>
      </View>

      {adding ? (
        <View style={{ gap: 8 }}>
          <TextInput value={f.login} onChangeText={(v) => setF({ ...f, login: v })} placeholder="Login (masalan aziza)" placeholderTextColor={c.text3} autoCapitalize="none" autoCorrect={false} style={input} />
          <TextInput value={f.name} onChangeText={(v) => setF({ ...f, name: v })} placeholder="Ism (mijoz ko‘radi)" placeholderTextColor={c.text3} style={input} />
          <TextInput value={f.password} onChangeText={(v) => setF({ ...f, password: v })} placeholder="Parol (kamida 8 belgi)" placeholderTextColor={c.text3} secureTextEntry autoCapitalize="none" style={input} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label="Operator (Support sayti)" on={f.role === 'support'} onPress={() => setF({ ...f, role: 'support' })} />
            <Chip label="Admin" on={f.role === 'admin'} onPress={() => setF({ ...f, role: 'admin' })} />
          </View>
          <AButton label={busy ? 'Saqlanmoqda…' : 'Saqlash'} icon="check" onPress={() => void add()} />
        </View>
      ) : null}

      <AdminSection>{list ? list.length + ' ta xodim' : 'Yuklanmoqda…'}</AdminSection>
      {list?.map((s, i) => (
        <FadeUp key={s.id} duration={380} delay={Math.min(i, 8) * 30}>
          <View style={{ gap: 10, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.line, opacity: s.active ? 1 : 0.55 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: s.role === 'admin' ? c.inv : c.surface2, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={s.role === 'admin' ? 'admin_panel_settings' : 'support_agent'} size={20} color={s.role === 'admin' ? c.invInk : c.text1} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T w="b7" s={14.5} numberOfLines={1}>
                  {s.name}
                </T>
                <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
                  {s.login + ' · ' + (s.last_login_at ? 'kirgan ' + agoShort(s.last_login_at) + ' oldin' : 'hali kirmagan')}
                </T>
              </View>
              <StatusPill label={s.role === 'admin' ? 'Admin' : 'Operator'} color={s.role === 'admin' ? c.text1 : c.ok} />
              <Press
                onPress={() => void update(s, { active: !s.active }, s.active ? 'O‘chirildi' : 'Yoqildi')}
                scale={0.95}
                haptic="select"
                accessibilityRole="switch"
                accessibilityState={{ checked: !!s.active }}
                accessibilityLabel={s.name}>
                <AToggle on={!!s.active} />
              </Press>
            </View>
            {pwFor === s.id ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput value={pw} onChangeText={setPw} placeholder="Yangi parol" placeholderTextColor={c.text3} secureTextEntry autoCapitalize="none" style={[...input, { flex: 1 }]} />
                <AButton
                  label="Saqlash"
                  height={48}
                  onPress={() => {
                    void update(s, { password: pw }, 'Parol almashtirildi');
                    setPw('');
                    setPwFor(null);
                  }}
                />
              </View>
            ) : (
              <AButton label="Parolni almashtirish" icon="key" tone="surface" height={40} radius={12} size={13.5} onPress={() => setPwFor(s.id)} />
            )}
          </View>
        </FadeUp>
      ))}
    </AdminStackScreen>
  );
}
