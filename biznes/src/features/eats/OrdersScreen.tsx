import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, View } from 'react-native';

import { Chip } from '@/components/ui/controls';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import type { EatsOrder, EatsOrderStatus } from '@/services/taxi';
import { useLive } from '@/services/live';
import { useEats } from '@/store/eats';
import { confirmSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { AdminTabScreen, AButton, EmptyCard, StatusPill } from './ui';

const ACTIVE: EatsOrderStatus[] = ['PLACED', 'ACCEPTED', 'READY', 'ASSIGNED', 'PICKED'];

/**
 * The restaurant's orders (laid out like the admin console's Orders tab): counts per step, then the cards with the owner's
 * buttons: accept or decline a new order, say a cooked one is ready (the server then looks for a courier).
 */
export function OrdersScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const orders = useEats((s) => s.orders);
  const rests = useEats((s) => s.rests);
  const loaded = useEats((s) => s.loaded);
  const [seg, setSeg] = useState<'active' | 'history'>('active');
  const [refreshing, setRefreshing] = useState(false);

  // fresh each time the tab is opened, and every 8 s while it is open; a new order buzzes and shows a toast
  useFocusEffect(
    useCallback(() => {
      const tickNow = async () => {
        const { fresh } = await useEats.getState().load();
        if (fresh.length) toast(t('oNewToast'), fresh.map((o) => o.number).join(', '), 'notifications');
      };
      // with the live hub up a new order comes over it at once (app/_layout.tsx), so the asking is only a safety net every 2 minutes
      let last = Date.now();
      void tickNow();
      const iv = setInterval(() => {
        if (useLive.getState().up && Date.now() - last < 120000) return;
        last = Date.now();
        void tickNow();
      }, 8000);
      return () => clearInterval(iv);
    }, [t]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await useEats.getState().load();
    setRefreshing(false);
  };

  const steps: [string, (o: EatsOrder) => boolean, string][] = [
    [t('oNew'), (o) => o.status === 'PLACED', c.info],
    [t('oCooking'), (o) => o.status === 'ACCEPTED', c.warn],
    [t('oReady'), (o) => o.status === 'READY' || o.status === 'ASSIGNED', c.ok],
    [t('oOnWay'), (o) => o.status === 'PICKED', c.text3],
  ];
  const list = orders.filter((o) =>
    seg === 'active' ? ACTIVE.includes(o.status) : !ACTIVE.includes(o.status),
  );

  return (
    <AdminTabScreen
      tab="orders"
      title={t('tabOrders')}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>

      {loaded && rests.length === 0 ? (
        <>
          <EmptyCard icon="storefront" title={t('rOpenNew')} sub={t('rOpenNewSub')} />
          <AButton label={t('rOpenNew')} icon="add" onPress={() => router.push('/rest-edit')} />
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {steps.map(([l, test]) => (
              <View
                key={l}
                style={{
                  flex: 1,
                  minWidth: 0,
                  paddingVertical: 10,
                  paddingHorizontal: 6,
                  borderRadius: 14,
                  backgroundColor: c.surface2,
                  gap: 2,
                  alignItems: 'center',
                }}
              >
                <T w="d8" s={20}>
                  {String(orders.filter(test).length)}
                </T>
                <T w="b6" s={10.5} className="text-text-3" numberOfLines={1}>
                  {l}
                </T>
              </View>
            ))}
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip
              label={t('oActive')}
              on={seg === 'active'}
              onPress={() => setSeg('active')}
              height={38}
              px={18}
              fontSize={14}
            />
            <Chip
              label={t('oHistory')}
              on={seg === 'history'}
              onPress={() => setSeg('history')}
              height={38}
              px={18}
              fontSize={14}
            />
          </View>

          <View style={{ gap: 8 }}>
            {list.map((o) => (
              <OrderCard
                key={o.id}
                o={o}
                restName={
                  rests.length > 1 ? rests.find((r) => r.id === o.restaurant_id)?.name : undefined
                }
              />
            ))}
            {list.length === 0 ? (
              <EmptyCard icon="restaurant" title={t('oNone')} sub={t('oNoneSub')} />
            ) : null}
          </View>
        </>
      )}
    </AdminTabScreen>
  );
}

const hhmm = (at: number) => {
  const d = new Date(at * 1000);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};

/** An order card (the admin console's order card): number and time, the status, the dishes, the total and the owner's buttons; tap it to open the order. */
function OrderCard({ o, restName }: { o: EatsOrder; restName?: string }) {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const label: Record<EatsOrderStatus, [string, string]> = {
    PLACED: [t('oNew'), c.info],
    ACCEPTED: [t('oCooking'), c.warn],
    READY: [t('oReady'), c.ok],
    ASSIGNED: [t('oReady'), c.ok],
    PICKED: [t('oOnWay'), c.text3],
    DELIVERED: [t('oDelivered'), c.text3],
    CANCELLED: [t('oCancelled'), c.err],
  };
  const [stLabel, stColor] = label[o.status];

  const act = async (status: 'ACCEPTED' | 'READY' | 'CANCELLED' | 'DELIVERED') => {
    if (busy) return;
    setBusy(true);
    try {
      await useEats.getState().setStatus(o.id, status);
      toast(
        status === 'ACCEPTED' ? t('oAccepted') : status === 'READY' ? t('oReadyT') : status === 'DELIVERED' ? t('oTook') : t('oDeclined'),
        o.number,
        status === 'CANCELLED' ? 'close' : 'check_circle',
      );
    } catch (e) {
      toast(e instanceof Error && e.message !== 'network' ? e.message : t('networkErr'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };

  const decline = () =>
    confirmSheet({
      icon: 'close',
      title: t('oDeclineQ'),
      sub: o.number + '. ' + t('oDeclineSub'),
      ok: t('oDecline'),
      keep: t('keep'),
      danger: true,
      onOk: () => act('CANCELLED'),
    });

  return (
    <Press
      onPress={() => router.push({ pathname: '/eats-order', params: { id: String(o.id) } })}
      scale={0.99}
      accessibilityRole="button"
      accessibilityLabel={o.number}
      style={{
        gap: 10,
        padding: 14,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: o.status === 'PLACED' ? c.text1 : c.line,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <View style={{ flexShrink: 1, gap: 2 }}>
          <T w="b7" s={14.5}>
            {o.number}
          </T>
          <T w="b5" s={12} className="text-text-3">
            {hhmm(o.created_at) + (restName ? ' · ' + restName : '')}
          </T>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {o.mode === 'pickup' ? <StatusPill label={t('rPickup')} color={c.accentText} /> : null}
          <StatusPill label={stLabel} color={stColor} />
        </View>
      </View>
      <View style={{ gap: 3 }}>
        {o.items.map((i, k) => (
          <View key={k} style={{ gap: 1 }}>
            <T w="b6" s={13.5}>
              {i.qty + ' × ' + i.name + (i.extras === undefined && i.options ? ' (' + i.options + ')' : '')}
            </T>
            {/* the size and the extras on their own lines, as on the order's page (app/eats-order.tsx) */}
            {i.size ? (
              <T w="b5" s={12.5} className="text-text-2">
                {t('dAddSize') + ': ' + i.size}
              </T>
            ) : null}
            {i.extras?.length ? (
              <T w="b5" s={12.5} className="text-text-2">
                {t('dExtras') + ': ' + i.extras.join(', ')}
              </T>
            ) : null}
            {i.note ? (
              <T w="b6" s={12.5} color={c.accentText}>
                {'“' + i.note + '”'}
              </T>
            ) : null}
          </View>
        ))}
        {o.note ? (
          <T w="b5" s={13} lh={1.4} color={c.accentText}>
            {o.note}
          </T>
        ) : null}
        {o.utensils ? (
          <T w="b5" s={12.5} className="text-text-3">
            {t('oUtensils', { n: o.utensils })}
          </T>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T w="b5" s={13.5} className="text-text-3">
          {o.items.reduce((a, i) => a + i.qty, 0) + ' ×'}
        </T>
        <T w="b7" s={13.5}>
          {money(o.subtotal)}
        </T>
      </View>
      {o.status === 'PLACED' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <AButton
            label={t('oDecline')}
            tone="danger"
            onPress={decline}
            height={44}
            radius={12}
            size={14}
            disabled={busy}
            style={{ flex: 1 }}
          />
          <AButton
            label={t('oAccept')}
            onPress={() => void act('ACCEPTED')}
            height={44}
            radius={12}
            size={14}
            haptic="success"
            disabled={busy}
            style={{ flex: 1.4 }}
          />
        </View>
      ) : o.status === 'READY' && o.mode === 'pickup' ? (
        <AButton
          label={t('oTookBtn')}
          icon="check_circle"
          onPress={() => void act('DELIVERED')}
          height={44}
          radius={12}
          size={14}
          haptic="success"
          disabled={busy}
        />
      ) : o.status === 'ACCEPTED' ? (
        <AButton
          label={t('oReadyBtn')}
          icon="check_circle"
          onPress={() => void act('READY')}
          height={44}
          radius={12}
          size={14}
          haptic="success"
          disabled={busy}
        />
      ) : null}
    </Press>
  );
}
