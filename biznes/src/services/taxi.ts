import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import { config } from './config';

/** The taxi server (taxi-server/), hall owner side: sign-in by phone + SMS code, the owner's halls, their bookings, his wallet. */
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

const KEY = 'milliy.owner.token';
let token: string | null = null;
/** The token lives in the phone's keystore (SecureStore); builds before 2026-12-13 kept it in AsyncStorage: moved over once. */
const ready: Promise<void> = (async () => {
  try {
    token = await SecureStore.getItemAsync(KEY);
    if (!token) {
      const old = await AsyncStorage.getItem(KEY);
      if (old) {
        await SecureStore.setItemAsync(KEY, old);
        token = old;
      }
    }
    await AsyncStorage.removeItem(KEY);
  } catch {
    // no keystore (web): the old place
    token = token ?? (await AsyncStorage.getItem(KEY).catch(() => null));
  }
})();

/** Called when the server turns the token down (or there is none): the app goes back to sign-in. */
export const authLost: { fn: (() => void) | null } = { fn: null };
export const hasToken = async () => (await ready, !!token);
/** The sign-in header for calls made outside `call` (the support chat: services/support.ts, its photos). */
export const authHeaders = async (): Promise<Record<string, string>> => (await ready, token ? { Authorization: 'Bearer ' + token } : {});
/** The live-updates socket's address (services/live.ts), or null when signed out. */
export const liveUrl = async () => (
  await ready,
  token && taxiOn
    ? config.taxiUrl.replace(/^http/, 'ws') + '/v1/live?token=' + encodeURIComponent(token)
    : null
);

/** What else to forget on signing out (the stores' copies on the phone), registered by the stores. */
export const onSignOut = new Set<() => void>();

export async function setToken(t: string | null) {
  await ready;
  token = t;
  if (!t) for (const fn of onSignOut) fn();
  try {
    if (t) await SecureStore.setItemAsync(KEY, t);
    else await SecureStore.deleteItemAsync(KEY);
  } catch {
    // the session then lasts until the app is closed
  }
}

