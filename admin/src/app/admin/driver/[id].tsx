import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { driverCard, type DriverCard } from '@/features/admin/live';
import { InfoRows, type InfoRow } from '@/features/admin/InfoRows';
import { SubBlock } from '@/features/admin/SubBlock';
import { AButton, AdminEyebrow, AdminSection, AdminStackScreen, StatusPill, useStatusColor } from '@/features/admin/ui';
import { ini, money } from '@/lib/format';
import { adminLive } from '@/services/adminApi';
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
const KIND: Record<string, string> = { taxi: 'Taxi', delivery: 'Delivery', cargo: 'Cargo' };
const TRIP: Record<string, [string, 'ok' | 'err' | 'warn' | 'text3']> = {
  COMPLETED: ['Completed', 'ok'],
  CANCELLED: ['Cancelled', 'err'],
  IN_PROGRESS: ['On trip', 'warn'],
  ACCEPTED: ['Accepted', 'warn'],
  ARRIVED: ['Arrived', 'warn'],
  SEARCHING: ['Searching', 'text3'],
};

/**
 * Milliy Admin · Driver — the whole card from the taxi server (src/admincards.js): who, the car, the money, the numbers, the classes,
 * the documents, the last 20 trips and the complaints; approve, block, unblock. Opened by the driver's user id (an index in the demo).
 */
