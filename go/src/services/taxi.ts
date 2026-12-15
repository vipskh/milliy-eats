import AsyncStorage from '@react-native-async-storage/async-storage';

import { config } from './config';

/** The app's language, for the addresses Yandex gives back (read when asked: store/app is not imported here, it imports this file). */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const appLang = (): string => (require('@/store/app') as typeof import('@/store/app')).useApp.getState().lang;
import type { Suggestion } from '@/lib/suggestions';

/** The taxi server (taxi-server/): sign-in by phone + SMS code, quotes, bookings. Active when EXPO_PUBLIC_TAXI_URL is set. */
export const taxiOn = !!config.taxiUrl;

export class TaxiError extends Error {
  constructor(
    public code: string,
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const KEY = 'milliy.taxi.token';
let token: string | null = null;
const ready: Promise<void> = AsyncStorage.getItem(KEY)
  .then((t) => {
    token = t;
  })
  .catch(() => {});

/** Called when the server turns the token down (or there is none): the app goes back to sign-in. */
export const authLost: { fn: (() => void) | null } = { fn: null };
export const hasToken = async () => (await ready, !!token);
/** The session token for the calls made outside `call` (Milliy Assistant's stream). */
export const taxiBearer = async () => (await ready, token);
/** The live-updates socket's address (services/live.ts), or null when signed out. */
export const liveUrl = async () => (await ready, token && taxiOn ? config.taxiUrl.replace(/^http/, 'ws') + '/v1/live?token=' + encodeURIComponent(token) : null);
/** The Eats screen's socket for the restaurants' changes near a delivery point (services/live.ts `watchEats`), or null when signed out. */
export const eatsLiveUrl = async (lat: number, lng: number) =>
  (await ready, token && taxiOn ? config.taxiUrl.replace(/^http/, 'ws') + `/v1/live/eats?lat=${lat}&lng=${lng}&token=` + encodeURIComponent(token) : null);
/** The map's socket for the cars near a pickup (services/live.ts `watchCars`), or null when signed out. */
export const carsUrl = async (lat: number, lng: number) =>
  (await ready, token && taxiOn ? config.taxiUrl.replace(/^http/, 'ws') + `/v1/live/cars?lat=${lat}&lng=${lng}&token=` + encodeURIComponent(token) : null);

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

/** The same call for the other services of the taxi server (Eats: services/eatsApi.ts). */
export const taxiCall = <T,>(method: string, path: string, body?: unknown) => call<T>(method, path, body);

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
      if (method !== 'GET' || attempt >= 1) throw new TaxiError('network', 0, 'Server bilan aloqa yo‘q');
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
    throw new TaxiError(j.error?.code ?? 'server', res.status, j.error?.message ?? 'Server xatosi', j.error as never);
  }
  return j;
}

// ---- shapes the server answers with (see taxi-server/src/bookings.js)
export type BookingStatus = 'SEARCHING' | 'ACCEPTED' | 'ARRIVED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
/** RideCheck's open question (taxi-server src/ridecheck.js): a long stop, a far longer trip, or the driver's phone gone quiet. */
export type RideCheckAsk = { kind: 'stop' | 'long' | 'signal'; asked_at: number; title: string; body: string };

