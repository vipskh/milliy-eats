import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { KIND_NAME, applyApi, type DriverApp } from '@/features/admin/apply';
import { agoShort } from '@/features/admin/support';
import { AdminStackScreen, AdminTitle, StatusPill } from '@/features/admin/ui';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

type Filter = 'new' | 'kinds' | 'all';

/**
 * Milliy Admin · Driver applications: new ones (sent, waiting) first; "Class requests" — drivers already working who asked for another
 * kind of work (delivery, cargo) or class; all. A tap opens the application with its document photos.
 */
export default function AdminApplicationsScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const [list, setList] = useState<DriverApp[] | null>(null);
  const [filter, setFilter] = useState<Filter>('new');
  const load = useCallback(async () => {
    try {
      setList((await applyApi.list()).applications);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Yuklanmadi', undefined, 'error');
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const isNew = (a: DriverApp) => a.app_status === 'sent';
  const asksKind = (a: DriverApp) => a.app_status === 'approved' && a.kinds.some((k) => k.status === 'pending');
  const shown = (list ?? []).filter((a) => (filter === 'new' ? isNew(a) : filter === 'kinds' ? asksKind(a) : true));
  const pill = (a: DriverApp): [string, string] =>
    a.app_status === 'sent' ? ['Yangi ariza', c.warn] : a.app_status === 'approved' ? (asksKind(a) ? ['Klass so‘rovi', c.warn] : ['Tasdiqlangan', c.ok]) : a.app_status === 'rejected' ? ['Qaytarilgan', c.err] : ['To‘ldirilmoqda', c.text3];

  return (
    <AdminStackScreen>
      <AdminTitle title="Haydovchi arizalari" lede="Hujjatlarni ko‘ring, har birini belgilang, ish turi va klassini tanlab tasdiqlang." />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Chip label={'Yangi ' + (list?.filter(isNew).length ?? 0)} on={filter === 'new'} onPress={() => setFilter('new')} />
        <Chip label={'Klass so‘rovlari ' + (list?.filter(asksKind).length ?? 0)} on={filter === 'kinds'} onPress={() => setFilter('kinds')} />
        <Chip label="Hammasi" on={filter === 'all'} onPress={() => setFilter('all')} />
      </View>
      {list && shown.length === 0 ? (
        <View style={{ paddingVertical: 36, alignItems: 'center', gap: 8 }}>
          <Icon name="task_alt" size={40} color={c.ok} />
          <T w="b6" s={15} className="text-text-3">
            Kutayotgan ariza yo‘q
          </T>
        </View>
      ) : null}
      {shown.map((a, i) => {
        const [pl, pc] = pill(a);
        return (
          <FadeUp key={a.user_id} duration={380} delay={Math.min(i, 8) * 30}>
            <Press
              onPress={() => router.push({ pathname: '/admin/application', params: { id: String(a.user_id) } } as never)}
              scale={0.98}
              haptic="select"
              accessibilityRole="button"
              accessibilityLabel={(a.full_name || a.name) + ', ' + pl}
              style={{ gap: 6, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: a.app_status === 'sent' ? c.warn : c.line }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T w="b7" s={14.5} style={{ flex: 1 }} numberOfLines={1}>
                  {a.full_name || a.name || '+' + a.phone}
                </T>
                <StatusPill label={pl} color={pc} />
              </View>
              <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
                {[a.car_make + ' ' + a.car_model, a.car_plate, a.want_kinds.map((k) => KIND_NAME[k] ?? k).join(', '), a.app_sent_at ? agoShort(a.app_sent_at) + ' oldin' : ''].filter((x) => x.trim()).join(' · ')}
              </T>
              <T w="b5" s={12} className="text-text-3">
                {a.docs.filter((d) => d.status === 'ok').length + ' / ' + a.docs.length + ' hujjat belgilangan'}
              </T>
            </Press>
          </FadeUp>
        );
      })}
    </AdminStackScreen>
  );
}
