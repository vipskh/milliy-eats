import AsyncStorage from '@react-native-async-storage/async-storage';

import { config } from './config';

/** The taxi server (taxi-server/), driver side: sign-in by phone + SMS code (a driver the admin registered), offers, trips, earnings. */
export const taxiOn = !!config.taxiUrl;

export class TaxiError extends Error {
  constructor(
    public code: string,
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const KEY = 'milliy.driver.token';
let token: string | null = null;
const ready: Promise<void> = AsyncStorage.getItem(KEY)
  .then((t) => {
    token = t;
  })
  .catch(() => {});

/** Called when the server turns the token down (or there is none): the app goes back to sign-in. */
export const authLost: { fn: (() => void) | null } = { fn: null };
export const hasToken = async () => (await ready, !!token);
/** The sign-in header for calls made outside `call` (the support chat: services/support.ts, its photos). */
export const authHeaders = async (): Promise<Record<string, string>> => (await ready, token ? { Authorization: 'Bearer ' + token } : {});
/** The live-updates socket's address (services/live.ts), or null when signed out. */
export const liveUrl = async () => (await ready, token && taxiOn ? config.taxiUrl.replace(/^http/, 'ws') + '/v1/live?token=' + encodeURIComponent(token) : null);

export async function setToken(t: string | null) {
  await ready;
  token = t;
  try {
    if (t) await AsyncStorage.setItem(KEY, t);
    else await AsyncStorage.removeItem(KEY);
  } catch {
    // the session then lasts until the app is closed
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  await ready;
  // a reading (GET) that did not get through (the phone's network dropped for a moment, or 12 s passed) is tried once more after
  // 1.5 s; a change (POST, PUT, DELETE) is not, so nothing is done twice
  let res: Response;
  for (let attempt = 0; ; attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 12000);
    try {
      res = await fetch(config.taxiUrl + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctl.signal,
      });
      break;
    } catch {
      if (method !== 'GET' || attempt >= 1) throw new TaxiError('network', 0, 'network');
    } finally {
      clearTimeout(timer);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  const j = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string } } & T;
  if (!res.ok) {
    if (res.status === 401) {
      await setToken(null);
      authLost.fn?.();
    }
    throw new TaxiError(j.error?.code ?? 'server', res.status, j.error?.message ?? 'server');
  }
  return j;
}

// ---- shapes the server answers with (see taxi-server/src/bookings.js, index.js)
export type BookingStatus = 'SEARCHING' | 'ACCEPTED' | 'ARRIVED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type Place = { lat: number; lng: number; text: string };
export type DriverBooking = {
  id: number;
  number: string;
  status: BookingStatus;
  car: { id: string; name: string };
  from: Place;
  to: Place | null;
  via: Place | null;
  comment: string;
  estimate: { distance_m: number | null; duration_s: number | null; fare: number | null };
  fare: number | null;
  commission: number | null;
  passenger: { name: string; phone: string | null };
  /** A delivery or cargo order: the parcel and who receives it (his phone once the order is accepted). */
  parcel?: { size: string | null; note: string; recipient: { name: string; phone: string | null } | null } | null;
  /** What the passenger asked for (a pet, the door, special needs) and, when the ride is for another person, who (his phone once accepted). */
  /** What the driver collects in cash (the fare less the promo discount); 0 collected when it is paid from the passenger's wallet. */
  to_pay?: number;
  payment?: 'CASH' | 'WALLET';
  promo?: { code: string; discount: number };
  tip?: number;
  tags?: string[];
  options?: string[];
  other?: { name: string; phone: string | null } | null;
  pickup_distance_m: number | null;
  meter: { distance_m: number; wait_s: number; fare_so_far: number | null; mode: 'fixed' | 'meter' | null };
  offer_seconds_left: number | null;
  chat_unread: number;
  /** /v1/driver/active: an order taken during the trip (order chaining), waiting until this trip ends. */
  next?: DriverBooking | null;
  arrived_at: number | null;
  /** Waiting at the pickup: the free seconds of this order and the so'm per minute after them (the passenger pays them). */
  wait?: { free_s: number; per_min: number };
  started_at: number | null;
};
export type DriverDoc = { label: string; ok: boolean; detail: string; optional?: boolean };
export type DriverMe = {
  user: { id: number; phone: string; name: string; lang: 'uz' | 'ru' | 'en' | 'qq' };
  driver: { car_model_id: string; plate: string; color: string; status: 'offline' | 'online' | 'busy'; verified: boolean; blocked: boolean; rating: number | null; rating_count: number; documents: DriverDoc[]; trips_total?: number; since?: number; photos?: { face: string | null; car: string | null }; balance?: number };
};
/** One of the driver's trips in full (GET /v1/driver/trips/:id); the passenger's phone only for a day after it. */
export type TripDetail = {
  id: number;
  number: string;
  status: 'COMPLETED' | 'CANCELLED';
  car: string;
  cancelled_by: 'passenger' | 'driver' | 'system' | null;
  passenger: { name: string; phone: string | null };
  from: Place;
  via: string | null;
  to: Place | null;
  created_at: number;
  accepted_at: number | null;
  arrived_at: number | null;
  started_at: number | null;
  finished_at: number | null;
  distance_m: number | null;
  duration_s: number | null;
  wait_s: number;
  fare: number | null;
  commission: number | null;
  cancel_fee: number;
  discount: number;
  tip: number;
  surge: number;
  payment: string;
  net: number | null;
  comment: string | null;
  rating: number | null;
  rating_comment: string | null;
  passenger_rating: number | null;
  track: [number, number][];
};
export type Totals = { trips: number; fare: number; commission: number; net: number; distance_m: number };
export type Earnings = { today: Totals; week: Totals; acceptance_pct: number | null };
export type TripRow = {
  id: number;
  number: string;
  status: 'COMPLETED' | 'CANCELLED';
  car: string;
  from: string;
  to: string;
  fare: number | null;
  commission: number | null;
  cancel_fee?: number;
  net: number | null;
  distance_m: number;
  wait_s: number;
  started_at: number | null;
  finished_at: number | null;
  created_at: number;
  passenger_rating: number | null;
};
/** The subscription (instead of a commission), as the server counts it: the app counts `seconds_left` down on its own clock. */
export type SubPlan = { id: 'day' | 'week' | 'month'; price: number; days: number };
export type SubView = { on: boolean; active: boolean; until: number; seconds_left: number; plans: SubPlan[] };

/** The kinds a driver works in and their applications; the classes of each kind for the forms. */
export type KindsView = {
  kinds: { kind: 'taxi' | 'delivery' | 'cargo'; car_model_id: string; car: string; plate: string; color: string; status: 'pending' | 'approved' | 'rejected'; note: string; /** an approved kind he takes orders in now */ on?: boolean }[];
  classes: { kind: 'taxi' | 'delivery' | 'cargo'; models: { id: string; name: string }[] }[];
  /** The years of driving he gave before, and what the application asks for. */
  experience_years?: number | null;
  requirements?: { min_experience: number };
};

/** The driver's application (taxi-server src/application.js): the class is the admin's answer, never the driver's pick. */
export type DocPart = { part: string; group: string; label: string; optional: boolean; sent: boolean; status: 'sent' | 'ok' | 'rejected' | null; note: string; updated_at: number | null };
export type AppCar = { make: string; model: string; year: number | null; plate: string; color: string };
export type ApplicationView = {
  status: 'draft' | 'sent' | 'approved' | 'rejected';
  note: string;
  sent_at: number | null;
  full_name: string;
  license_date: string;
  experience_years: number | null;
  car: AppCar;
  want_kinds: ('taxi' | 'delivery' | 'cargo')[];
  kinds: { kind: 'taxi' | 'delivery' | 'cargo'; status: 'pending' | 'approved' | 'rejected'; note: string; car: string | null }[];
  requirements: { min_experience: number };
  docs: DocPart[];
  /** what keeps it from being sent: full_name, license_date, experience, car, kinds, doc:<part> */
  missing: string[];
};

export type Balance = { balance: number; min_balance: number; can_work: boolean; entries: { id: number; amount: number; kind: string; booking_id: number | null; note: string; created_at: number }[] };
export type ChatMsg = { id: number; mine: boolean; text: string; at: number };
export type CancelReason = { id: number; uz: string; ru: string; en?: string; qq: string };

/** A lost item of one of the driver's rides (number: the ride's "T1234"). */
export type LostItem = {
  id: number;
  booking_id: number;
  number: string;
  text: string;
  created_at: number;
  /** He said "found" and has not given it back yet: the passenger's phone to call (for a few days only). */
  found?: boolean;
  passenger?: { name: string; phone: string } | null;
};

export const taxi = {
  tgStart: (role: 'passenger' | 'driver' | 'owner', register = false) => call<{ token: string; url: string; expires_in: number }>('POST', '/v1/auth/tg/start', { role, register }),
  tgStatus: (token: string) => call<{ status: 'waiting' | 'done'; token?: string; is_new?: boolean; user?: { id: number; phone: string; name: string; lang: string } }>('GET', `/v1/auth/tg/${token}`),
  otpStart: (phone: string) => call<{ ok: boolean; dev_code?: string }>('POST', '/v1/auth/otp/start', { phone }),
  otpVerify: (phone: string, code: string, register?: boolean) =>
    call<{ token: string; is_new: boolean; user: { id: number; phone: string; name: string; lang: string } }>('POST', '/v1/auth/otp/verify', { phone, code, role: 'driver', ...(register ? { register: true } : {}) }),
  config: () => call<{ cancel_reasons: { driver: CancelReason[] }; offer_seconds: number }>('GET', '/v1/config'),
  balance: () => call<Balance>('GET', '/v1/driver/balance'),
  kinds: () => call<KindsView>('GET', '/v1/driver/kinds'),
  /** An approved kind on or off for a while (the chips on the home screen); the last one on cannot go off (409 last_kind). */
  kindToggle: (kind: 'taxi' | 'delivery' | 'cargo', on: boolean) => call<KindsView>('PUT', '/v1/driver/kinds/' + kind, { on }),
  applyKind: (b: { kind: string; car_model_id: string; plate: string; color: string; experience_years?: number }) => call<KindsView>('POST', '/v1/driver/apply', b),
  /** The server's car classes (taxi, delivery, cargo): the ones a driver can work in. */
  classes: () => call<{ car_models: { id: string; name: string; category?: string }[] }>('GET', '/v1/config'),
  sub: () => call<SubView>('GET', '/v1/driver/sub'),
  subBuy: (plan: SubPlan['id']) => call<{ id: number; amount: number; url: string }>('POST', '/v1/driver/sub/buy', { plan }),
  payment: (id: number) => call<{ id: number; amount: number; status: 'new' | 'prepared' | 'paid' | 'cancelled' }>('GET', `/v1/driver/payments/${id}`),
  setCar: (b: { car_model_id?: string; plate?: string; color?: string }) => call<{ driver: DriverMe['driver'] }>('PATCH', '/v1/driver/me', b),
  /** The driver's face or car picture, sent as it is (the server keeps up to 800 KB). */
  uploadPhoto: async (kind: 'face' | 'car', uri: string) => {
    await ready;
    const blob = await (await fetch(uri)).blob();
    const res = await fetch(config.taxiUrl + '/v1/driver/photo/' + kind, { method: 'PUT', headers: { 'Content-Type': blob.type || 'image/jpeg', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: blob });
    const j = (await res.json().catch(() => ({}))) as { url?: string; error?: { code: string; message: string } };
    if (!res.ok) throw new TaxiError(j.error?.code ?? 'server', res.status, j.error?.message ?? 'Server xatosi');
    return j.url ?? '';
  },
  pushToken: (token: string, app: 'taxi' | 'driver' | 'biznes') => call<{ ok: boolean }>('POST', '/v1/push/token', { token, app }),
  pushTokenDrop: (token: string) => call<{ ok: boolean }>('POST', '/v1/push/token/delete', { token }),
  application: () => call<ApplicationView>('GET', '/v1/driver/application'),
  applicationSave: (b: { full_name?: string; license_date?: string; car?: Partial<AppCar>; kinds?: string[] }) => call<ApplicationView>('PUT', '/v1/driver/application', b),
  applicationSubmit: () => call<ApplicationView>('POST', '/v1/driver/application/submit', {}),
  /** A photo of a document, sent as it is (the server keeps up to 3 MB, in private storage). */
  docUpload: async (part: string, uri: string) => {
    await ready;
    const blob = await (await fetch(uri)).blob();
    const res = await fetch(config.taxiUrl + '/v1/driver/docs/' + part, { method: 'PUT', headers: { 'Content-Type': blob.type || 'image/jpeg', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: blob });
    const j = (await res.json().catch(() => ({}))) as ApplicationView & { error?: { code: string; message: string } };
    if (!res.ok) throw new TaxiError(j.error?.code ?? 'server', res.status, j.error?.message ?? 'Server xatosi');
    return j as ApplicationView;
  },
  me: () => call<DriverMe>('GET', '/v1/driver/me'),
  setLang: (lang: string) => call<DriverMe>('PATCH', '/v1/driver/me', { lang }),
  setName: (name: string) => call<{ user: DriverMe['user'] }>('PATCH', '/v1/driver/me', { name }),
  setOnline: (online: boolean) => call<{ ok: boolean }>('POST', '/v1/driver/status', { online }),
  location: (p: { lat: number; lng: number; heading?: number | null }) => call<{ ok: boolean }>('POST', '/v1/driver/location', p),
  offer: () => call<{ offer: DriverBooking | null }>('GET', '/v1/driver/offer'),
  active: () => call<{ booking: DriverBooking | null }>('GET', '/v1/driver/active'),
  accept: (id: number) => call<{ booking: DriverBooking }>('POST', `/v1/driver/bookings/${id}/accept`, {}),
  decline: (id: number) => call<{ ok: boolean }>('POST', `/v1/driver/bookings/${id}/decline`, {}),
  /** A passenger left something in the car: the requests waiting for this driver's answer (the server's src/inbox.js). */
  lostList: () => call<{ items: LostItem[] }>('GET', '/v1/driver/lost'),
  lostAnswer: (id: number, answer: 'found' | 'not_found' | 'returned', note?: string) => call<{ ok: boolean; passenger?: { name: string; phone: string } }>('POST', `/v1/driver/lost/${id}`, { answer, note }),
  arrived: (id: number) => call<{ booking: DriverBooking }>('POST', `/v1/driver/bookings/${id}/arrived`, {}),
  start: (id: number) => call<{ booking: DriverBooking }>('POST', `/v1/driver/bookings/${id}/start`, {}),
  /** `route`: Yandex's road of a trip without a destination (see services/tripRoad). */
  finish: (id: number, code?: string, route?: { distance_m: number; duration_s: number } | null) =>
    call<{ booking: DriverBooking }>('POST', `/v1/driver/bookings/${id}/finish`, { ...(code ? { code } : {}), ...(route ? { route } : {}) }),
  cancel: (id: number, reasonId?: number) => call<{ ok: boolean }>('POST', `/v1/driver/bookings/${id}/cancel`, { reason_id: reasonId }),
  ratePassenger: (id: number, stars: number) => call<{ ok: boolean }>('POST', `/v1/driver/bookings/${id}/rate`, { stars }),
  messages: (id: number, after = 0) => call<{ messages: ChatMsg[] }>('GET', `/v1/driver/bookings/${id}/messages?after=${after}`),
  sendMessage: (id: number, text: string) => call<{ message: ChatMsg }>('POST', `/v1/driver/bookings/${id}/messages`, { text }),
  report: (b: { text: string; booking_id?: number }) => call<{ ok: boolean }>('POST', '/v1/driver/reports', b),
  trips: (limit = 30) => call<{ trips: TripRow[] }>('GET', '/v1/driver/trips?limit=' + limit),
  trip: (id: number) => call<{ trip: TripDetail }>('GET', '/v1/driver/trips/' + id),
  earnings: () => call<Earnings>('GET', '/v1/driver/earnings'),
};
