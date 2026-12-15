import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/icon';
import { KV } from '@/components/ui/list';
import { Bone, SkeletonPulse } from '@/components/ui/Skeleton';
import { Screen, ScreenHeader, useBottomPad } from '@/components/ui/layout';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { DashedRule, RouteStops } from '@/features/trip/parts';
import { fmtT, money } from '@/lib/format';
import { eatsApi, type SrvOrder, type SrvOrderStatus } from '@/services/eatsApi';
import { useApp } from '@/store/app';
import { useEats } from '@/store/eats';
import { useTheme } from '@/theme/ThemeProvider';

/** Seconds since 1970 → "19:42" on the phone's clock (fmtT). */
const hm = (s: number) => {
  const d = new Date(s * 1000);
  return fmtT(d.getHours() * 60 + d.getMinutes());
};
// "14.12.2026": the way dates are written in Uzbekistan (an English month name read wrong in Uzbek and Russian)
const day = (s: number) => {
  const d = new Date(s * 1000);
  return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
};
const at = (o: SrvOrder, st: SrvOrderStatus) => o.events?.find((e) => e.status === st)?.at;

/** An Eats order's receipt: the trip receipt's layout (receipt/[id].tsx), filled from the server's order. */
export default function OrderReceiptScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const cur = useEats((s) => s.eSrv);
  const [o, setO] = useState<SrvOrder | null>(cur && String(cur.id) === id ? cur : null);
  const first = useApp((s) => s.user.first);
  const bottom = useBottomPad(34);

  useEffect(() => {
    if (o) return;
    let off = false;
    eatsApi
      .order(Number(id))
      .then((r) => {
        if (!off) setO(r);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [id, o]);

  if (!o) {
    return (
      <Screen bg="surface2" header={<ScreenHeader title="Receipt" titleSize={18} backVariant="bg" style={{ paddingBottom: 10 }} />}>
        <View style={{ paddingTop: 6, paddingHorizontal: 16 }}>
          <SkeletonPulse style={{ paddingVertical: 22, paddingHorizontal: 20, borderRadius: 22, backgroundColor: c.bg, gap: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Bone w={84} h={22} />
              <Bone w={96} h={13} />
            </View>
            <Bone w="62%" h={15} />
            <Bone w="48%" h={44} r={14} />
            <View style={{ gap: 12, paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line }}>
              {[0, 1, 2, 3].map((i) => (
                <Bone key={i} w={i % 2 ? '54%' : '72%'} h={14} />
              ))}
            </View>
          </SkeletonPulse>
        </View>
      </Screen>
    );
  }

  const cancelled = o.status === 'CANCELLED';
  const total = money(o.total);
  const pickup = o.mode === 'pickup';
  const end = at(o, cancelled ? 'CANCELLED' : 'DELIVERED');
  const lines = [
    { l: 'Subtotal', v: money(o.subtotal) },
    ...(pickup ? [] : [{ l: 'Delivery', v: money(o.delivery_fee) }]),
    ...(o.service_fee ? [{ l: 'Service fee', v: money(o.service_fee) }] : []),
    ...(o.tip ? [{ l: 'Tip', v: money(o.tip) }] : []),
    ...(o.discount ? [{ l: 'Discount', v: '−' + money(o.discount) }] : []),
  ];

  return (
    <Screen
      bg="surface2"
      header={<ScreenHeader title="Receipt" titleSize={18} backVariant="bg" style={{ paddingBottom: 10 }} />}
      contentStyle={{ paddingTop: 6, paddingHorizontal: 16, paddingBottom: bottom, gap: 12 }}>
      <View style={{ paddingVertical: 22, paddingHorizontal: 20, borderRadius: 22, backgroundColor: c.bg, gap: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }} accessibilityLabel="Milliy">
            <T w="d8" s={22} ls={-0.03}>
              Milliy
            </T>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent, marginTop: 8 }} />
          </View>
          <T w="b5" s={13} className="text-text-3">
            {day(o.created_at)}
          </T>
        </View>
        <T w="b5" s={15} color={cancelled ? c.err : undefined} className={cancelled ? undefined : 'text-text-2'}>
          {cancelled ? 'Order cancelled' + (o.cancel_reason ? ' · ' + o.cancel_reason : '') : 'Thanks for ordering, ' + first}
        </T>
        <T w="d8" s={44} lh={1} ls={-0.03}>
          {total}
        </T>
        <View style={{ gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line }}>
          {(o.items ?? []).map((i, k) => (
            // the dish, and what was chosen under it; the money is the sums below (a long line pushed the price out of the card)
            <View key={'i' + k} style={{ gap: 2 }}>
              <T w="b6" s={14.5}>
                {i.qty + ' × ' + i.name}
              </T>
              {/* as the restaurant sees it (Biznes): the size, the extras and the note, each on its own line */}
              {i.size ? (
                <T w="b5" s={13} className="text-text-2">
                  {'Size: ' + i.size}
                </T>
              ) : null}
              {i.extras?.length ? (
                <T w="b5" s={13} className="text-text-2">
                  {'Extras: ' + i.extras.join(', ')}
                </T>
              ) : i.extras === undefined && i.options ? (
                <T w="b5" s={13} className="text-text-2">
                  {i.options}
                </T>
              ) : null}
              {i.note ? (
                <T w="b6" s={13} color={c.accentText}>
                  {'Note: “' + i.note + '”'}
                </T>
              ) : null}
            </View>
          ))}
          <DashedRule />
          {lines.map((r) => (
            <KV key={r.l} l={r.l} v={r.v} />
          ))}
          <View style={{ gap: 10 }}>
            <DashedRule />
            <KV l="Total" v={total} bold />
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.surface2 }}>
          <Icon name="payments" size={22} />
          <T w="b6" s={14.5} style={{ flex: 1 }} numberOfLines={1}>
            Cash
          </T>
          <T w="b6" s={14.5}>
            {total}
          </T>
        </View>
      </View>
      <View style={{ padding: 20, borderRadius: 22, backgroundColor: c.bg, gap: 16 }}>
        <RouteStops
          from={o.restaurant.name}
          fromSub={hm(at(o, 'PICKED') ?? o.created_at)}
          to={pickup ? 'Pickup at the restaurant' : o.address || 'Your address'}
          toSub={end ? hm(end) : ''}
        />
        <T w="b5" s={13.5} className="text-text-2">
          {[o.number, o.courier ? 'Courier ' + o.courier.name : null].filter(Boolean).join(' · ')}
        </T>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <ReceiptAction icon="support" label="Get help" onPress={() => router.push('/help')} />
      </View>
    </Screen>
  );
}

function ReceiptAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Press
        onPress={onPress}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{ height: 52, borderRadius: 14, backgroundColor: c.bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <Icon name={icon} size={20} />
        <T w="b7" s={15} numberOfLines={1}>
          {label}
        </T>
      </Press>
    </View>
  );
}
