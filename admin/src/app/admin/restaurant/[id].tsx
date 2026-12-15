import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { InfoRows, type InfoRow } from '@/features/admin/InfoRows';
import { restaurantCard, type RestCard } from '@/features/admin/live';
import { SubBlock } from '@/features/admin/SubBlock';
import { AButton, AdminEyebrow, AdminSection, AdminStackScreen, StatusPill } from '@/features/admin/ui';
import { money } from '@/lib/format';
import { useAdmin } from '@/store/admin';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const p2 = (n: number) => String(n).padStart(2, '0');
const day = (s: number | null) => {
  if (!s) return '—';
  const d = new Date(s * 1000);
  return p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + d.getFullYear();
};
const when = (s: number) => {
  const d = new Date(s * 1000);
  return day(s) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
};
const ORDER: Record<string, [string, 'ok' | 'err' | 'warn']> = {
  DELIVERED: ['Delivered', 'ok'],
  CANCELLED: ['Cancelled', 'err'],
  PLACED: ['New', 'warn'],
  ACCEPTED: ['Cooking', 'warn'],
  READY: ['Ready', 'warn'],
  ASSIGNED: ['Courier', 'warn'],
  PICKED: ['On the way', 'warn'],
};

/**
 * Milliy Admin · Restaurant — the whole card from the taxi server (src/admincards.js), in the driver card's blocks: the kitchen, the
 * owner, the money (sales, commission, wallet), the numbers and the last 20 orders; open / pause, approve a new one.
 */
