import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Screen, useBottomPad, useTopPad } from '@/components/ui/layout';
import { KV } from '@/components/ui/list';
import { IconButton } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { DriverCard, RouteStops } from '@/features/trip/parts';
import { TripMap } from '@/features/trip/TripMap';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { taxi, type TripDetail } from '@/services/taxi';
import { useTheme } from '@/theme/ThemeProvider';

const hm = (s: number | null) => {
  if (!s) return '';
  const d = new Date(s * 1000);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};
const date = (s: number) => {
  const d = new Date(s * 1000);
  return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
};
const ini = (n: string) =>
  n
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/**
 * One of the driver's trips — Milliy Go's trip details (go/src/app/trip/[id].tsx, its parts and its MapKit map) for the driver: the road the car took,
 * where to and when, the money, the passenger with a call button (the server gives the phone for a day after the trip), the stops and
 * the fare taken apart (what the passenger paid, a commission only when one was taken, what the driver keeps).
 */
export default function DriverTripScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const top = useTopPad();
  const bottom = useBottomPad(34);
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tr, setTr] = useState<TripDetail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    taxi
      .trip(Number(id))
      .then((r) => setTr(r.trip))
      .catch(() => setFailed(true));
  }, [id]);

  const back = (
    <View style={{ position: 'absolute', top, left: 16 }}>
      <IconButton icon="arrow_back" label={t('back')} variant="bg" iconSize={22} onPress={() => router.back()} style={{ boxShadow: c.shadow }} />
    </View>
  );
  if (!tr) {
    return (
      <Screen contentStyle={{ paddingTop: 0, paddingHorizontal: 0, paddingBottom: bottom, gap: 16 }}>
        <View style={{ height: 300, overflow: 'hidden', backgroundColor: c.mapBg }}>{back}</View>
        <T w="b5" s={15} className="text-text-3" center>
          {failed ? t('tdFailed') : '…'}
        </T>
      </Screen>
    );
  }

  const cancelled = tr.status === 'CANCELLED';
  const when = tr.finished_at ?? tr.created_at;
  const km = tr.distance_m != null ? (tr.distance_m / 1000).toFixed(1) + ' ' + t('km') : null;
  const mins = tr.duration_s != null ? Math.round(tr.duration_s / 60) + ' ' + t('min') : null;
  const total = cancelled ? (tr.cancel_fee ? money(tr.cancel_fee) : t('cancelled')) : money(tr.fare ?? 0);
  const name = tr.passenger.name || t('passenger');
  const payLabel = tr.payment === 'CASH' ? t('cash') : tr.payment === 'WALLET' ? t('tdWallet') : t('tdCard');

  const lines: { l: string; v: string }[] = cancelled
    ? [
        { l: t('tdCancelFee'), v: money(tr.cancel_fee || 0) },
        ...(tr.commission ? [{ l: t('commission'), v: '− ' + money(tr.commission) }] : []),
      ]
    : [
        { l: t('tdFare'), v: money((tr.fare ?? 0) + (tr.discount || 0)) },
        ...(tr.discount ? [{ l: t('tdDiscount'), v: '− ' + money(tr.discount) }] : []),
        ...(tr.surge && tr.surge !== 1 ? [{ l: t('tdSurge'), v: '×' + tr.surge }] : []),
        ...(tr.wait_s ? [{ l: t('tdWait'), v: Math.round(tr.wait_s / 60) + ' ' + t('min') }] : []),
        ...(km ? [{ l: t('tdDistance'), v: km + (mins ? ' · ' + mins : '') }] : []),
        ...(tr.tip ? [{ l: t('tdTip'), v: money(tr.tip) }] : []),
        ...(tr.commission ? [{ l: t('commission'), v: '− ' + money(tr.commission) }] : []),
      ];

  return (
    <Screen contentStyle={{ paddingTop: 0, paddingHorizontal: 0, paddingBottom: bottom, gap: 16 }}>
      {/* Milliy Go's trip map on MapKit: the road the car took, or Yandex's road between the start and the end */}
      <View style={{ height: 300, overflow: 'hidden', backgroundColor: c.mapBg }}>
        <TripMap
          track={tr.track.length > 1 ? tr.track : undefined}
          from={tr.from.lat ? { lat: tr.from.lat, lon: tr.from.lng } : null}
          to={tr.to ? { lat: tr.to.lat, lon: tr.to.lng } : null}
        />
        {back}
      </View>

      <View style={{ paddingHorizontal: 20, gap: 6 }}>
        <T w="d8" s={26} lh={1.1} ls={-0.025}>
          {tr.to?.text || tr.from.text || tr.number}
        </T>
        <T w="b5" s={14} className="text-text-3">
          {date(when) + ' · ' + hm(tr.started_at ?? tr.created_at) + ' · ' + tr.car + ' · ' + tr.number}
        </T>
        <T w="b7" s={18} style={{ marginTop: 4 }}>
          {total}
        </T>
      </View>

      {cancelled ? (
        <View style={{ marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.errSoft }}>
          <Icon name="cancel" size={20} color={c.err} />
          <T w="b6" s={14} color={c.err} style={{ flex: 1 }}>
            {tr.cancelled_by === 'driver' ? t('tdCancelledByYou') : tr.cancelled_by === 'passenger' ? t('tdCancelledByP') : t('cancelled')}
          </T>
        </View>
      ) : null}

      {/* the passenger, with the call button beside (the phone only for a day after the trip) */}
      <View style={{ marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <DriverCard
          ini={ini(name) || '?'}
          title={name}
          sub={[t('passenger'), tr.passenger_rating ? '★ ' + tr.passenger_rating : null, km, mins].filter(Boolean).join(' · ')}
          style={{ flex: 1 }}
        />
        {tr.passenger.phone ? (
          <IconButton icon="call" label={t('call')} variant="inv" size={52} iconSize={22} fill onPress={() => void Linking.openURL('tel:+' + tr.passenger.phone!.replace(/\D/g, ''))} />
        ) : null}
      </View>
      {!tr.passenger.phone && !cancelled ? (
        <T w="b5" s={12.5} className="text-text-3" style={{ marginHorizontal: 20, marginTop: -8 }}>
          {t('tdPhoneHidden')}
        </T>
      ) : null}

      <View style={{ marginHorizontal: 20 }}>
        <RouteStops from={tr.from.text} fromSub={hm(tr.started_at ?? tr.arrived_at ?? tr.created_at)} to={tr.to?.text || '—'} toSub={hm(tr.finished_at)} />
      </View>

      {tr.comment || tr.rating_comment ? (
        <View style={{ marginHorizontal: 20, gap: 6 }}>
          {tr.comment ? <KV l={t('tdComment')} v={tr.comment} /> : null}
          {tr.rating ? <KV l={t('tdTheirRating')} v={'★ ' + tr.rating + (tr.rating_comment ? ' · ' + tr.rating_comment : '')} /> : null}
        </View>
      ) : null}

      <View style={{ marginHorizontal: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: c.line, gap: 10 }}>
        <T w="d7" s={17}>
          {t('tdPayment')}
        </T>
        {lines.map((r) => (
          <KV key={r.l} l={r.l} v={r.v} />
        ))}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingTop: 6 }}>
          <T w="b7" s={15.5} style={{ flex: 1 }} numberOfLines={1}>
            {t('tdNet') + ' · ' + payLabel}
          </T>
          <T w="b7" s={15.5}>
            {money(tr.net ?? 0)}
          </T>
        </View>
      </View>
    </Screen>
  );
}
