// Promo codes. The discount is the platform's: the taximeter fare stays the fare (the driver's commission is counted on it), the
// passenger pays fare - discount, and the discount is made up to the driver by the platform (see `discount` in the booking views).
import { fail, now } from './lib.js';

export const normCode = (c) => String(c ?? '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 30);

/** The discount of a promo on a fare, in so'm (never more than the fare). */
export function promoDiscount(p, fare) {
  if (!p || !(fare > 0)) return 0;
  let d = p.pct ? Math.round((fare * p.pct) / 100) : p.amount_off;
  if (p.pct && p.cap > 0) d = Math.min(d, p.cap);
  return Math.max(0, Math.min(fare, d));
}

export const getPromo = (db, code) => db.prepare('SELECT * FROM promos WHERE code = ?').bind(normCode(code)).first();

/** Checks a code for this passenger and fare: returns {code, title, discount} or fails with the reason. */
export async function checkPromo(env, user, code, fare) {
  const db = env.DB;
  const c = normCode(code);
  if (!c) fail(400, 'bad_promo', 'Promo kodni kiriting');
  const p = await getPromo(db, c);
  const t = now();
  if (!p || !p.enabled) fail(400, 'bad_promo', 'Bunday promo kod yo‘q');
  if (p.starts_at && t < p.starts_at) fail(400, 'bad_promo', 'Promo kod hali boshlanmagan');
  if (p.ends_at && t > p.ends_at) fail(400, 'bad_promo', 'Promo kod muddati tugagan');
  if (p.min_fare && fare < p.min_fare) fail(400, 'bad_promo', `Bu promo kod ${p.min_fare} so‘mdan kam safarga yaramaydi`);
  if (p.max_uses) {
    const n = await db.prepare('SELECT COUNT(*) AS n FROM promo_uses WHERE code = ?').bind(p.code).first();
    if (n.n >= p.max_uses) fail(400, 'bad_promo', 'Promo kod tugagan');
  }
  if (p.per_user) {
    // used before, or already on a trip that is not over
    const u = await db.prepare('SELECT COUNT(*) AS n FROM promo_uses WHERE code = ? AND user_id = ?').bind(p.code, user.id).first();
    const open = await db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE passenger_id = ? AND promo_code = ? AND status IN ('SEARCHING','ACCEPTED','ARRIVED','IN_PROGRESS')").bind(user.id, p.code).first();
    if (u.n + open.n >= p.per_user) fail(400, 'bad_promo', 'Siz bu promo koddan foydalangansiz');
  }
  return { code: p.code, title: p.title, discount: promoDiscount(p, fare), pct: p.pct, amount_off: p.amount_off, cap: p.cap, min_fare: p.min_fare };
}

/** A finished trip: the discount is counted on the final fare and the use is written down. Returns the discount. */
export async function applyPromo(db, b, fare) {
  if (!b.promo_code) return 0;
  const p = await getPromo(db, b.promo_code);
  const d = promoDiscount(p, fare);
  if (d > 0) await db.prepare('INSERT INTO promo_uses (code, user_id, booking_id, discount, created_at) VALUES (?, ?, ?, ?, ?)').bind(b.promo_code, b.passenger_id, b.id, d, now()).run();
  return d;
}

/** What the booking views show: the code and the discount (final when the trip is over, else counted on the estimate). */
export async function promoView(db, b) {
  if (!b.promo_code) return { code: '', discount: 0 };
  if (b.final_fare != null) return { code: b.promo_code, discount: b.discount };
  const p = await getPromo(db, b.promo_code);
  return { code: b.promo_code, discount: promoDiscount(p, b.est_fare ?? 0) };
}