export type ServerBooking = {
  /** RideCheck asks "Is everything OK?" (null: nothing asked). */
  ridecheck?: RideCheckAsk | null;
  id: number;
  number: string;
  status: BookingStatus;
  car: { id: string; name: string };
  from: { lat: number; lng: number; text: string };
  to: { lat: number; lng: number; text: string } | null;
  via: { lat: number; lng: number; text: string } | null;
  estimate: { distance_m: number | null; duration_s: number | null; fare: number | null };
  fare: number | null;
  /** Laym (the bonus) on this trip: asked for, what it pays (the estimate until the trip is over) and what came back. */
  laym?: { use: boolean; used: number; earned: number };
  /** The 4 digits the receiver tells the courier (delivery and cargo). */
  delivery_code?: string | null;
  parcel?: { size: string; note: string; recipient: { name: string; phone: string | null } } | null;
  rating: number | null;
  cancelled_by: 'passenger' | 'driver' | 'system' | null;
  created_at: number;
  accepted_at: number | null;
  arrived_at: number | null;
  /** Waiting at the pickup: the free seconds of this order and the so'm per minute after them. */
  wait?: { free_s: number; per_min: number };
  started_at: number | null;
  finished_at: number | null;
  driver: {
    name: string;
    phone: string;
    plate: string;
    color: string;
    car: string;
    rating: number | null;
    rating_count?: number;
    trips_total?: number;
    since?: number;
    lat: number | null;
    lng: number | null;
    heading: number | null;
    eta_s: number | null;
    /** The driver's face and car pictures (addresses on the taxi server). */
    photos?: { face: string | null; car: string | null };
  } | null;
  meter: { distance_m: number; wait_s: number; fare_so_far: number | null; mode?: string | null; trip_distance_m?: number | null; trip_duration_s?: number | null; track?: [number, number][] };
  chat_unread?: number;
  /** What cancelling costs right now, what the fee is, how long cancelling is free after the driver accepted (s), what was charged. */
  cancel_fee_now?: number;
  cancel_fee_amount?: number;
  cancel_free_s?: number;
  cancel_fee?: number;
};
export type ServerMsg = { id: number; mine: boolean; text: string; at: number };
/** The road's km and minutes (Yandex's, with traffic) the phone found: the server prices with them when they are believable. */
export type TripRoute = { distance_m: number; duration_s: number };

export type CarModel = { id: string; name: string; seats: number; image: string; info?: import('@/lib/classinfo').ClassInfo; start_fee: number; per_km: number; per_min_wait: number; min_fare: number };
export type Point = { lat: number; lng: number; text?: string };
export type GeoPlace = { id: string; name: string; addr: string; lat: number; lng: number };
export type QuoteOption = { car: { id: string }; fare: number; drivers_nearby: number; eta_s: number | null; nearest_at?: { lat: number; lng: number } | null };
export type MeStats = { trips_total: number; since: number; rating: number | null };
export type Scheduled = { id: number; status: 'PENDING' | 'RELEASED' | 'CANCELLED' | 'FAILED'; at: number; car: string; from: Point; to: Point | null; promo_code: string; estimate_fare: number | null; booking_id: number | null };
export type PromoCheck = { code: string; title: string; discount: number; pct: number; amount_off: number; cap: number; min_fare: number };
export type InboxRow = { id: number; kind: string; title: string; body: string; booking_id: number | null; created_at: number; read_at: number | null };
export type ServerHall = { id: number; name: string; district: string; address: string; capacity: number; price: number; hours: string; phone: string; about: string; top: boolean; tint: string; lat: number | null; lng: number | null; busy: string[]; region?: string; landmark?: string; phone2?: string; services?: string[]; photos?: string[] };
export type ServerHallBooking = { id: number; number: string; hall_id: number; hall: string; section?: 'hall' | 'studio'; item?: string; price: number; from: string; to: string; guests: number; note: string; status: 'pending' | 'confirmed' | 'rejected' | 'cancelled' | 'expired' };
/** A studio (photo and video, wedding services): a hall's card with what it does and its price list. */
export type ServerStudio = ServerHall & { category: 'photo' | 'wedding'; subcat: string; subcats?: string[]; price_list: { name: string; price: number }[] };
/** chat_id: the Support chat it opened (the passenger, the operators and the driver's answer meet there). */
export type LostItem = { id: number; booking_id: number; number: string; text: string; status: 'open' | 'found' | 'closed'; reply: string; created_at: number; chat_id?: number };

