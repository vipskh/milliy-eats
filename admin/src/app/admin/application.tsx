import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, TextInput, View } from 'react-native';

import { Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { KIND_NAME, applyApi, docSource, type AppDoc, type AppKind, type CarModel, type DocPart, type DriverApp } from '@/features/admin/apply';
import { AButton, AdminSection, AdminStackScreen, AdminTitle, StatusPill } from '@/features/admin/ui';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

type DocAns = { status: AppDoc['status']; note: string };
type KindAns = { status: AppKind['status']; car_model_id: string; note: string };

/**
 * Milliy Admin · one driver's application: who and what car, every document photo (tap to see it whole) marked right or wrong with a
 * reason, each kind of work asked for with its class, then "Approve" (every needed photo right and a kind approved, as the server checks)
 * or "Send back" with the reason. The driver gets a push either way. A driver already working who asks for another kind is answered here
 * too (only the kinds).
 */
export default function AdminApplicationScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const uid = Number(useLocalSearchParams<{ id: string }>().id);
  const [app, setApp] = useState<DriverApp | null>(null);
  const [parts, setParts] = useState<DocPart[]>([]);
  const [models, setModels] = useState<CarModel[]>([]);
  const [docs, setDocs] = useState<Record<string, DocAns>>({});
  const [kinds, setKinds] = useState<Record<string, KindAns>>({});
  const [note, setNote] = useState('');
  const [big, setBig] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r, m] = await Promise.all([applyApi.list(), applyApi.models()]);
      const a = r.applications.find((x) => x.user_id === uid) ?? null;
      setApp(a);
      setParts(r.parts);
      setModels(m);
      if (a) {
        setDocs(Object.fromEntries(a.docs.map((d) => [d.part, { status: d.status, note: d.note }])));
        const want = [...new Set([...a.want_kinds, ...a.kinds.map((k) => k.kind)])];
        setKinds(
          Object.fromEntries(
            want.map((k) => {
              const have = a.kinds.find((x) => x.kind === k);
              return [k, { status: have?.status ?? 'pending', car_model_id: have?.car_model_id ?? '', note: have?.note ?? '' }];
            }),
          ),
        );
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Yuklanmadi', undefined, 'error');
    }
  }, [uid]);
  useEffect(() => {
    void load();
  }, [load]);

  const send = async (decision?: 'approved' | 'rejected') => {
    if (!app || busy) return;
    if (decision === 'rejected' && note.trim().length < 3) return toast('Qaytarish sababini yozing', 'Haydovchi uni ko‘radi', 'edit');
    const kindsOut = Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, { status: v.status, car_model_id: v.car_model_id, note: v.note }]));
    for (const [k, v] of Object.entries(kinds)) if (v.status === 'approved' && !v.car_model_id) return toast(KIND_NAME[k] + ': klassni tanlang', undefined, 'error');
    setBusy(true);
    try {
      await applyApi.answer(app.user_id, { docs, kinds: kindsOut, ...(decision ? { decision, note: note.trim() } : {}) });
      toast(decision === 'approved' ? 'Tasdiqlandi' : decision === 'rejected' ? 'Qaytarildi' : 'Saqlandi', app.full_name || app.name, 'check_circle');
      if (decision) router.back();
      else await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Saqlanmadi', undefined, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!app) {
    return (
      <AdminStackScreen>
        <AdminTitle title="Ariza" lede="Yuklanmoqda…" />
      </AdminStackScreen>
    );
  }
  const working = app.app_status === 'approved';
  const kv = (l: string, v: string) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 4 }}>
      <T w="b5" s={13.5} className="text-text-3">
        {l}
      </T>
      <T w="b6" s={13.5} style={{ flexShrink: 1, textAlign: 'right' }}>
        {v || '—'}
      </T>
    </View>
  );
  const input = [font('b6', 14), { height: 42, borderRadius: 12, paddingHorizontal: 12, backgroundColor: c.surface2, color: c.text1 }];

  return (
    <AdminStackScreen>
      <AdminTitle title={app.full_name || app.name || 'Haydovchi'} lede={'+' + app.phone + (app.app_note ? ' · ' + app.app_note : '')} />
      <View style={{ padding: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
        {kv('Mashina', [app.car_make, app.car_model, app.car_year].filter(Boolean).join(' '))}
        {kv('Davlat raqami', app.car_plate)}
        {kv('Rangi', app.car_color)}
        {kv('Haydovchilik staji', app.experience_years != null ? app.experience_years + ' yil' : '—')}
        {kv('Ish turlari', app.want_kinds.map((k) => KIND_NAME[k] ?? k).join(', '))}
      </View>

      {!working ? <AdminSection>{'Hujjatlar · ' + Object.values(docs).filter((d) => d.status === 'ok').length + ' / ' + parts.filter((p) => !p.optional).length}</AdminSection> : null}
      {!working
        ? parts.map((p) => {
            const d = docs[p.part];
            return (
              <View key={p.part} style={{ flexDirection: 'row', gap: 12, padding: 10, borderRadius: 16, borderWidth: 1, borderColor: d?.status === 'rejected' ? c.err : c.line }}>
                {d ? (
                  <Press onPress={() => setBig(p.part)} scale={0.96} accessibilityRole="imagebutton" accessibilityLabel={p.label}>
                    <Image source={docSource(app.user_id, p.part)} contentFit="cover" style={{ width: 96, height: 72, borderRadius: 10, backgroundColor: c.surface2 }} />
                  </Press>
                ) : (
                  <View style={{ width: 96, height: 72, borderRadius: 10, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="image" size={22} color={c.text3} />
                  </View>
                )}
                <View style={{ flex: 1, gap: 6 }}>
                  <T w="b6" s={13.5} numberOfLines={2}>
                    {p.label + (p.optional ? ' (ixtiyoriy)' : '')}
                  </T>
                  {d ? (
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <Chip label="To‘g‘ri" height={32} px={12} fontSize={12.5} on={d.status === 'ok'} onPress={() => setDocs({ ...docs, [p.part]: { status: 'ok', note: '' } })} />
                      <Chip label="Rad" height={32} px={12} fontSize={12.5} on={d.status === 'rejected'} onPress={() => setDocs({ ...docs, [p.part]: { status: 'rejected', note: d.note } })} />
                    </View>
                  ) : (
                    <T w="b5" s={12} className="text-text-3">
                      Yuklanmagan
                    </T>
                  )}
                  {d?.status === 'rejected' ? (
                    <TextInput value={d.note} onChangeText={(v) => setDocs({ ...docs, [p.part]: { ...d, note: v } })} placeholder="Nega? (haydovchi ko‘radi)" placeholderTextColor={c.text3} style={input} />
                  ) : null}
                </View>
              </View>
            );
          })
        : null}

      <AdminSection>Ish turlari va klass</AdminSection>
      {Object.entries(kinds).map(([k, v]) => (
        <View key={k} style={{ gap: 8, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: c.line }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T w="b7" s={14.5} style={{ flex: 1 }}>
              {KIND_NAME[k] ?? k}
            </T>
            <StatusPill label={v.status === 'approved' ? 'Ruxsat' : v.status === 'rejected' ? 'Rad' : 'Kutmoqda'} color={v.status === 'approved' ? c.ok : v.status === 'rejected' ? c.err : c.warn} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {models
              .filter((m) => (m.category || 'taxi') === k)
              .map((m) => (
                <Chip key={m.id} label={m.name} height={32} px={12} fontSize={12.5} on={v.car_model_id === m.id} onPress={() => setKinds({ ...kinds, [k]: { ...v, car_model_id: m.id, status: 'approved' } })} />
              ))}
            <Chip label="Rad etish" height={32} px={12} fontSize={12.5} on={v.status === 'rejected'} onPress={() => setKinds({ ...kinds, [k]: { ...v, status: 'rejected' } })} />
          </View>
        </View>
      ))}

      {working ? (
        <AButton label={busy ? 'Saqlanmoqda…' : 'Klasslarni saqlash'} icon="check" onPress={() => void send()} />
      ) : (
        <>
          <AdminSection>Qaror</AdminSection>
          <TextInput value={note} onChangeText={setNote} placeholder="Qaytarish sababi (haydovchi ko‘radi)" placeholderTextColor={c.text3} multiline style={[...input, { height: 72, paddingTop: 10 }]} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <AButton label="Qaytarish" icon="undo" tone="surface" onPress={() => void send('rejected')} />
            </View>
            <View style={{ flex: 1 }}>
              <AButton label={busy ? '…' : 'Tasdiqlash'} icon="check" onPress={() => void send('approved')} />
            </View>
          </View>
          <AButton label="Faqat belgilarni saqlash" tone="surface" onPress={() => void send()} />
        </>
      )}

      {/* a document photo, whole */}
      <Modal visible={!!big} transparent animationType="fade" onRequestClose={() => setBig(null)}>
        <Pressable onPress={() => setBig(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' }}>
          {big ? <Image source={docSource(app.user_id, big)} contentFit="contain" style={{ width: '100%', height: '80%' }} /> : null}
          <T w="b6" s={13} color="#FFFFFF" style={{ marginTop: 12 }}>
            {parts.find((p) => p.part === big)?.label ?? ''}
          </T>
        </Pressable>
      </Modal>
    </AdminStackScreen>
  );
}
