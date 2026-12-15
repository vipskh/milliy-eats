import type { Promo } from '@/data/payments';
import type { Vehicle } from '@/data/vehicles';
import { config } from '@/services/config';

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
};

/** Ride fare before promotions. Mirrors the server's pricing module (the taxi server's: start fee + per km, rounded to 500). */
export const baseFare = (v: Pick<Vehicle, 'm' | 'id'>, km: number) => {
  const t = config.taxiUrl ? TARIFF[v.id] : undefined;
  if (t) return Math.max(t.min_fare, Math.round((t.start_fee + t.per_km * km) / 500) * 500);
  return Math.max(7, (5.3 + km * 1.85) * v.m);
};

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
