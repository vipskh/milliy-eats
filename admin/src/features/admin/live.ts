import type { IconName } from '@/components/ui/icon-glyphs';
import type { ADriver, ADriverStatus, AOrder, APromo, ATicket, ATrip, ATripStatus } from '@/data/admin';
import { money } from '@/lib/format';
import { adminCall } from '@/services/adminApi';

/* The taxi server's admin API (taxi-server/src/admin.js, eats-admin.js) turned into the shapes the console's screens use. */

type CarModel = { id: string; name: string };
type DriverRow = {
  user_id: number;
  car_model_id: string;
  plate: string;
  status: 'offline' | 'online' | 'busy';
  verified: number;
  blocked: number;
  rating_sum: number;
  rating_count: number;
  balance: number;
  sub_until?: number;
  documents: string;
  phone: string;
  name: string;
  full_name: string;
};
type PromoRow = {
  code: string;
  title: string;
  pct: number;
  amount_off: number;
  cap: number;
  min_fare: number;
  max_uses: number;
  per_user: number;
  starts_at: number;
  ends_at: number;
  enabled: number;
  used: number;
};
type ReportRow = {
  id: number;
  role: string;
  booking_id: number | null;
  text: string;
  status: string;
  created_at: number;
  phone: string;
};
type StateRes = {
  car_models: CarModel[];
  drivers: DriverRow[];
  settings: Record<string, string>;
  last_24h: Record<string, number>;
  reports: ReportRow[];
  promos: PromoRow[];
};
type BookingRow = {
  id: number;
  status: 'SEARCHING' | 'ACCEPTED' | 'ARRIVED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  car_model_id: string;
  est_fare: number | null;
  final_fare: number | null;
  created_at: number;
  passenger: string;
  driver: string | null;
  from_text?: string;
  to_text?: string;
};
type EatsOrderRow = {
  id: number;
  number: string;
  status: string;
  total: number;
  created_at: number;
  phone: string;
  restaurant: string;
  items: string | null;
};
type RiderRow = {
  id: number;
  phone: string;
  name: string;
  trips: number;
  done: number;
  rating: number | null;
};
type DriverStats = Record<string, { trips: number; today: number; acceptance_pct: number | null }>;
type RestRow = {
  id: number;
  name: string;
  image: string;
  is_open: number;
  owner_phone: string | null;
  /** The owner's subscription ran out while subscriptions are on: the customers do not see it. */
  sub_expired?: boolean;
  review?: 'pending' | 'approved' | 'rejected';
  review_note?: string;
  address: string;
  commission_pct: number;
  rating_avg?: number | null;
  review_count?: number;
  orders?: number;
};

export type ARest = {
  id: number;
  name: string;
  img: string;
  open: boolean;
  owner: string | null;
  subExpired: boolean;
  review: 'pending' | 'approved' | 'rejected';
  note: string;
  address: string;
  commission: number;
  rating: number | null;
  reviews: number;
  orders: number;
};
export type AKpi = [string, string, string, IconName];
export type AAlert = [IconName, string, string, 'warn' | 'err' | 'info'];

export type LiveData = {
  trips: ATrip[];
  drivers: ADriver[];
  orders: AOrder[];
  tickets: ATicket[];
  promos: APromo[];
  rests: ARest[];
  riders: [string, string, string, string][];
  zones: [string, number][];
  surgeAuto: boolean;
  kpis: AKpi[];
  alerts: AAlert[];
  hours: [string, number][];
  raw: { promos: PromoRow[]; settings: Record<string, string> };
};

const nowS = () => Math.floor(Date.now() / 1000);

export function ago(at: number) {
  const m = Math.max(0, Math.round((nowS() - at) / 60));
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  if (m < 60 * 24) return Math.round(m / 60) + ' h ago';
  return Math.round(m / 1440) + ' d ago';
}

const TRIP_STATUS: Record<BookingRow['status'], ATripStatus> = {
  SEARCHING: 'Requested',
  ACCEPTED: 'Arriving',
  ARRIVED: 'Arriving',
  IN_PROGRESS: 'On trip',
  COMPLETED: 'Completed',
  CANCELLED: 'Canceled',
};
const TRIP_ETA: Record<ATripStatus, string> = {
  Requested: 'Matching',
  Arriving: 'On the way',
  'On trip': 'In progress',
  Completed: 'Done',
  Canceled: 'Canceled',
};

/** The five steps of an Eats order as the console shows four: New, Preparing, Picked up, Delivered. */
const ORDER_STEP: Record<string, number> = {
  PLACED: 0,
  ACCEPTED: 1,
  READY: 1,
  ASSIGNED: 2,
  PICKED: 2,
  DELIVERED: 3,
};
export const ORDER_NEXT: Record<string, string> = {
  PLACED: 'ACCEPTED',
  ACCEPTED: 'READY',
  READY: 'PICKED',
  ASSIGNED: 'PICKED',
  PICKED: 'DELIVERED',
};

