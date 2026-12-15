import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Chip } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { taxi, TaxiError, type EatsStats } from '@/services/taxi';
import { useEats } from '@/store/eats';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { AButton, AdminSection, AdminTabScreen, EmptyCard } from './ui';

/** The last 14 days, oldest first, as yyyy-mm-dd in Tashkent time (UTC+5), like the server's eats_daily_revenue. */
function last14() {
  const out: string[] = [];
  const today = Math.floor((Date.now() / 1000 + 18000) / 86400);
  for (let d = today - 13; d <= today; d++) out.push(new Date(d * 86400000).toISOString().slice(0, 10));
  return out;
}

/**
 * The restaurant owner's first tab (Milliy's admin Overview, app/admin/(tabs)/index.tsx): today's four tiles, the sales of the last 14
 * days as the "per hour" bar chart, "Needs attention" (new orders, the application, a paused restaurant, a balance below zero), the
 * stars with the last reviews, and how long each step takes on average. With more than one restaurant, chips pick which.
 */
export function OverviewScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const rests = useEats((st) => st.rests);
  const loaded = useEats((st) => st.loaded);
  const orders = useEats((st) => st.orders);
  const [picked, setPicked] = useState<number | null>(null);
  const rest = rests.find((r) => r.id === picked) ?? rests[0];
  const restId = rest?.id ?? 0;
  const [s, setS] = useState<EatsStats | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    await useEats.getState().load();
    if (!restId) return;
    try {
      setS(await taxi.eatsStats(restId));
    } catch (e) {
      toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
    }
  }, [restId, t]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const on = !!s;
  const kpis: [string, string, IconName][] = [
    [t('sOrders'), String(s?.today.orders ?? 0), 'receipt_long'],
    [t('sRevenue'), money(s?.today.revenue ?? 0), 'payments'],
    [t('sDelivered'), String(s?.today.delivered ?? 0), 'check_circle'],
    [t('sCancelled'), String(s?.today.cancelled ?? 0), 'cancel'],
  ];
  const days = last14().map((d) => ({ d, row: s?.days.find((x) => x.day === d) }));
  const top = Math.max(1, ...days.map((x) => x.row?.revenue ?? 0));
  const sum14 = days.reduce((a, x) => a + (x.row?.revenue ?? 0), 0);
  const stages: [string, number | null | undefined][] = [
    [t('sWait'), s?.stages?.wait],
    [t('sCook'), s?.stages?.cooking],
    [t('sCourier'), s?.stages?.courier],
  ];
  const fresh = orders.filter((o) => o.restaurant_id === restId && o.status === 'PLACED').length;
  const alerts: [IconName, string, string, string, (() => void) | undefined][] = rest
    ? [
        ...(fresh ? [['notifications', t('ovNew', { n: fresh }), t('ovNewSub'), c.info, () => router.navigate('/orders')] as const] : []),
        ...(rest.review === 'pending' ? [['hourglass_top', t('rPending'), t('rPendingSub'), c.warn, undefined] as const] : []),
        ...(rest.review === 'rejected'
          ? [['error', t('rRejected'), rest.review_note || t('rRejectedSub'), c.err, () => router.push({ pathname: '/rest-edit', params: { id: String(rest.id) } })] as const]
          : []),
        ...(rest.review === 'approved' && !rest.is_open ? [['storefront', t('rClosed'), t('ovClosedSub'), c.warn, () => router.navigate('/halls')] as const] : []),
        ...(rest.wallet_balance < 0
          ? [['account_balance_wallet', t('wNegative'), money(rest.wallet_balance), c.err, () => router.push({ pathname: '/rest-wallet', params: { rid: String(rest.id) } })] as const]
          : []),
      ].map((a) => [...a] as [IconName, string, string, string, (() => void) | undefined])
    : [];

  return (
    <AdminTabScreen
      tab="index"
      title={t('tabOverview')}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }>
      {loaded && !rest ? (
        <>
          <EmptyCard icon="storefront" title={t('rOpenNew')} sub={t('rOpenNewSub')} />
          <AButton label={t('rOpenNew')} icon="add" onPress={() => router.push('/rest-edit')} />
        </>
      ) : null}
      {rest ? (
        <T w="b5" s={13.5} className="text-text-3" style={{ marginTop: -6 }}>
          {rest.name + ' · ' + t('sLede')}
        </T>
      ) : null}
      {rests.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {rests.map((r) => (
            <Chip key={r.id} label={r.name} on={r.id === restId} onPress={() => { setPicked(r.id); setS(null); }} />
          ))}
        </View>
      ) : null}
      {rest ? (
        <>
          <View style={{ gap: 10 }}>
            {[kpis.slice(0, 2), kpis.slice(2, 4)].map((row, r) => (
              <View key={r} style={{ flexDirection: 'row', gap: 10 }}>
                {row.map(([l, v, icon], j) => {
                  const dl = 80 + (r * 2 + j) * 60;
                  return (
                    <Animated.View
                      key={l}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: 14,
                        borderRadius: 18,
                        backgroundColor: c.surface2,
                        gap: 8,
                        opacity: on ? 1 : 0,
                        transform: [{ translateY: on ? 0 : 18 }],
                        transitionProperty: ['opacity', 'transform'],
                        transitionDuration: [420, 640],
                        transitionDelay: [dl, dl],
                        transitionTimingFunction: ['ease', EZ.ez],
                      }}>
                      <Icon name={icon} size={20} />
                      <T w="d8" s={24} lh={1} ls={-0.02} numberOfLines={1} adjustsFontSizeToFit>
                        {v}
                      </T>
                      <T w="b5" s={12} className="text-text-3" numberOfLines={1}>
                        {l}
                      </T>
                    </Animated.View>
                  );
                })}
              </View>
            ))}
          </View>

          <View style={{ padding: 16, borderRadius: 20, borderWidth: 1, borderColor: c.line, gap: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <T w="d7" s={16}>
                {t('s14')}
              </T>
              <T w="b6" s={12.5} color={c.ok} numberOfLines={1}>
                {money(sum14)}
              </T>
            </View>
            <View
              accessible
              accessibilityLabel={t('s14') + ': ' + days.map((x) => `${x.d.slice(8)} ${money(x.row?.revenue ?? 0)}`).join(', ')}
              style={{ height: 130, flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
              {days.map((x, i) => (
                <View key={x.d} style={{ flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center', gap: 6 }}>
                  <Animated.View
                    style={{
                      width: '100%',
                      height: `${Math.max(2, Math.round(((x.row?.revenue ?? 0) / top) * 100))}%`,
                      flexShrink: 1,
                      borderTopLeftRadius: 5,
                      borderTopRightRadius: 5,
                      borderBottomLeftRadius: 3,
                      borderBottomRightRadius: 3,
                      backgroundColor: i === days.length - 1 ? c.accent : x.row ? c.text1 : c.surface3,
                      transformOrigin: 'bottom',
                      transform: [{ scaleY: on ? 1 : 0 }],
                      transitionProperty: 'transform',
                      transitionDuration: 700,
                      transitionDelay: 200 + i * 30,
                      transitionTimingFunction: EZ.pill,
                    }}
                  />
                  <T w="b6" s={9.5} className="text-text-3">
                    {i % 2 === days.length % 2 ? x.d.slice(8) : ' '}
                  </T>
                </View>
              ))}
            </View>
            {s && !s.days.length ? (
              <T w="b5" s={12.5} className="text-text-3">
                {t('sNoDays')}
              </T>
            ) : null}
          </View>

          {alerts.length ? <AdminSection>{t('ovAttention')}</AdminSection> : null}
          {alerts.map(([icon, l, sub, tone, go]) => (
            <Press
              key={l}
              onPress={go}
              disabled={!go}
              scale={0.98}
              haptic="select"
              accessibilityRole={go ? 'button' : undefined}
              accessibilityLabel={l + ', ' + sub}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={icon} size={21} fill color={tone} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T w="b7" s={14.5}>
                  {l}
                </T>
                <T w="b5" s={12.5} className="text-text-3">
                  {sub}
                </T>
              </View>
            </Press>
          ))}

          <AdminSection>{t('sRating')}</AdminSection>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="star" size={21} fill color={c.warn} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T w="b7" s={14.5}>
                {s?.rating.rating_avg != null ? String(s.rating.rating_avg) : '—'}
              </T>
              <T w="b5" s={12.5} className="text-text-3">
                {s?.rating.review_count ? t('sReviewsN', { n: s.rating.review_count }) : t('sNoReviews')}
              </T>
            </View>
          </View>
          {s?.reviews.map((v, i) => (
            <View key={i} style={{ gap: 4, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.line }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', gap: 2 }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Icon key={n} name="star" size={15} fill={n <= v.rating} color={n <= v.rating ? c.warn : c.text3} />
                  ))}
                </View>
                <T w="b5" s={12} className="text-text-3">
                  {v.number}
                </T>
              </View>
              {v.text ? (
                <T w="b5" s={13.5} lh={1.4} className="text-text-2">
                  {v.text}
                </T>
              ) : null}
            </View>
          ))}

          <AdminSection>{t('sTimes')}</AdminSection>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {stages.map(([l, v]) => (
              <View key={l} style={{ flex: 1, minWidth: 0, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.surface2, gap: 2 }}>
                <T w="b5" s={12} className="text-text-3" numberOfLines={1}>
                  {l}
                </T>
                <T w="b7" s={14.5}>
                  {v != null ? t('sMin', { n: v }) : '—'}
                </T>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </AdminTabScreen>
  );
}