async function call<T>(
  method: string,
  path: string,
  body?: unknown,
  raw?: { type: string; data: Blob },
): Promise<T> {
  await ready;
  // a reading (GET) that did not get through (the phone's network dropped for a moment, or 12 s passed) is tried once more after
  // 1.5 s; a change (POST, PUT, DELETE) is not, so nothing is done twice
  let res: Response;
  for (let attempt = 0; ; attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), raw ? 60000 : 12000);
    try {
      res = await fetch(config.taxiUrl + path, {
        method,
        headers: {
          'Content-Type': raw ? raw.type : 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: raw ? raw.data : body === undefined ? undefined : JSON.stringify(body),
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

/** A picture's address on the server ("/vphoto/12" -> full URL). */
export const photoUrl = (path: string) => config.taxiUrl + path;

// ---- shapes the server answers with (see taxi-server/src/owner.js)
export type Photo = { id: number; url: string };
export type Service = { id: string; label: { en: string; uz: string; ru: string } };
export type Region = { name: string; center: [number, number]; places: string[] };
export type Hall = {
  id: number;
  name: string;
  region: string;
  district: string;
  address: string;
  landmark: string;
  lat: number | null;
  lng: number | null;
  phone: string;
  phone2: string;
  capacity: number;
  price: number;
  hours: string;
  about: string;
  /** Ids of the listed services, and the owner's own words. */
  services: string[];
  /** A hall, or a studio (photo and video, wedding services): a studio has its group, what it does and its price list. */
  section: 'hall' | 'studio';
  category: string;
  subcat: string;
  price_list: { name: string; price: number }[];
  photos: Photo[];
  enabled: boolean;
  sub_until: number;
  /** The subscription's time left, in server time (counted down on performance.now()). */
  sub_seconds_left?: number;
  /** A studio's kinds (one or more of its group). */
  subcats?: string[];
  /** active: listed; unpaid: the subscription ran out (top up the wallet); hidden: the owner hid it. */
  /** pending: the admin checks it first (customers do not see it); rejected: sent back, the reason in review_note. */
  status: 'active' | 'unpaid' | 'hidden' | 'pending' | 'rejected';
  review_note?: string;
  /** Bookings waiting for an answer. */
  pending: number;
};
export type HallInput = Partial<
  Omit<Hall, 'id' | 'photos' | 'sub_until' | 'status' | 'pending' | 'sub_seconds_left'>
>;
export type OwnerMe = {
  user: { id: number; phone: string; name: string; lang: 'uz' | 'ru' | 'en' };
  wallet: number;
  /** Milliy Biznes: one month for all his places (listed while it runs). */
  sub?: {
    active: boolean;
    until: number;
    seconds_left: number;
    price: number;
    days: number;
    trial_days: number;
  };
  sub_price: number;
  trial_days: number;
  studio_sub_price: number;
  studio_trial_days: number;
  studio_cats: {
    id: string;
    label: Record<'uz' | 'ru' | 'en', string>;
    subs: { id: string; label: Record<'uz' | 'ru' | 'en', string> }[];
  }[];
  regions: Region[];
  services: Service[];
  halls: Hall[];
};
export type Booking = {
  id: number;
  number: string;
  hall_id: number;
  hall: string;
  from: string;
  to: string;
  guests: number;
  /** A studio's booking: the service asked for (a hall's has guests). */
  section?: 'hall' | 'studio';
  item?: string;
  note: string;
  status: 'pending' | 'confirmed' | 'rejected' | 'cancelled' | 'expired';
  price: number;
  created_at: number;
  client_phone: string;
  client_name: string;
};
export type Days = {
  own: string[];
  booked: { id: number; from: string; to: string; status: 'pending' | 'confirmed' }[];
};
export type Wallet = {
  balance: number;
  entries: {
    id: number;
    amount: number;
    kind: string;
    booking_id: number | null;
    note: string;
    created_at: number;
  }[];
};

// ---- Eats: the restaurant owner's side (taxi-server/src/eats-admin.js eatsOwnerRoute)
export type EatsRest = {
  id: number;
  name: string;
  image: string;
  logo: string;
  phone: string;
  address: string;
  lat: number;
  lng: number;
  time_min: number;
  time_max: number;
  min_order: number;
  price_level: number;
  opens_min: number;
  closes_min: number;
  /** The working days: a bit a day, Monday 1 ... Sunday 64 (127 every day; an older server: missing). */
  work_days?: number;
  is_open: number;
  is_active: number;
  /** The application: the admin approves it before customers see the restaurant. */
  review: 'pending' | 'approved' | 'rejected';
  review_note: string;
  wallet_balance: number;
  commission_pct: number;
  cuisines: string[];
  halal: number;
  /** The customer may come for the food himself (Pickup). */
  pickup: number;
};
export type EatsCuisine = { code: string; name_uz: string; name_ru: string; icon: string };
export type EatsRestInput = Partial<
  Pick<
    EatsRest,
    | 'name'
    | 'phone'
    | 'address'
    | 'lat'
    | 'lng'
    | 'time_min'
    | 'time_max'
    | 'min_order'
    | 'price_level'
    | 'opens_min'
    | 'closes_min'
    | 'work_days'
    | 'cuisines'
  >
> & { halal?: boolean; pickup?: boolean };
export type EatsOption = {
  id?: number;
  kind: 'size' | 'extra';
  title: string;
  price_delta: number;
  is_default: number;
};
export type EatsItem = {
  id: number;
  section_id: number | null;
  name: string;
  description: string;
  price: number;
  image: string;
  tag: string;
  is_available: number;
  sort: number;
  /** Calories (0 = not given) and the diet marks: v vegetarian, vg vegan, gf gluten-free, sp spicy. */
  kcal: number;
  flags: string;
  options: EatsOption[];
};
/** A deal of the restaurant: a percent or a sum off, or free delivery; with a code the customer types it. */
export type EatsOffer = {
  id: number;
  code: string | null;
  title: string;
  kind: 'percent' | 'amount' | 'free_delivery';
  value: number;
  min_order: number;
  starts_at: number | null;
  ends_at: number | null;
  is_active: number;
  used: number;
};
export type EatsOfferInput = {
  kind: EatsOffer['kind'];
  value?: number;
  min_order?: number;
  code?: string;
  title?: string;
  ends_at?: number | null;
};
export type EatsItemInput = {
  section_id?: number | null;
  name?: string;
  description?: string;
  price?: number;
  tag?: string;
  is_available?: boolean;
  kcal?: number;
  flags?: string;
  options?: EatsOption[];
};
export type EatsOrderStatus =
  'PLACED' | 'ACCEPTED' | 'READY' | 'ASSIGNED' | 'PICKED' | 'DELIVERED' | 'CANCELLED';
export type EatsOrder = {
  id: number;
  number: string;
  status: EatsOrderStatus;
  subtotal: number;
  total: number;
  note: string;
  utensils: number;
  created_at: number;
  restaurant_id: number;
  booking_id: number | null;
  /** pickup: the customer comes himself (no courier); the owner closes it ("the customer took it"). */
  mode?: 'delivery' | 'pickup';
  /** `note`: the customer's words for that dish ("piyozsiz"). */
  /** size / extras: what was chosen, told apart by the server (an older server: only options) */
  items: { name: string; options: string; qty: number; note?: string; size?: string | null; extras?: string[] }[];
};
export type EatsMenu = { sections: { id: number; title: string; sort: number }[]; items: EatsItem[] };
/** A delivered or cancelled order in the history (the dishes as one line). */
export type EatsPastOrder = {
  id: number;
  number: string;
  status: EatsOrderStatus;
  subtotal: number;
  total: number;
  created_at: number;
  delivered_at: number | null;
  cancelled_at: number | null;
  restaurant_id: number;
  mode?: 'delivery' | 'pickup';
  items: string | null;
};
/** One order as the owner opens it; `phone` only while it is in progress. */
export type EatsOrderDetail = {
  order: {
    id: number;
    number: string;
    status: EatsOrderStatus;
    payment: 'CASH' | 'WALLET';
    subtotal: number;
    delivery_fee: number;
    service_fee: number;
    tip: number;
    discount: number;
    total: number;
    note: string;
    utensils: number;
    cancel_reason: string;
    created_at: number;
    restaurant_id: number;
    mode?: 'delivery' | 'pickup';
    restaurant: string;
    commission_pct: number;
    phone: string | null;
    customer: string;
  };
  /** size / extras: what was chosen, told apart by the server (an older server: only options, the titles in one line) */
  items: { name: string; options: string; unit_price: number; qty: number; note?: string; size?: string | null; extras?: string[] }[];
  events: { status: EatsOrderStatus; at: number }[];
  review: { rating: number; text: string; created_at: number } | null;
};
/** The restaurant's wallet: top-ups are positive, the commission of each delivered order negative. */
export type EatsSubPlan = { id: 'week' | 'month'; price: number; days: number };
/** GET /v1/owner/eats/sub (taxi-server src/eatssub.js eatsSubView): seconds_left is the server's, counted down on the phone. */
export type EatsSubView = {
  on: boolean;
  active: boolean;
  until: number;
  seconds_left: number;
  trial_days: number;
  plans: EatsSubPlan[];
};

export type EatsWallet = {
  balance: number;
  commission_pct: number;
  entries: {
    id: number;
    kind: 'topup' | 'commission' | 'commission_reversal' | 'adjustment';
    amount: number;
    note: string;
    created_at: number;
    number: string | null;
  }[];
};
export type EatsStats = {
  today: { orders: number; delivered: number | null; cancelled: number | null; revenue: number };
  /** Days with delivered orders, yyyy-mm-dd in Tashkent time, the last 14 days. */
  days: { day: string; orders: number; revenue: number; avg_order: number }[];
  rating: { review_count: number; rating_avg: number | null };
  reviews: { rating: number; text: string; created_at: number; number: string }[];
  /** Average minutes of the last 50 delivered orders. */
  stages: { wait: number | null; cooking: number | null; courier: number | null } | null;
};

export const taxi = {
  tgStart: (role: 'passenger' | 'driver' | 'owner', register = false) =>
    call<{ token: string; url: string; expires_in: number }>('POST', '/v1/auth/tg/start', { role, register }),
  tgStatus: (token: string) =>
    call<{
      status: 'waiting' | 'done';
      token?: string;
      is_new?: boolean;
      user?: { id: number; phone: string; name: string; lang: string };
    }>('GET', `/v1/auth/tg/${token}`),
  otpStart: (phone: string) =>
    call<{ ok: boolean; dev_code?: string }>('POST', '/v1/auth/otp/start', { phone }),
  otpVerify: (phone: string, code: string) =>
    call<{ token: string; is_new: boolean; user: { id: number; phone: string; name: string; lang: string } }>(
      'POST',
      '/v1/auth/otp/verify',
      { phone, code, role: 'owner' },
    ),
  me: () => call<OwnerMe>('GET', '/v1/owner/me'),
  setMe: (b: { name?: string; lang?: string }) => call<OwnerMe>('PATCH', '/v1/owner/me', b),
  addHall: (b: HallInput) => call<{ hall: Hall }>('POST', '/v1/owner/halls', b),
  saveHall: (id: number, b: HallInput) => call<{ hall: Hall }>('PUT', `/v1/owner/halls/${id}`, b),
  deleteHall: (id: number) => call<{ ok: boolean; hidden?: boolean }>('DELETE', `/v1/owner/halls/${id}`),
  /** A picture of the hall, sent as it is (the server keeps up to 800 KB). */
  addPhoto: async (id: number, uri: string) => {
    const blob = await (await fetch(uri)).blob();
    return call<{ photos: Photo[] }>('POST', `/v1/owner/halls/${id}/photos`, undefined, {
      type: blob.type || 'image/jpeg',
      data: blob,
    });
  },
  deletePhoto: (id: number, photoId: number) =>
    call<{ photos: Photo[] }>('DELETE', `/v1/owner/halls/${id}/photos/${photoId}`),
  orderPhotos: (id: number, ids: number[]) =>
    call<{ photos: Photo[] }>('POST', `/v1/owner/halls/${id}/photos/order`, { ids }),
  days: (id: number) => call<Days>('GET', `/v1/owner/halls/${id}/days`),
  busy: (id: number, days: string[], on: boolean) =>
    call<Days>('POST', `/v1/owner/halls/${id}/busy`, { days, on }),
  bookings: () => call<{ bookings: Booking[] }>('GET', '/v1/owner/bookings'),
  /** This phone's FCM token for the owner app ("biznes"), and taking it back on signing out. */
  pushToken: (token: string, app: 'taxi' | 'driver' | 'biznes') =>
    call<{ ok: boolean }>('POST', '/v1/push/token', { token, app }),
  pushTokenDrop: (token: string) => call<{ ok: boolean }>('POST', '/v1/push/token/delete', { token }),
  answer: (id: number, status: 'confirmed' | 'rejected') =>
    call<{ ok: boolean }>('POST', `/v1/owner/bookings/${id}/answer`, { status }),
  wallet: () => call<Wallet>('GET', '/v1/owner/wallet'),
  topup: (amount: number) =>
    call<{ id: number; amount: number; url: string }>('POST', '/v1/owner/topup', { amount }),
  /** Milliy Biznes's month (all his places), paid on Click's page; asked after with topupStatus. */
  bizPay: () => call<{ id: number; amount: number; url: string }>('POST', '/v1/owner/sub/pay', {}),
  /** A hall's or a studio's month, paid on Click's page; asked after with topupStatus. */
  vendorPay: (id: number) =>
    call<{ id: number; amount: number; url: string }>('POST', `/v1/owner/halls/${id}/pay`, {}),
  eatsRests: () =>
    call<{ restaurants: EatsRest[]; cuisines: EatsCuisine[] }>('GET', '/v1/owner/eats/restaurants'),
  /** Applying to open a restaurant: the admin approves it (until then customers do not see it). */
  eatsApply: (b: EatsRestInput) => call<{ id: number }>('POST', '/v1/owner/eats/restaurants', b),
  eatsSaveRest: (id: number, b: EatsRestInput) =>
    call<{ ok: boolean }>('PUT', `/v1/owner/eats/restaurants/${id}`, b),
  eatsAddSection: (rid: number, title: string) =>
    call<{ id: number }>('POST', `/v1/owner/eats/restaurants/${rid}/sections`, { title }),
  eatsSaveSection: (id: number, title: string) =>
    call<{ ok: boolean }>('PUT', `/v1/owner/eats/sections/${id}`, { title }),
  /** The order of the menu: a section's or a dish's place (smaller comes first). */
  eatsSectionSort: (id: number, sort: number) =>
    call<{ ok: boolean }>('PUT', `/v1/owner/eats/sections/${id}`, { sort }),
  eatsItemSort: (id: number, sort: number) =>
    call<{ ok: boolean }>('PUT', `/v1/owner/eats/items/${id}`, { sort }),
  eatsDeleteSection: (id: number) => call<{ ok: boolean }>('DELETE', `/v1/owner/eats/sections/${id}`),
  eatsAddItem: (rid: number, b: EatsItemInput) =>
    call<{ id: number }>('POST', `/v1/owner/eats/restaurants/${rid}/items`, b),
  eatsSaveItem: (id: number, b: EatsItemInput) =>
    call<{ ok: boolean }>('PUT', `/v1/owner/eats/items/${id}`, b),
  eatsDeleteItem: (id: number) => call<{ ok: boolean }>('DELETE', `/v1/owner/eats/items/${id}`),
  eatsOffers: (rid: number) =>
    call<{ offers: EatsOffer[] }>('GET', `/v1/owner/eats/restaurants/${rid}/offers`),
  eatsAddOffer: (rid: number, b: EatsOfferInput) =>
    call<{ id: number }>('POST', `/v1/owner/eats/restaurants/${rid}/offers`, b),
  eatsOfferOn: (id: number, on: boolean) =>
    call<{ ok: boolean }>('PUT', `/v1/owner/eats/offers/${id}`, { is_active: on }),
  eatsDeleteOffer: (id: number) =>
    call<{ ok: boolean; hidden: boolean }>('DELETE', `/v1/owner/eats/offers/${id}`),
  /** A picture from the phone: the restaurant's cover or logo, or a dish's picture (the server keeps up to 800 KB). */
  eatsPhoto: async (to: { restaurant: number; for: 'cover' | 'logo' } | { item: number }, uri: string) => {
    const blob = await (await fetch(uri)).blob();
    const q = 'item' in to ? `item=${to.item}` : `restaurant=${to.restaurant}&for=${to.for}`;
    return call<{ url: string }>('POST', `/v1/owner/eats/photo?${q}`, undefined, {
      type: blob.type || 'image/jpeg',
      data: blob,
    });
  },
  eatsOrders: () => call<{ orders: EatsOrder[] }>('GET', '/v1/owner/eats/orders'),
  /** Delivered and cancelled orders, 30 at a time; `before` is the last id already shown. */
  eatsHistory: (before?: number) =>
    call<{ orders: EatsPastOrder[]; more: boolean }>(
      'GET',
      `/v1/owner/eats/orders?history=1${before ? `&before=${before}` : ''}`,
    ),
  eatsOrder: (id: number) => call<EatsOrderDetail>('GET', `/v1/owner/eats/orders/${id}`),
  /** The restaurant owner's subscription (instead of a commission): one for all his restaurants, a week or a month. */
  eatsSub: () => call<EatsSubView>('GET', '/v1/owner/eats/sub'),
  /** Paid on Click's page; asked after with topupStatus. */
  eatsSubPay: (plan: EatsSubPlan['id']) =>
    call<{ id: number; amount: number; url: string }>('POST', '/v1/owner/eats/sub/pay', { plan }),
  eatsWallet: (rid: number) => call<EatsWallet>('GET', `/v1/owner/eats/restaurants/${rid}/wallet`),
  eatsStats: (rid: number) => call<EatsStats>('GET', `/v1/owner/eats/restaurants/${rid}/stats`),
  /** He accepts, says it is ready (a courier is then looked for), or declines. */
  /** DELIVERED: a pickup order, the customer took it (the server refuses it for a delivery order). */
  eatsStatus: (id: number, status: 'ACCEPTED' | 'READY' | 'CANCELLED' | 'DELIVERED') =>
    call<{ order: { id: number; number: string; status: EatsOrderStatus } }>(
      'POST',
      `/v1/owner/eats/orders/${id}/status`,
      { status },
    ),
  eatsOpen: (id: number, isOpen: boolean) =>
    call<{ ok: boolean }>('POST', `/v1/owner/eats/restaurants/${id}/open`, { is_open: isOpen }),
  eatsMenu: (id: number) => call<EatsMenu>('GET', `/v1/owner/eats/restaurants/${id}/menu`),
  eatsItem: (id: number, available: boolean) =>
    call<{ ok: boolean }>('PUT', `/v1/owner/eats/items/${id}`, { is_available: available }),
  topupStatus: (id: number) =>
    call<{ id: number; amount: number; status: 'new' | 'prepared' | 'paid' | 'cancelled' }>(
      'GET',
      `/v1/owner/topup/${id}`,
    ),
};