function driverStatus(d: DriverRow): ADriverStatus {
  if (!d.verified) return 'Pending';
  if (d.blocked) return 'Offline';
  return d.status === 'busy' ? 'On trip' : d.status === 'online' ? 'Online' : 'Offline';
}

function promoTitle(p: PromoRow) {
  if (p.title) return p.title;
  return p.pct ? p.pct + '% off' : p.amount_off + ' so‘m off';
}

export async function loadAdminData(): Promise<LiveData> {
  const [state, bookings, orders, rests, riderRows, dstats] = await Promise.all([
    adminCall<StateRes>('GET', '/state'),
    adminCall<{ bookings: BookingRow[] }>('GET', '/bookings?limit=200'),
    adminCall<{ orders: EatsOrderRow[] }>('GET', '/eats/orders'),
    adminCall<{ restaurants: RestRow[] }>('GET', '/eats/restaurants'),
    // newer endpoints (taxi-server admin.js): an older server answers 404 and the console falls back
    adminCall<{ riders: RiderRow[] }>('GET', '/riders').catch(() => null),
    adminCall<{ stats: DriverStats }>('GET', '/driver-stats').catch(() => null),
  ]);
  const cars = new Map(state.car_models.map((m) => [m.id, m.name]));
  const t0 = nowS();

  const trips: ATrip[] = bookings.bookings.map((b) => {
    const status = TRIP_STATUS[b.status];
    return {
      id: '#' + b.id,
      bid: b.id,
      rider: b.passenger,
      driver: b.driver ?? 'Unassigned',
      veh: cars.get(b.car_model_id) ?? b.car_model_id,
      status,
      from: b.from_text ?? '',
      to: b.to_text ?? '',
      fare: b.final_fare ?? b.est_fare ?? 0,
      eta: TRIP_ETA[status],
    };
  });

  const drivers: ADriver[] = state.drivers.map((d) => {
    let docs: ADriver['docs'];
    try {
      docs = JSON.parse(d.documents || '[]');
    } catch {
      docs = [];
    }
    return {
      uid: d.user_id,
      phone: d.phone,
      name: d.full_name || d.name || d.phone,
      car: (cars.get(d.car_model_id) ?? d.car_model_id) + ' · ' + d.plate,
      rating: d.rating_count ? Math.round((d.rating_sum / d.rating_count) * 100) / 100 : 0,
      status: driverStatus(d),
      trips: dstats?.stats[d.user_id]?.trips ?? 0,
      acc: dstats?.stats[d.user_id]?.acceptance_pct ?? 0,
      earn: dstats?.stats[d.user_id]?.today ?? 0,
      balance: d.balance,
      blocked: !!d.blocked,
      subExpired: !!Number(state.settings.driver_subs) && !!d.verified && (d.sub_until ?? 0) <= Date.now() / 1000,
      docs,
    };
  });

  const eatsOrders: AOrder[] = orders.orders
    .filter((o) => o.status in ORDER_STEP)
    .map((o) => ({
      oid: o.id,
      st: o.status,
      no: o.number,
      rest: o.restaurant,
      who: o.phone,
      items: o.items ?? '',
      total: o.total,
      step: ORDER_STEP[o.status],
    }));

  const tickets: ATicket[] = state.reports
    .filter((r) => r.status === 'new')
    .map((r) => ({
      rid: r.id,
      t: r.text.slice(0, 80) || 'Report',
      who: r.phone,
      pri: 'Medium',
      time: ago(r.created_at),
      icon: 'report',
    }));

  const promos: APromo[] = state.promos.map((p) => ({
    code: p.code,
    t: promoTitle(p),
    uses: String(p.used),
    on: !!p.enabled,
  }));

  const restList: ARest[] = rests.restaurants.map((r) => ({
    id: r.id,
    name: r.name,
    img: r.image,
    open: !!r.is_open,
    owner: r.owner_phone,
    subExpired: !!r.sub_expired,
    review: r.review ?? 'approved',
    note: r.review_note ?? '',
    address: r.address,
    commission: r.commission_pct,
    rating: r.rating_avg != null ? Math.round(r.rating_avg * 10) / 10 : null,
    reviews: r.review_count ?? 0,
    orders: r.orders ?? 0,
  }));

  // riders: from the server's list; an older server: who asked for trips lately, most trips first
  const counts = new Map<string, number>();
  for (const b of bookings.bookings) counts.set(b.passenger, (counts.get(b.passenger) ?? 0) + 1);
  const riders: [string, string, string, string][] = riderRows
    ? riderRows.riders.map((r) => [
        r.name || r.phone,
        r.rating ? r.rating.toFixed(2) : '',
        r.done + (r.done === 1 ? ' trip' : ' trips'),
        r.done >= 5 ? 'Regular' : 'New',
      ])
    : [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([phone, n]) => [phone, '', n + (n === 1 ? ' trip' : ' trips'), n >= 5 ? 'Regular' : 'New']);

  const s = state.settings;
  const zones: [string, number][] = [
    ['Highest multiplier', Number(s.surge_max) || 2],
    ['Lowest multiplier', Number(s.surge_min) || 1],
  ];

  // the KPIs (last 24 hours), trips per hour and what needs attention
  const day = bookings.bookings.filter((b) => b.created_at >= t0 - 86400);
  const gross = day.reduce((a, b) => a + (b.status === 'COMPLETED' ? (b.final_fare ?? 0) : 0), 0);
  const online = state.drivers.filter((d) => d.verified && !d.blocked && d.status !== 'offline').length;
  const eats24 = orders.orders.filter((o) => o.created_at >= t0 - 86400).length;
  const total24 = Object.values(state.last_24h).reduce((a, n) => a + n, 0);
  const kpis: AKpi[] = [
    ['Trips, 24 h', String(total24), 'last 24 h', 'route'],
    ['Gross bookings', money(gross), 'completed', 'payments'],
    ['Drivers online', String(online), 'of ' + state.drivers.length, 'badge'],
    ['Eats orders', String(eats24), 'last 24 h', 'restaurant'],
  ];

  const hours: [string, number][] = [];
  const bins: number[] = [];
  for (let i = 7; i >= 0; i--) {
    const from = t0 - (i + 1) * 3600;
    const n = bookings.bookings.filter((b) => b.created_at >= from && b.created_at < from + 3600).length;
    bins.push(n);
    hours.push([new Date((from + 3600) * 1000).getHours() + 'h', n]);
  }
  const peak = Math.max(1, ...bins);
  for (let i = 0; i < hours.length; i++) hours[i][1] = Math.round((bins[i] / peak) * 100);

  const alerts: AAlert[] = [];
  if (tickets.length)
    alerts.push([
      'report',
      tickets.length + (tickets.length === 1 ? ' open report' : ' open reports'),
      tickets[0].t,
      'err',
    ]);
  const waiting = drivers.filter((d) => d.status === 'Pending').length;
  if (waiting)
    alerts.push([
      'how_to_reg',
      waiting + (waiting === 1 ? ' driver awaiting approval' : ' drivers awaiting approval'),
      drivers.find((d) => d.status === 'Pending')!.name,
      'info',
    ]);
  const applied = restList.filter((r) => r.review === 'pending');
  if (applied.length)
    alerts.push([
      'storefront',
      applied.length + (applied.length === 1 ? ' restaurant application' : ' restaurant applications'),
      applied[0].name,
      'info',
    ]);
  const placed = orders.orders.filter((o) => o.status === 'PLACED').length;
  if (placed)
    alerts.push([
      'restaurant',
      placed + (placed === 1 ? ' new Eats order' : ' new Eats orders'),
      'Waiting for the restaurant to accept',
      'warn',
    ]);
  const searching = trips.filter((t) => t.status === 'Requested').length;
  if (searching)
    alerts.push([
      'bolt',
      searching + (searching === 1 ? ' trip looking for a driver' : ' trips looking for a driver'),
      'Requested, not yet accepted',
      'warn',
    ]);

  return {
    trips,
    drivers,
    orders: eatsOrders,
    tickets,
    promos,
    rests: restList,
    riders,
    zones,
    surgeAuto: !!Number(s.surge_on),
    kpis,
    alerts,
    hours,
    raw: { promos: state.promos, settings: s },
  };
}

