import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, View } from 'react-native';

import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AButton, AdminStackScreen, AdminTitle, EmptyCard, StatusPill } from '@/features/eats/ui';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { taxi, TaxiError, type EatsPastOrder } from '@/services/taxi';
import { useEats } from '@/store/eats';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** dd.mm.yyyy hh:mm */
const when = (at: number) => {
  const d = new Date(at * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/**
 * Delivered and cancelled orders, newest first, 30 at a time (Milliy's admin Orders tab cards: the number and the time, the status,
 * the dishes and the sum). Tapping one opens it.
 */
export default function RestHistoryScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const rests = useEats((s) => s.rests);
  const [list, setList] = useState<EatsPastOrder[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const fail = (e: unknown) =>
    toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
  const first = useCallback(async () => {
    try {
      const r = await taxi.eatsHistory();
      setList(r.orders);
      setMore(r.more);
    } catch (e) {
      toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
    }
  }, [t]);
  useFocusEffect(
    useCallback(() => {
      void first();
    }, [first]),
  );
  const next = async () => {
    if (busy || !list?.length) return;
    setBusy(true);
    try {
      const r = await taxi.eatsHistory(list[list.length - 1].id);
      setList([...list, ...r.orders]);
      setMore(r.more);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminStackScreen
      scrollProps={{
        refreshControl: (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await first();
              setRefreshing(false);
            }}
          />
        ),
      }}>
      <AdminTitle title={t('hHistory')} lede={t('hHistorySub')} />
      {list && list.length === 0 ? <EmptyCard icon="receipt_long" title={t('hNone')} sub={t('oNoneSub')} /> : null}
      <View style={{ gap: 8 }}>
        {list?.map((o) => {
          const done = o.status === 'DELIVERED';
          const rest = rests.length > 1 ? rests.find((r) => r.id === o.restaurant_id)?.name : undefined;
          return (
            <Press
              key={o.id}
              onPress={() => router.push({ pathname: '/eats-order', params: { id: String(o.id) } })}
              scale={0.98}
              accessibilityRole="button"
              accessibilityLabel={o.number}
              style={{ gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: c.line }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={{ flexShrink: 1, gap: 2 }}>
                  <T w="b7" s={14.5}>
                    {o.number}
                  </T>
                  <T w="b5" s={12} className="text-text-3">
                    {when(o.delivered_at ?? o.cancelled_at ?? o.created_at) + (rest ? ' · ' + rest : '')}
                  </T>
                </View>
                <StatusPill label={done ? t('oDelivered') : t('oCancelled')} color={done ? c.ok : c.err} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <T w="b5" s={13.5} className="text-text-2" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {o.items ?? ''}
                </T>
                <T w="b7" s={13.5} color={done ? c.text1 : c.text3}>
                  {money(o.subtotal)}
                </T>
              </View>
            </Press>
          );
        })}
      </View>
      {more ? <AButton label={t('hMore')} tone="surface" onPress={() => void next()} disabled={busy} /> : null}
    </AdminStackScreen>
  );
}