export const taxi = {
  tgStart: (role: 'passenger' | 'driver' | 'owner', register = false) => call<{ token: string; url: string; expires_in: number }>('POST', '/v1/auth/tg/start', { role, register }),
  tgStatus: (token: string) => call<{ status: 'waiting' | 'done'; token?: string; is_new?: boolean; user?: { id: number; phone: string; name: string; lang: string } }>('GET', `/v1/auth/tg/${token}`),
  otpStart: (phone: string) => call<{ ok: boolean; dev_code?: string }>('POST', '/v1/auth/otp/start', { phone }),
  otpVerify: (phone: string, code: string) =>
    call<{ token: string; is_new: boolean; user: { id: number; phone: string; name: string; lang: string } }>('POST', '/v1/auth/otp/verify', { phone, code, role: 'passenger' }),
  config: () => call<{ car_models: CarModel[]; cancel_reasons: { passenger: { id: number; uz: string; ru: string; qq: string }[] }; suggestions?: Suggestion[]; order_options?: import('@/lib/classinfo').OrderOption[]; cancel_fee?: number; cancel_free_s?: number; laym?: { pct: number; max_pct: number } }>('GET', '/v1/config'),
  updateMe: (b: { name?: string; lang?: string }) => call<{ user: { name: string; lang: string }; stats: MeStats }>('PATCH', '/v1/me', b),
  pushToken: (token: string, app: 'taxi' | 'driver' | 'biznes') => call<{ ok: boolean }>('POST', '/v1/push/token', { token, app }),
  pushTokenDrop: (token: string) => call<{ ok: boolean }>('POST', '/v1/push/token/delete', { token }),
  pin: (lat: number, lng: number) => call<{ ok: boolean; surge: number }>('POST', '/v1/pin', { lat, lng }),
  me: () => call<{ user: { id: number; phone: string; name: string; lang: string }; stats: MeStats }>('GET', '/v1/me'),
  /** A finished trip by card is paid on Click's page; `payment` says whether Click has it. */
  payTrip: (id: number) => call<{ id: number; amount: number; url: string }>('POST', `/v1/bookings/${id}/pay`, {}),
  pass: () => call<{ active: boolean; until: number; price: number; days: number; laym_pct: number; laym_max_pct?: number; wait_min?: number; wait_now_min?: number; free_wait_min?: number; plans?: { id: 'month' | 'year'; price: number; days: number }[] }>('GET', '/v1/pass'),
  passBuy: (plan: 'month' | 'year' = 'month') => call<{ id: number; amount: number; url: string }>('POST', '/v1/pass/buy', { plan }),
  payment: (id: number) => call<{ id: number; amount: number; status: 'new' | 'prepared' | 'paid' | 'cancelled' }>('GET', `/v1/payments/${id}`),
  quote: (from: Point, to: Point, via?: Point | null, o?: { route?: TripRoute; scheduled?: boolean }) =>
    call<{ distance_m: number; duration_s: number; route?: string; options: QuoteOption[] }>('POST', '/v1/quote', { from, to, via: via ?? undefined, route: o?.route, scheduled: o?.scheduled || undefined }),
  book: (b: { from: Point; to: Point | null; via?: Point | null; car_model_id: string; client_key: string; route?: TripRoute; promo_code?: string; use_laym?: boolean; payment_method?: 'CASH' | 'WALLET'; options?: string[]; comment?: string; for_other?: { name: string; phone: string }; parcel?: { recipient_name: string; recipient_phone: string; size: string; note: string } }) => call<{ booking: ServerBooking }>('POST', '/v1/bookings', b),
  active: () => call<{ booking: ServerBooking | null; to_rate: ServerBooking | null }>('GET', '/v1/bookings/active'),
  messages: (id: number, after = 0) => call<{ messages: ServerMsg[] }>('GET', `/v1/bookings/${id}/messages?after=${after}`),
  sendMessage: (id: number, text: string) => call<{ message: ServerMsg }>('POST', `/v1/bookings/${id}/messages`, { text }),
  /** The online drivers near a point: where they are and which way they face, nothing of who they are (the map's moving cars). */
  nearby: (lat: number, lng: number) => call<{ cars: { id: string; lat: number; lng: number; heading: number | null; car?: string | null }[] }>('GET', `/v1/nearby?lat=${lat}&lng=${lng}`),
  geocode: (q: string, near?: { lat: number; lng: number }) =>
    call<{ places: GeoPlace[] }>('GET', '/v1/geocode?q=' + encodeURIComponent(q) + (near ? `&lat=${near.lat}&lng=${near.lng}` : '') + '&lang=' + appLang()),
  reverse: (lat: number, lng: number) => call<{ place: GeoPlace }>('GET', `/v1/reverse?lat=${lat}&lng=${lng}&lang=${appLang()}`),
  /** Emergency during a trip: every trusted contact gets an SMS with the live link (once in two minutes). */
  sos: (id: number) => call<{ sent: number; contacts: number; recent: boolean }>('POST', `/v1/bookings/${id}/sos`, {}),
  /** RideCheck's answer: 'ok', or 'help' (the SOS: the trusted contacts get the live link). */
  rideCheck: (id: number, answer: 'ok' | 'help') =>
    call<{ ok: boolean; sos?: { sent: number; contacts: number; recent: boolean } | null }>('POST', `/v1/bookings/${id}/ridecheck`, { answer }),
  share: (id: number) => call<{ url: string; token: string }>('POST', `/v1/bookings/${id}/share`, {}),
  /** Share my trip: the chosen trusted contacts get the live link by SMS (the server texts only numbers of the passenger's own list). */
  shareSms: (id: number, phones: string[]) => call<{ sent: number; contacts: number; recent: boolean }>('POST', `/v1/bookings/${id}/share-sms`, { phones }),
  report: (b: { text: string; booking_id?: number }) => call<{ ok: boolean }>('POST', '/v1/reports', b),
  history: () => call<{ bookings: ServerBooking[] }>('GET', '/v1/bookings'),
  get: (id: number) => call<{ booking: ServerBooking }>('GET', '/v1/bookings/' + id),
  /** The booking's driver's top compliments (the tags his passengers chose with 4-5 stars). */
  compliments: (id: number) => call<{ compliments: { tag: string; count: number }[] }>('GET', '/v1/bookings/' + id + '/compliments'),
  cancel: (id: number, reasonId?: number) => call<{ booking: ServerBooking }>('POST', `/v1/bookings/${id}/cancel`, { reason_id: reasonId }),
  rate: (id: number, stars: number, extra?: { tags?: string[]; tip?: number; comment?: string }) => call<{ booking: ServerBooking }>('POST', `/v1/bookings/${id}/rate`, { stars, ...extra }),
  checkPromo: (code: string, fare: number) => call<PromoCheck>('POST', '/v1/promo/check', { code, fare }),
  reserve: (b: { from: Point; to: Point; car_model_id: string; scheduled_at: number; promo_code?: string; route?: TripRoute }) => call<{ scheduled: Scheduled }>('POST', '/v1/bookings', b),
  scheduled: () => call<{ scheduled: Scheduled[] }>('GET', '/v1/scheduled'),
  scheduledCancel: (id: number) => call<{ ok: boolean }>('POST', `/v1/scheduled/${id}/cancel`, {}),
  laym: () => call<{ balance: number; pct: number; max_pct: number; entries: { id: number; amount: number; kind: string; booking_id: number | null; note: string; created_at: number }[] }>('GET', '/v1/laym'),
  wallet: () => call<{ balance: number; laym?: number; unpaid?: { id: number; due: number } | null; pass_until?: number; entries: { id: number; amount: number; kind: string; booking_id: number | null; note: string; created_at: number }[] }>('GET', '/v1/wallet'),
  halls: () => call<{ halls: ServerHall[] }>('GET', '/v1/halls'),
  studios: () => call<{ studios: ServerStudio[] }>('GET', '/v1/studios'),
  hallBook: (b: { hall_id: number; from: string; to: string; guests: number; note: string; item?: string }) => call<{ booking: ServerHallBooking }>('POST', '/v1/hall-bookings', b),
  hallBookings: () => call<{ bookings: ServerHallBooking[] }>('GET', '/v1/hall-bookings'),
  hallCancel: (id: number) => call<{ ok: boolean }>('POST', `/v1/hall-bookings/${id}/cancel`, {}),
  inbox: () => call<{ items: InboxRow[]; unread: number }>('GET', '/v1/inbox'),
  inboxRead: (ids?: number[]) => call<{ ok: boolean }>('POST', '/v1/inbox/read', { ids }),
  lostCreate: (booking_id: number, text: string) => call<{ item: LostItem }>('POST', '/v1/lost-items', { booking_id, text }),
  lostList: () => call<{ items: LostItem[] }>('GET', '/v1/lost-items'),
  dataGet: () => call<{ data: Record<string, { value: any; updated_at: number }> }>('GET', '/v1/me/data'),
  dataPut: (key: string, value: unknown) => call<{ ok: boolean }>('PUT', `/v1/me/data/${key}`, { value }),
};