export default function AdminRestaurantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const router = useRouter();
  const rid = Number(id);
  const [card, setCard] = useState<RestCard | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!rid) return;
    restaurantCard(rid)
      .then(setCard)
      .catch((e) => toast('Could not load the restaurant', e instanceof Error ? e.message : '', 'error'));
  }, [rid]);
  useEffect(load, [load]);

  if (!card) {
    return (
      <AdminStackScreen>
        <T w="b6" s={15} className="text-text-3">
          Loading…
        </T>
      </AdminStackScreen>
    );
  }

  const r = card.restaurant;
  const s = card.stats;
  const stats: [string, string][] = [
    [r.rating != null ? r.rating.toFixed(1) : '—', r.review_count ? r.review_count + ' reviews' : 'Rating'],
    [String(s.orders), 'Orders'],
    [String(s.today_orders), 'Today'],
    [money(s.sales_today), 'Sales today'],
    [money(s.sales_month), '30 days'],
    [money(r.wallet), 'Wallet'],
  ];
  const call = (p: string | null) => (p ? () => void Linking.openURL('tel:+' + p.replace(/\D/g, '')) : null);
  // the map app at the restaurant's point (Yandex Maps or Google Maps, whichever the phone opens geo: with)
  const map = r.lat && r.lng ? () => void Linking.openURL('geo:' + r.lat + ',' + r.lng + '?q=' + r.lat + ',' + r.lng + '(' + encodeURIComponent(r.name) + ')') : null;
  const info: InfoRow[] = [
    ['Phone', r.phone ? '+' + r.phone.replace(/^\+/, '') : '—', call(r.phone)],
    ['Address', r.address || '—', map],
    ['Hours', r.hours],
    ['Delivery time', r.time],
    ['Minimum order', r.min_order ? money(r.min_order) : 'None'],
    ['Cuisines', r.cuisines || '—'],
    ['Dishes on the menu', String(r.dishes), r.dishes ? () => router.push({ pathname: '/admin/restaurant/menu', params: { id: String(r.id), name: r.name } } as never) : null],
    ['Halal', r.halal ? 'Yes' : 'No'],
    ['Pickup', r.pickup ? 'Yes' : 'No'],
    ['Added', day(r.created_at)],
  ];
  const money_: InfoRow[] = [
    ['Sales in total', money(s.sales)],
    ['Delivered', String(s.delivered)],
    ['Cancelled', String(s.cancelled)],
    ['In progress now', String(s.active)],
    ['Last order', s.last_order_at ? when(s.last_order_at) : '—'],
  ];
  const owner: InfoRow[] = [['Owner', r.owner_phone ? (r.owner_name ? r.owner_name + ' · ' : '') + '+' + r.owner_phone : 'Not linked', call(r.owner_phone)]];

  // waits for the server (the store saves, then reloads the lists), then the card is asked again
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    await fn();
    setBusy(false);
    load();
  };

  return (
    <AdminStackScreen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Image source={{ uri: r.image }} contentFit="cover" transition={200} style={{ width: 72, height: 72, borderRadius: 20, backgroundColor: c.surface2 }} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <AdminEyebrow />
          <T w="d8" s={24} lh={1.05} ls={-0.02}>
            {r.name}
          </T>
          <T w="b5" s={13} className="text-text-3" numberOfLines={1}>
            {r.address}
          </T>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <StatusPill label={!r.active ? 'Switched off' : r.open ? 'Open' : 'Paused'} color={!r.active ? c.err : r.open ? c.ok : c.warn} height={26} />
        {card.sub.required && !card.sub.active ? <StatusPill label="Obuna tugagan" color={c.err} height={26} /> : null}
        {r.review !== 'approved' ? <StatusPill label={r.review === 'pending' ? 'Waiting for approval' : 'Rejected'} color={r.review === 'pending' ? c.warn : c.err} height={26} /> : null}
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {r.phone ? (
          <AButton label="Call" icon="call" fill tone="surface" height={46} size={14.5} style={{ flex: 1 }} onPress={() => void Linking.openURL('tel:+' + r.phone.replace(/\D/g, ''))} />
        ) : null}
        {r.owner_phone ? (
          <AButton label="Call owner" icon="call" tone="surface" height={46} size={14.5} style={{ flex: 1 }} onPress={() => void Linking.openURL('tel:+' + r.owner_phone!.replace(/\D/g, ''))} />
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', borderRadius: 16, borderWidth: 1, borderColor: c.line, overflow: 'hidden' }}>
        {stats.map(([v, l], i) => (
          <View
            key={l}
            style={{
              width: '33.333%',
              paddingVertical: 12,
              paddingHorizontal: 8,
              alignItems: 'center',
              gap: 2,
              borderRightWidth: i % 3 < 2 ? 1 : 0,
              borderTopWidth: i >= 3 ? 1 : 0,
              borderColor: c.line,
            }}>
            <T w="d8" s={17} numberOfLines={1}>
              {v}
            </T>
            <T w="b5" s={11} className="text-text-3" numberOfLines={1}>
              {l}
            </T>
          </View>
        ))}
      </View>

      <InfoRows title="Restaurant" rows={info} />
      <InfoRows title="Owner" rows={owner} />
      <SubBlock sub={card.sub} who="restaurant" />
      <InfoRows title="Money" rows={money_} />

      <AdminSection>{'Recent orders · ' + card.orders.length}</AdminSection>
      {card.orders.length ? (
        card.orders.map((o) => {
          const [label, tone] = ORDER[o.status] ?? [o.status, 'warn'];
          return (
            <Press key={o.id} onPress={() => router.push({ pathname: '/admin/order/[id]', params: { id: String(o.id) } } as never)} scale={0.98} haptic="select" accessibilityRole="button" accessibilityLabel={o.number + ', ' + label} style={{ paddingVertical: 12, gap: 3, borderBottomWidth: 1, borderBottomColor: c.line }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T w="b7" s={14.5} style={{ flex: 1 }} numberOfLines={1}>
                  {o.items || o.number}
                </T>
                <T w="b7" s={14}>
                  {money(o.total)}
                </T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T w="b5" s={12.5} className="text-text-3" style={{ flex: 1 }} numberOfLines={1}>
                  {[o.number, when(o.created_at), o.customer, o.mode === 'pickup' ? 'Pickup' : null, o.cancel_reason || null].filter(Boolean).join(' · ')}
                </T>
                <T w="b6" s={12} color={c[tone]}>
                  {label}
                </T>
              </View>
            </Press>
          );
        })
      ) : (
        <T w="b5" s={13.5} className="text-text-3">
          No orders yet
        </T>
      )}

      {r.review === 'pending' ? (
        <AButton label="Approve restaurant" icon="check_circle" onPress={() => void run(() => useAdmin.getState().reviewRestaurant(r.id, 'approved'))} height={56} size={16} haptic="success" style={{ marginTop: 8 }} />
      ) : null}
      <AButton
        label={r.open ? 'Pause new orders' : 'Open for orders'}
        icon={r.open ? 'stop_circle' : 'storefront'}
        tone={r.open ? 'danger' : 'inv'}
        onPress={() => void run(() => useAdmin.getState().toggleRestaurant(r.id, r.open))}
        style={{ marginTop: 8 }}
      />
    </AdminStackScreen>
  );
}