/* ---- the actions (each one is a call to the admin API; the store reloads afterwards) */

export const cancelBooking = (bid: number) => adminCall('POST', '/booking-cancel/' + bid, {});
export const refundBooking = (bid: number) =>
  adminCall<{ amount: number }>('POST', '/booking-refund/' + bid, {});
export const approveDriver = (uid: number) =>
  adminCall('PUT', '/drivers/' + uid, { verified: true, blocked: false });
export const suspendDriver = (uid: number) => adminCall('PUT', '/drivers/' + uid, { blocked: true });
export const unblockDriver = (uid: number) => adminCall('PUT', '/drivers/' + uid, { blocked: false });

/** One driver's whole card (taxi-server src/admincards.js). */
export type DriverCard = {
  driver: {
    user_id: number; name: string; phone: string; joined_at: number; created_at: number; status: 'offline' | 'online' | 'busy';
    verified: boolean; blocked: boolean; balance: number; sub_until: number; sub_active: boolean; rating: number | null; rating_count: number;
    experience_years: number | null; license_date: string | null; app_status: string; app_note: string;
    car: { name: string | null; make: string | null; model: string | null; year: number | null; color: string | null; plate: string };
    docs: { label: string; ok: boolean; detail: string }[];
  };
  classes: { kind: string; status: 'pending' | 'approved' | 'rejected'; plate: string; color: string; note: string; car: string | null }[];
  stats: { trips: number; cancelled: number; earned: number; today: number; week: number; month_trips: number; distance_km: number; last_trip_at: number | null; acceptance_pct: number | null };
  rides: { id: number; number: string; status: string; from_text: string; to_text: string | null; est_fare: number | null; final_fare: number | null; created_at: number; finished_at: number | null; rating: number | null; rating_comment: string | null; passenger: string }[];
  reports: { id: number; role: string; booking_id: number | null; text: string; status: string; created_at: number }[];
  sub: SubInfo;
};
/** A subscription (the driver's, or the restaurant owner's) and its Click payments; `required` false: it is switched off or not needed. */
export type SubInfo = {
  required: boolean;
  until: number;
  active: boolean;
  owner?: boolean;
  trial_used?: boolean;
  payments: { id: number; amount: number; plan: string; status: 'prepared' | 'paid' | 'cancelled'; created_at: number; updated_at: number }[];
};
export const driverCard = (uid: number) => adminCall<DriverCard>('GET', '/driver-card/' + uid);