export default function AdminDriverScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { c } = useTheme();
  const col = useStatusColor();
  const drivers = useAdmin((s) => s.drivers);
  const trips = useAdmin((s) => s.trips);
  const uid = Number(id);
  // live: by the user id; the demo (no server): by the place in the list
  const dr = adminLive ? drivers.find((d) => d.uid === uid) : drivers[Number.isInteger(uid) ? uid : 0];
  const [card, setCard] = useState<DriverCard | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!adminLive || !uid) return;
    driverCard(uid)
      .then(setCard)
      .catch((e) => toast('Could not load the driver', e instanceof Error ? e.message : '', 'error'));
  }, [uid]);
  useEffect(load, [load]);

  if (!dr && !card) {
    return (
      <AdminStackScreen>
        <T w="b6" s={15} className="text-text-3">
          {adminLive ? 'Loading…' : 'Driver not found'}
        </T>
      </AdminStackScreen>
    );
  }

  const d = card?.driver;
  const s = card?.stats;
  const name = d?.name || dr?.name || '—';
  const status = dr?.status ?? (d && !d.verified ? 'Pending' : 'Offline');
  const pending = d ? !d.verified : status === 'Pending';
  const blocked = d ? d.blocked : !!dr?.blocked;
  const phone = d?.phone ?? dr?.phone;
  const carLine = d ? [d.car.make && d.car.model ? d.car.make + ' ' + d.car.model : d.car.name, d.car.plate].filter(Boolean).join(' · ') : dr?.car ?? '';

  const stats: [string, string][] = s
    ? [
        [d?.rating ? d.rating.toFixed(2) : '—', d?.rating_count ? d.rating_count + ' ratings' : 'Rating'],
        [String(s.trips), 'Trips'],
        [s.acceptance_pct != null ? s.acceptance_pct + '%' : '—', 'Acceptance'],
        [money(s.today), 'Today'],
        [money(s.week), '7 days'],
        [money(d?.balance ?? 0), 'Balance'],
      ]
    : [
        [dr?.rating ? dr.rating.toFixed(2) : '—', 'Rating'],
        [(dr?.acc ?? 0) + '%', 'Acceptance'],
        [money(dr?.earn ?? 0), 'Today'],
      ];

  const info: InfoRow[] = d
    ? [
        ['Phone', '+' + d.phone, () => void Linking.openURL('tel:+' + d.phone.replace(/\D/g, ''))],
        ['Joined', day(d.joined_at)],
        ['Driving since', d.license_date || '—'],
        ['Experience', d.experience_years != null ? d.experience_years + ' years' : '—'],
        ['Last trip', s?.last_trip_at ? when(s.last_trip_at) : '—'],
        ['Distance driven', (s?.distance_km ?? 0) + ' km'],
        ['Trips this month', String(s?.month_trips ?? 0)],
        ['Cancelled by driver', String(s?.cancelled ?? 0)],
        ['Earned in total', money(s?.earned ?? 0)],
      ]
    : [];
  const car: InfoRow[] = d
    ? [
        ['Car', [d.car.make, d.car.model].filter(Boolean).join(' ') || d.car.name || '—'],
        ['Year', d.car.year ? String(d.car.year) : '—'],
        ['Colour', d.car.color || '—'],
        ['Plate', d.car.plate || '—'],
      ]
    : [];
  const docs = adminLive ? (d?.docs ?? dr?.docs ?? []).map((x) => ({ l: x.label, s: x.detail, waiting: !x.ok })) : [];

  const act = async (what: 'approve' | 'block' | 'unblock') => {
    if (busy) return;
    if (!adminLive) {
      const i = drivers.indexOf(dr!);
      if (what === 'approve') useAdmin.getState().approveDriver(i);
      else useAdmin.getState().suspendDriver(i);
      return toast(what === 'approve' ? 'Driver approved' : 'Driver set offline', name, what === 'approve' ? 'how_to_reg' : 'block');
    }
    setBusy(true);
    await useAdmin.getState().driverAction(uid, what);
    setBusy(false);
    load();
  };

  return (
    <AdminStackScreen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.surface3, alignItems: 'center', justifyContent: 'center' }}>
          <T w="d8" s={24}>
            {ini(name)}
          </T>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <AdminEyebrow />
          <T w="d8" s={24} lh={1.05} ls={-0.02}>
            {name}
          </T>
          <T w="b5" s={13} className="text-text-3" numberOfLines={1}>
            {carLine}
          </T>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <StatusPill label={blocked ? 'Blocked' : status} color={blocked ? c.err : col(status)} height={26} />
        {card?.sub.required && !card.sub.active ? <StatusPill label="Obuna tugagan" color={c.err} height={26} /> : null}
        {d && !d.verified && d.app_status ? <StatusPill label={'Application: ' + d.app_status} color={c.warn} height={26} /> : null}
      </View>

      {phone ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <AButton label="Call" icon="call" fill tone="surface" height={46} size={14.5} style={{ flex: 1 }} onPress={() => void Linking.openURL('tel:+' + phone.replace(/\D/g, ''))} />
        </View>
      ) : null}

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

      {info.length ? <InfoRows title="Driver" rows={info} /> : null}
      {car.length ? <InfoRows title="Car" rows={car} /> : null}
      {card ? <SubBlock sub={card.sub} who="driver" /> : null}

      {card?.classes.length ? (
        <>
          <AdminSection>Classes</AdminSection>
          {card.classes.map((k) => (
            <View key={k.kind} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: 1, borderBottomColor: c.line }}>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T w="b6" s={14.5}>
                  {(KIND[k.kind] ?? k.kind) + (k.car ? ' · ' + k.car : '')}
                </T>
                <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
                  {[k.plate, k.color, k.note].filter(Boolean).join(' · ') || '—'}
                </T>
              </View>
              <StatusPill label={k.status === 'approved' ? 'Approved' : k.status === 'rejected' ? 'Rejected' : 'Waiting'} color={k.status === 'approved' ? c.ok : k.status === 'rejected' ? c.err : c.warn} />
            </View>
          ))}
        </>
      ) : null}

      {docs.length ? (
        <>
          <AdminSection>Documents</AdminSection>
          {docs.map((x) => (
            <Press
              key={x.l}
              // the photos and the checks are on the application (app/admin/application.tsx)
              onPress={() => router.push({ pathname: '/admin/application', params: { id: String(uid) } } as never)}
              disabled={!adminLive}
              scale={0.98}
              haptic="select"
              accessibilityRole="button"
              accessibilityLabel={x.l + ', ' + x.s}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: 1, borderBottomColor: c.line }}>
              <Icon name={x.waiting ? 'schedule' : 'check_circle'} size={22} fill color={x.waiting ? c.warn : c.ok} />
              <T w="b6" s={14.5} style={{ flex: 1 }}>
                {x.l}
              </T>
              <T w="b5" s={12.5} className="text-text-3">
                {x.s}
              </T>
              <Icon name="chevron_right" size={20} color={c.text3} />
            </Press>
          ))}
        </>
      ) : null}

      {card ? (
        <>
          <AdminSection>{'Recent trips · ' + card.rides.length}</AdminSection>
          {card.rides.length ? (
            card.rides.map((r) => {
              const [label, tone] = TRIP[r.status] ?? [r.status, 'text3'];
              const inList = trips.some((t) => t.id === '#' + r.id);
              return (
                <Press
                  key={r.id}
                  disabled={!inList}
                  onPress={() => router.push({ pathname: '/admin/trip/[id]', params: { id: '#' + r.id } })}
                  scale={0.98}
                  accessibilityRole="button"
                  accessibilityLabel={r.number + ', ' + label}
                  style={{ paddingVertical: 12, gap: 3, borderBottomWidth: 1, borderBottomColor: c.line }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <T w="b7" s={14.5} style={{ flex: 1 }} numberOfLines={1}>
                      {r.to_text || r.from_text || 'Trip'}
                    </T>
                    <T w="b7" s={14}>
                      {money(r.final_fare ?? r.est_fare ?? 0)}
                    </T>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <T w="b5" s={12.5} className="text-text-3" style={{ flex: 1 }} numberOfLines={1}>
                      {[r.number, when(r.created_at), r.passenger, r.rating ? '★ ' + r.rating : null].filter(Boolean).join(' · ')}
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
              No trips yet
            </T>
          )}

          {card.reports.length ? (
            <>
              <AdminSection>{'Complaints and SOS · ' + card.reports.length}</AdminSection>
              {card.reports.map((r) => (
                <View key={r.id} style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line }}>
                  <Icon name={/^SOS|RideCheck/.test(r.text) ? 'sos' : 'flag'} size={20} color={/^SOS|RideCheck/.test(r.text) ? c.err : c.warn} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T w="b6" s={14}>
                      {r.text}
                    </T>
                    <T w="b5" s={12} className="text-text-3">
                      {when(r.created_at) + (r.booking_id ? ' · T' + (1000 + r.booking_id) : '') + (r.role === 'driver' ? ' · from the driver' : '')}
                    </T>
                  </View>
                </View>
              ))}
            </>
          ) : null}
        </>
      ) : null}

      {pending ? (
        <AButton label="Approve driver" icon="how_to_reg" onPress={() => void act('approve')} height={56} size={16} haptic="success" style={{ marginTop: 8 }} />
      ) : blocked ? (
        <AButton label="Unblock driver" icon="lock_open" tone="surface" onPress={() => void act('unblock')} style={{ marginTop: 8 }} />
      ) : (
        <AButton label="Block driver" icon="block" tone="danger" onPress={() => void act('block')} style={{ marginTop: 8 }} />
      )}
    </AdminStackScreen>
  );
}

