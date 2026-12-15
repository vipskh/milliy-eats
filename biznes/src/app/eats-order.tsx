import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { KV } from '@/components/ui/list';
import { T } from '@/components/ui/text';
import { AButton, AdminEyebrow, AdminSection, AdminStackScreen, StatusPill } from '@/features/eats/ui';
import { money } from '@/lib/format';
import { useT, type I18nKey } from '@/lib/i18n';
import { taxi, TaxiError, type EatsOrderDetail, type EatsOrderStatus } from '@/services/taxi';
import { useEats } from '@/store/eats';
import { confirmSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** dd.mm hh:mm */
const when = (at: number) => {
  const d = new Date(at * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const STEP: Record<EatsOrderStatus, I18nKey> = {
  PLACED: 'odPlaced',
  ACCEPTED: 'oAccepted',
  READY: 'oReadyT',
  ASSIGNED: 'odAssigned',
  PICKED: 'odPicked',
  DELIVERED: 'oDelivered',
  CANCELLED: 'oCancelled',
};

/**
 * One order (Milliy's admin Trip detail, app/admin/trip/[id].tsx): the number with its status, four facts, what was ordered and what it
 * comes to (with the commission), the steps with their times, the customer's note and rating, then the owner's buttons: call the
 * customer while the order is in progress, accept or decline a new one, say a cooked one is ready.
 */
export default function EatsOrderScreen() {
  const { c } = useTheme();
  const t = useT();
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const [d, setD] = useState<EatsOrderDetail | null>(null);
  const [busy, setBusy] = useState(false);

  const fail = (e: unknown) =>
    toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
  const load = useCallback(async () => {
    try {
      setD(await taxi.eatsOrder(id));
    } catch (e) {
      toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
    }
  }, [id, t]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!d) return <AdminStackScreen>{null}</AdminStackScreen>;
  const o = d.order;
  const label: Record<EatsOrderStatus, [string, string]> = {
    PLACED: [t('oNew'), c.info],
    ACCEPTED: [t('oCooking'), c.warn],
    READY: [t('oReady'), c.ok],
    ASSIGNED: [t('oReady'), c.ok],
    PICKED: [t('oOnWay'), c.text3],
    DELIVERED: [t('oDelivered'), c.text3],
    CANCELLED: [t('oCancelled'), c.err],
  };
  const commission = Math.floor((o.subtotal * o.commission_pct + 50) / 100);
  const facts: [string, string][] = [
    [t('odPay'), o.payment === 'CASH' ? t('odCash') : t('odWalletPay')],
    [t('odTotal'), money(o.total)],
    [t('odPlaced'), when(o.created_at)],
    [t('tabRestaurant'), o.restaurant],
  ];

  const act = async (status: 'ACCEPTED' | 'READY' | 'CANCELLED' | 'DELIVERED') => {
    if (busy) return;
    setBusy(true);
    try {
      await useEats.getState().setStatus(o.id, status);
      toast(status === 'ACCEPTED' ? t('oAccepted') : status === 'READY' ? t('oReadyT') : status === 'DELIVERED' ? t('oTook') : t('oDeclined'), o.number, status === 'CANCELLED' ? 'close' : 'check_circle');
      await load();
    } catch (e) {
      fail(e);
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
    <AdminStackScreen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 }}>
        <View style={{ gap: 6, flexShrink: 1 }}>
          <AdminEyebrow />
          <T w="d8" s={30} lh={1.02} ls={-0.03} accessibilityRole="header">
            {o.number}
          </T>
          {o.customer ? (
            <T w="b5" s={13.5} className="text-text-3" numberOfLines={1}>
              {o.customer}
            </T>
          ) : null}
        </View>
        <View style={{ alignItems: 'flex-end', gap: 6 }}>
          {o.mode === 'pickup' ? <StatusPill label={t('rPickup')} color={c.accentText} height={26} /> : null}
          <StatusPill label={label[o.status][0]} color={label[o.status][1]} height={26} />
        </View>
      </View>

      <View style={{ gap: 8 }}>
        {[facts.slice(0, 2), facts.slice(2, 4)].map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 8 }}>
            {row.map(([l, v]) => (
              <View key={l} style={{ flex: 1, minWidth: 0, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.surface2, gap: 2 }}>
                <T w="b5" s={12} className="text-text-3">
                  {l}
                </T>
                <T w="b7" s={14.5} numberOfLines={1}>
                  {v}
                </T>
              </View>
            ))}
          </View>
        ))}
      </View>

      <AdminSection>{t('odItems')}</AdminSection>
      <View style={{ gap: 8, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: c.line }}>
        {d.items.map((i, k) => (
          <View key={k} style={{ gap: 2 }}>
            {/* the dish and what was chosen; the money is the sums below (Taomlar narxi, Mijoz to‘laydi) */}
            <T w="b6" s={14.5}>
              {i.qty + ' × ' + i.name + (i.extras === undefined && i.options ? ' (' + i.options + ')' : '')}
            </T>
            {/* the size and the extras on their own lines: the kitchen sees which is which */}
            {i.size ? (
              <T w="b5" s={13.5} className="text-text-2">
                {t('dAddSize') + ': ' + i.size}
              </T>
            ) : null}
            {i.extras?.length ? (
              <T w="b5" s={13.5} className="text-text-2">
                {t('dExtras') + ': ' + i.extras.join(', ')}
              </T>
            ) : null}
            {i.note ? (
              <T w="b6" s={13} color={c.accentText}>
                {t('odDishNote') + ': “' + i.note + '”'}
              </T>
            ) : null}
          </View>
        ))}
        {o.utensils ? (
          <T w="b5" s={12.5} className="text-text-3">
            {t('oUtensils', { n: o.utensils })}
          </T>
        ) : null}
        <View style={{ height: 1, backgroundColor: c.line, marginVertical: 2 }} />
        <KV l={t('odFood')} v={money(o.subtotal)} />
        {o.delivery_fee ? <KV l={t('odDelivery')} v={money(o.delivery_fee)} /> : null}
        {o.service_fee ? <KV l={t('odService')} v={money(o.service_fee)} /> : null}
        {o.tip ? <KV l={t('odTip')} v={money(o.tip)} /> : null}
        {o.discount ? <KV l={t('odDiscount')} v={'−' + money(o.discount)} color={c.ok} /> : null}
        <KV l={t('odTotal')} v={money(o.total)} bold />
        {o.status !== 'CANCELLED' && commission > 0 ? (
          <KV l={t('odCommission', { p: o.commission_pct })} v={'−' + money(commission)} color={c.text3} />
        ) : null}
      </View>

      {o.note ? (
        <>
          <AdminSection>{t('odNote')}</AdminSection>
          <T w="b5" s={14} lh={1.45} color={c.accentText}>
            {o.note}
          </T>
        </>
      ) : null}
      {o.cancel_reason ? (
        <>
          <AdminSection>{t('odReason')}</AdminSection>
          <T w="b5" s={14} lh={1.45} color={c.err}>
            {o.cancel_reason}
          </T>
        </>
      ) : null}

      <AdminSection>{t('odSteps')}</AdminSection>
      <View style={{ gap: 0 }}>
        {d.events.map((e, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, borderBottomWidth: i < d.events.length - 1 ? 1 : 0, borderBottomColor: c.line }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === d.events.length - 1 ? label[e.status][1] : c.text3 }} />
            <T w="b6" s={14.5} style={{ flex: 1 }}>
              {t(STEP[e.status])}
            </T>
            <T w="b5" s={13} className="text-text-3" tnum>
              {when(e.at)}
            </T>
          </View>
        ))}
      </View>

      {d.review ? (
        <>
          <AdminSection>{t('odReview')}</AdminSection>
          <View style={{ gap: 6, padding: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
            <View style={{ flexDirection: 'row', gap: 2 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Icon key={n} name="star" size={17} fill={n <= d.review!.rating} color={n <= d.review!.rating ? c.warn : c.text3} />
              ))}
            </View>
            {d.review.text ? (
              <T w="b5" s={13.5} lh={1.4} className="text-text-2">
                {d.review.text}
              </T>
            ) : null}
          </View>
        </>
      ) : null}

      {o.phone || o.status === 'PLACED' || o.status === 'ACCEPTED' || (o.status === 'READY' && o.mode === 'pickup') ? <View style={{ height: 4 }} /> : null}
      {o.phone ? (
        <AButton label={t('odCall')} icon="call" fill tone="surface" haptic="light" onPress={() => void Linking.openURL('tel:+' + o.phone)} />
      ) : null}
      {o.status === 'PLACED' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <AButton label={t('oDecline')} tone="danger" onPress={decline} disabled={busy} style={{ flex: 1 }} />
          <AButton label={t('oAccept')} haptic="success" onPress={() => void act('ACCEPTED')} disabled={busy} style={{ flex: 1.4 }} />
        </View>
      ) : null}
      {o.status === 'READY' && o.mode === 'pickup' ? (
        <AButton label={t('oTookBtn')} icon="check_circle" haptic="success" onPress={() => void act('DELIVERED')} disabled={busy} />
      ) : null}
      {o.status === 'ACCEPTED' ? (
        <AButton label={t('oReadyBtn')} icon="check_circle" haptic="success" onPress={() => void act('READY')} disabled={busy} />
      ) : null}
    </AdminStackScreen>
  );
}