/** One restaurant's whole card (taxi-server src/admincards.js). */
export type RestCard = {
  restaurant: {
    id: number; name: string; image: string; phone: string; address: string; lat: number; lng: number; open: boolean; active: boolean;
    review: 'pending' | 'approved' | 'rejected'; review_note: string; hours: string; time: string; min_order: number; price_level: number;
    wallet: number; halal: boolean; pickup: boolean; cuisines: string; dishes: number; rating: number | null; review_count: number;
    owner_phone: string | null; owner_name: string | null; created_at: number;
  };
  stats: { orders: number; delivered: number; cancelled: number; active: number; today_orders: number; sales: number; sales_today: number; sales_month: number; last_order_at: number | null };
  orders: { id: number; number: string; status: string; total: number; mode: string; cancel_reason: string; created_at: number; customer: string; items: string | null }[];
  sub: SubInfo;
};
export const restaurantCard = (id: number) => adminCall<RestCard>('GET', '/restaurant-card/' + id);

/** A restaurant's menu as the server keeps it (GET /admin/api/eats/restaurants/<id>/menu). */
export type RestMenu = {
  sections: { id: number; title: string }[];
  items: { id: number; section_id: number | null; name: string; description: string; price: number; image: string; is_available: number }[];
};
export const restaurantMenu = (id: number) => adminCall<RestMenu>('GET', '/eats/restaurants/' + id + '/menu');

/** One Eats order with its dishes (GET /admin/api/eats/orders/<id>). */
export type EatsOrder = {
  order: {
    id: number; number: string; status: string; subtotal: number; delivery_fee: number; service_fee: number; tip: number; discount: number;
    total: number; note: string; utensils: number; address: string; address_details: string; created_at: number; restaurant: string; phone: string;
  };
  items: { name: string; options: string; unit_price: number; qty: number; note: string }[];
};
export const eatsOrder = (id: number) => adminCall<EatsOrder>('GET', '/eats/orders/' + id);
export const advanceOrder = (oid: number, st: string) =>
  adminCall('POST', '/eats/orders/' + oid + '/status', { status: ORDER_NEXT[st] });
/** The restaurant's owner by phone: he signs in to Milliy Biznes with it ('' takes the restaurant from him). */
export const setRestaurantOwner = (id: number, phone: string) =>
  adminCall('PUT', '/eats/restaurants/' + id, { owner_phone: phone });
/** The owner's application (Milliy Biznes): approved = shown to customers; rejected = he is told why. */
export const setRestaurantReview = (id: number, review: 'approved' | 'rejected', note = '') =>
  adminCall('PUT', '/eats/restaurants/' + id, { review, review_note: note });
export const setRestaurantOpen = (id: number, open: boolean) =>
  adminCall('PUT', '/eats/restaurants/' + id, { is_open: open });
export const resolveReport = (rid: number) => adminCall('PUT', '/reports/' + rid, { status: 'done' });
export const setSetting = (key: string, value: number) => adminCall('PUT', '/settings', { [key]: value });
export const setPromoEnabled = (p: PromoRow, enabled: boolean) =>
  adminCall('PUT', '/promos/' + encodeURIComponent(p.code), { ...p, enabled });
export const createPromo = (code: string, title: string, pct: number) =>
  adminCall('POST', '/promos', { code, title, pct, per_user: 1, enabled: true });
