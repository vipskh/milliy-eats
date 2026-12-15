import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { TextInput, View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { applyApi, type Vendor } from '@/features/admin/apply';
import { AButton, AdminStackScreen, AdminTitle, AToggle, StatusPill } from '@/features/admin/ui';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

type Filter = 'pending' | 'hall' | 'studio';

/**
 * Milliy Admin · Halls and studios (Milliy Biznes): new places wait for the admin (customers do not see them), approved or sent back with
 * the reason — the owner gets a push; any place can be hidden. Pending ones first.
 */
export default function AdminVendorsScreen() {
  const { c } = useTheme();
  const [list, setList] = useState<Vendor[] | null>(null);
  const [filter, setFilter] = useState<Filter>('pending');
  const [backFor, setBackFor] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const load = useCallback(async () => {
    try {
      setList(await applyApi.vendors());
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Yuklanmadi', undefined, 'error');
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast(ok, undefined, 'check_circle');
      setBackFor(null);
      setNote('');
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Saqlanmadi', undefined, 'error');
    }
  };

  const places = (list ?? []).filter((v) => (v.section ?? 'hall') === 'hall' || v.section === 'studio');
  const shown = places.filter((v) => (filter === 'pending' ? v.review === 'pending' : (v.section ?? 'hall') === filter));
  const pending = places.filter((v) => v.review === 'pending').length;

  return (
    <AdminStackScreen>
      <AdminTitle title="Zal va studiyalar" lede="Yangilarini tekshiring: tasdiqlangach mijozlar ko‘radi, qaytarilsa egasiga sabab boradi." />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Chip label={'Tekshiruvda ' + pending} on={filter === 'pending'} onPress={() => setFilter('pending')} />
        <Chip label="To‘yxonalar" on={filter === 'hall'} onPress={() => setFilter('hall')} />
        <Chip label="Studiyalar" on={filter === 'studio'} onPress={() => setFilter('studio')} />
      </View>
      {list && shown.length === 0 ? (
        <View style={{ paddingVertical: 36, alignItems: 'center', gap: 8 }}>
          <Icon name="task_alt" size={40} color={c.ok} />
          <T w="b6" s={15} className="text-text-3">
            {filter === 'pending' ? 'Tekshiruvni kutayotgan joy yo‘q' : 'Ro‘yxat bo‘sh'}
          </T>
        </View>
      ) : null}
      {shown.map((v, i) => (
        <FadeUp key={v.id} duration={380} delay={Math.min(i, 8) * 30}>
          <View style={{ gap: 10, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: v.review === 'pending' ? c.warn : c.line, opacity: v.enabled ? 1 : 0.6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name={v.section === 'studio' ? 'photo_camera' : 'storefront'} size={20} />
              <T w="b7" s={14.5} style={{ flex: 1 }} numberOfLines={1}>
                {v.name}
              </T>
              <StatusPill
                label={v.review === 'pending' ? 'Tekshiruvda' : v.review === 'rejected' ? 'Qaytarilgan' : v.enabled ? 'Faol' : 'Yashirin'}
                color={v.review === 'pending' ? c.warn : v.review === 'rejected' ? c.err : v.enabled ? c.ok : c.text3}
              />
            </View>
            <T w="b5" s={12.5} className="text-text-3">
              {[v.region, v.district, v.address].filter(Boolean).join(', ') + (v.phone ? ' · +' + v.phone : '')}
            </T>
            {v.review === 'rejected' && v.review_note ? (
              <T w="b5" s={12.5} color={c.err}>
                {'Sabab: ' + v.review_note}
              </T>
            ) : null}
            {v.review === 'pending' ? (
              backFor === v.id ? (
                <View style={{ gap: 8 }}>
                  <TextInput value={note} onChangeText={setNote} placeholder="Qaytarish sababi (egasi ko‘radi)" placeholderTextColor={c.text3} style={[font('b6', 14), { height: 44, borderRadius: 12, paddingHorizontal: 12, backgroundColor: c.surface2, color: c.text1 }]} />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <AButton label="Bekor" tone="surface" height={40} radius={12} size={13.5} onPress={() => setBackFor(null)} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AButton label="Qaytarish" icon="undo" height={40} radius={12} size={13.5} onPress={() => void act(() => applyApi.review(v.id, 'rejected', note), 'Qaytarildi')} />
                    </View>
                  </View>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <AButton label="Qaytarish" icon="undo" tone="surface" height={40} radius={12} size={13.5} onPress={() => setBackFor(v.id)} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AButton label="Tasdiqlash" icon="check" height={40} radius={12} size={13.5} onPress={() => void act(() => applyApi.review(v.id, 'approved'), 'Tasdiqlandi')} />
                  </View>
                </View>
              )
            ) : (
              <Press
                onPress={() => void act(() => applyApi.hide(v.id, v, !v.enabled), v.enabled ? 'Yashirildi' : 'Ko‘rsatildi')}
                scale={0.98}
                haptic="select"
                accessibilityRole="switch"
                accessibilityState={{ checked: !!v.enabled }}
                accessibilityLabel={v.name}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T w="b6" s={13.5} style={{ flex: 1 }}>
                  Mijozlarga ko‘rinadi
                </T>
                <AToggle on={!!v.enabled} />
              </Press>
            )}
          </View>
        </FadeUp>
      ))}
    </AdminStackScreen>
  );
}
