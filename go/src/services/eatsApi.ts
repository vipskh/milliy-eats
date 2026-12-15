import { taxiCall, taxiOn } from './taxi';

/**
 * Eats on the taxi server (taxi-server/src/eats.js): restaurants, menus, quotes, orders. Active when the taxi server is (EXPO_PUBLIC_TAXI_URL
 * set); without it the app keeps the offline demo of data/eats.ts. Amounts are whole so'm and are worked out by the server.
 */
export const eatsOn = taxiOn;

export type SrvCuisine = { id: number; code: string; name_uz: string; name_ru: string; icon?: string };
export type SrvOffer = { id: number; title: string; kind: 'percent' | 'amount' | 'free_delivery'; value: number; min_order: number };
export type SrvRestaurant = {
  id: number;
  name: string;
  image: string;
  logo: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  cuisines: SrvCuisine[];
  rating: number | null;
  review_count: number;
  time_min: number;
  time_max: number;
  price_level: number;
  min_order: number;
  open: boolean;
  hours: string;
  distance_m: number | null;
  delivery_fee: number | null;
  free_delivery: boolean;
  free_over: number | null;
  promo: string;
  offers: SrvOffer[];
  /** Vegetarian, Vegan, Gluten-free, Halal: from the dishes' marks and the restaurant's halal switch (older servers leave it out). */
  diet?: string[];
  favourite?: boolean;
  /** What `open` is made of (newer servers): the switches, and the hours in minutes after midnight, Tashkent. */
  accepting?: boolean;
  opens_min?: number;
  closes_min?: number;
  /** Working days: a bit a day, Monday 1 ... Sunday 64 (127 every day; an older server: missing). */
  work_days?: number;
  /** The customer may come for the food himself (Pickup). */
  pickup?: boolean;
};
export type SrvOption = { id: number; kind: 'size' | 'extra'; title: string; price_delta: number; is_default: boolean };
export type SrvItem = { id: number; section_id: number | null; name: string; description: string; price: number; image: string; tag: string; is_available: boolean; options: SrvOption[]; kcal?: number; flags?: string; sort?: number };
export type SrvReview = { rating: number; text: string; at: number; name: string };
export type SrvMenu = { restaurant: SrvRestaurant; sections: { id: number; title: string }[]; items: SrvItem[]; reviews: SrvReview[] };

export type SrvAddress = { id: number; label: string; address: string; details: string; lat: number; lng: number; selected: boolean };

export type SrvQuote = {
  restaurant_id: number;
  open: boolean;
  distance_m: number;
  subtotal: number;
  delivery_fee: number;
  service_fee: number;
  tip: number;
  discount: number;
  total: number;
  offer: { id: number; title: string; code: string | null } | null;
};

export type SrvOrderStatus = 'PLACED' | 'ACCEPTED' | 'READY' | 'ASSIGNED' | 'PICKED' | 'DELIVERED' | 'CANCELLED';
export type SrvOrder = {
  id: number;
  number: string;
  status: SrvOrderStatus;
  restaurant: { id: number; name: string; image: string; phone: string; address: string; lat: number; lng: number };
  subtotal: number;
  delivery_fee: number;
  service_fee: number;
  tip: number;
  discount: number;
  total: number;
  address: string;
  lat: number;
  lng: number;
  note: string;
  created_at: number;
  booking_id: number | null;
  cancel_reason?: string;
  /** pickup: the customer comes himself (no courier); READY means: come and take it. */
  mode?: 'delivery' | 'pickup';
  summary?: string;
  /** size / extras: told apart by the server (an older server: only options) */
  items?: { item_id: number | null; name: string; options: string; unit_price: number; qty: number; note?: string; size?: string | null; extras?: string[] }[];
  events?: { status: SrvOrderStatus; at: number }[];
  review?: { rating: number; text: string } | null;
  courier?: { name: string; phone: string; plate: string; color: string; car: string | null; lat: number | null; lng: number | null; heading: number | null } | null;
};

/** `note`: the customer's words for this dish (the item sheet's "Special instructions"), up to 120 characters. */
export type CartLineIn = { item_id: number; qty: number; options: number[]; note?: string };
export type PlaceIn = { /** the total the checkout showed: the server refuses another (price_changed) */ expect_total?: number; restaurant_id: number; items: CartLineIn[]; lat: number; lng: number; address?: string; tip?: number; code?: string; note?: string; utensils?: number; client_key?: string; mode?: 'delivery' | 'pickup' };

const q = (o: Record<string, string | number | undefined | null>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => k + '=' + encodeURIComponent(String(v)))
    .join('&');

export const eatsApi = {
  cuisines: () => taxiCall<{ cuisines: SrvCuisine[] }>('GET', '/v1/eats/cuisines').then((r) => r.cuisines),
  restaurants: (p: { lat: number; lng: number }) =>
    taxiCall<{ restaurants: SrvRestaurant[]; favourites: number[] }>('GET', '/v1/eats/restaurants?' + q({ lat: p.lat, lng: p.lng })),
  menu: (id: number, p: { lat: number; lng: number }) => taxiCall<SrvMenu>('GET', `/v1/eats/restaurants/${id}?` + q({ lat: p.lat, lng: p.lng })),
  favourite: (id: number, on: boolean) => taxiCall<{ ok: true }>(on ? 'PUT' : 'DELETE', `/v1/eats/restaurants/${id}/favourite`, on ? {} : undefined),
  addresses: () => taxiCall<{ addresses: SrvAddress[] }>('GET', '/v1/eats/addresses').then((r) => r.addresses),
  addAddress: (a: { label?: string; address: string; lat: number; lng: number; selected?: boolean }) =>
    taxiCall<{ addresses: SrvAddress[] }>('POST', '/v1/eats/addresses', a).then((r) => r.addresses),
  selectAddress: (id: number) => taxiCall<{ addresses: SrvAddress[] }>('PATCH', `/v1/eats/addresses/${id}`, { selected: true }).then((r) => r.addresses),
  quote: (b: Omit<PlaceIn, 'client_key'>) => taxiCall<SrvQuote>('POST', '/v1/eats/quote', b),
  place: (b: PlaceIn) => taxiCall<{ order: SrvOrder }>('POST', '/v1/eats/orders', b).then((r) => r.order),
  orders: () => taxiCall<{ orders: SrvOrder[] }>('GET', '/v1/eats/orders').then((r) => r.orders),
  order: (id: number) => taxiCall<{ order: SrvOrder }>('GET', `/v1/eats/orders/${id}`).then((r) => r.order),
  cancel: (id: number, reason?: string) => taxiCall<{ order: SrvOrder }>('POST', `/v1/eats/orders/${id}/cancel`, { reason }).then((r) => r.order),
  review: (id: number, rating: number, text?: string) => taxiCall<{ order: SrvOrder }>('POST', `/v1/eats/orders/${id}/review`, { rating, text }).then((r) => r.order),
};
