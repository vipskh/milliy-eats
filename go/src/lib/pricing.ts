import type { Promo } from '@/data/payments';
import type { Vehicle } from '@/data/vehicles';
import { config } from '@/services/config';
import { money } from './format';

export type Tariff = { start_fee: number; per_km: number; per_min_wait: number; min_fare: number };

/** The taxi server's tariffs by car model (so'm); these are its seed values until GET /v1/config answers. */
export const TARIFF: Record<string, Tariff> = {
  go: { start_fee: 4000, per_km: 1500, per_min_wait: 300, min_fare: 12500 },
  comfort_plus: { start_fee: 5000, per_km: 1900, per_min_wait: 380, min_fare: 14500 },
  premier: { start_fee: 8000, per_km: 3200, per_min_wait: 600, min_fare: 23500 },
  saver: { start_fee: 3500, per_km: 1300, per_min_wait: 250, min_fare: 7000 },
  green: { start_fee: 5000, per_km: 1800, per_min_wait: 350, min_fare: 15500 },
  comfort: { start_fee: 4500, per_km: 1700, per_min_wait: 350, min_fare: 13500 },
  xl: { start_fee: 6000, per_km: 2300, per_min_wait: 450, min_fare: 12000 },
  black: { start_fee: 5500, per_km: 2000, per_min_wait: 400, min_fare: 15500 },
  blacksuv: { start_fee: 10000, per_km: 4000, per_min_wait: 750, min_fare: 22000 },
  exotic: { start_fee: 25000, per_km: 9000, per_min_wait: 1500, min_fare: 60000 },
  moto: { start_fee: 2500, per_km: 900, per_min_wait: 200, min_fare: 5000 },
  bike: { start_fee: 2000, per_km: 700, per_min_wait: 150, min_fare: 4000 },
  courier_moto: { start_fee: 3000, per_km: 1000, per_min_wait: 200, min_fare: 6000 },
  courier_car: { start_fee: 5000, per_km: 1700, per_min_wait: 300, min_fare: 10000 },
  cargo_labo: { start_fee: 20000, per_km: 3500, per_min_wait: 500, min_fare: 35000 },
  cargo_gazel: { start_fee: 40000, per_km: 5000, per_min_wait: 800, min_fare: 60000 },
  cargo_truck: { start_fee: 80000, per_km: 8000, per_min_wait: 1000, min_fare: 120000 },
};

/** The trip the quote in view is for, since when the passenger has been looking at it, and where its km came from ('yandex' or 'line'). */
export const QUOTE_META = { key: '', since: 0, route: '', distance_m: 0, duration_s: 0, busy: false };

/** When the driver comes: Yandex's road from his car to the pickup (seconds with traffic, when the map asked for it) and when it was asked. */
export const YANDEX_ETA = { s: 0, at: 0, bookingId: 0 };

/** The minutes of the trip in view: the server's (Yandex's road with traffic), else the prototype's guess from the km. */
export const tripMinutesOf = (km: number) => (config.taxiUrl && QUOTE_META.duration_s > 0 ? Math.max(1, Math.round(QUOTE_META.duration_s / 60)) : Math.round(6 + km * 1.6));

/** What the taxi server quoted for the trip in view, by car model: the price, the seconds to the nearest driver and how many are near. */
export const SERVER_QUOTE: Record<string, { fare: number; eta_s: number | null; nearby: number }> = {};

/**
 * Ride fare before promotions. With the taxi server the price is only ever the server's (its quote: km, minutes with traffic, demand),
 * never worked out here, so the passenger never sees two prices; until it comes the fare is NaN and money() shows "…".
 */
export const baseFare = (v: Pick<Vehicle, 'm' | 'id'>, km: number) => {
  if (config.taxiUrl) return SERVER_QUOTE[v.id]?.fare ?? NaN;
  return Math.max(7, (5.3 + km * 1.85) * v.m);
};

/** No destination (the taximeter ride): with the taxi server its price is known only at the end. */
export const isMetered = (dest: { lat?: number | null } | null | undefined) => !!config.taxiUrl && !!dest && dest.lat == null;

/** The demand coefficient where the passenger is (the server's answer to his pin): a trip without a destination shows its minimum with it. */
export const SURGE_NOW = { k: 1 };

/** The price as shown: with no destination the class's minimum from the server's tariffs times the demand now, labelled ("Minimal 4 600 so‘m"). */
export function fareText(total: number, vid: string, metered: boolean) {
  const min = TARIFF[vid]?.min_fare;
  if (metered && min != null) return 'Minimal ' + money(Math.round((min * SURGE_NOW.k) / 100) * 100);
  return money(total);
}

/** Promo discount for a fare. */
export const discountOf = (fare: number, promo?: Promo | null) =>
  promo ? (promo.pct ? Math.min(promo.cap ?? 99, fare * promo.pct) : Math.min(fare, promo.off ?? 0)) : 0;

/** Trip duration in minutes for a distance. */
export const tripMinutes = (km: number) => Math.round(6 + km * 1.6);

export const BOOKING_FEE = config.taxiUrl ? 0 : 2.1;
export const CANCEL_FEE = config.taxiUrl ? 0 : 5;

/** Eats checkout breakdown. */
export function eatsTotals(opts: {
  subtotal: number;
  restaurantFee: number;
  pickup: boolean;
  priority: boolean;
  tip: number;
  milliyCash: number;
}) {
  const { subtotal, restaurantFee, pickup, priority } = opts;
  const fee = pickup ? 0 : restaurantFee + (priority ? 2.49 : 0);
  const service = Math.round(subtotal * 10) / 100;
  const tip = pickup ? 0 : opts.tip;
  const total = subtotal + fee + service + tip;
  const cash = Math.min(opts.milliyCash, total);
  return { subtotal, fee, service, tip, total, cash, due: Math.max(0, total - cash) };
}
