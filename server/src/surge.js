// Prices that follow demand, built as Yandex Go builds its "surge" (Yandex's article on Habr, 2018): the demand is counted in pins, not
// in orders; the supply is the drivers near; the coefficient must not jump (two close points get nearly the same, and the price a person
// was shown stays for him). Yandex does not publish the formula from the ratio to the coefficient; ours is linear.
//   demand: pins (a passenger who opened the app and set his pickup, or asked for prices, in the last pin_ttl_s and has not ordered;
//           one per person; drivers' own accounts and the asking person himself are not counted) and orders still looking for a driver,
//           each counted less the farther it is from the point (0 at surge_radius_km) and the older the pin is (0 at pin_ttl_s);
//   supply: free drivers (online, not on a trip, position fresh, subscription running), counted less the farther they are;
//   ratio = demand / (supply + surge_prior): a few phantom drivers, so one pin or one driver cannot move the price in a small town;
//   coefficient = 1 + surge_k x (ratio - 1), only as much of it as there is demand against surge_min_demand (a ramp, not a switch);
//   below 1 when free drivers outnumber the people (surge_k_down, ramped by surge_min_supply), from surge_min to surge_max, in steps
//   of surge_step (0.05: 0.95, 0.90 ... 1.05, 1.10).
// A passenger keeps the coefficient he was shown for surge_lock_s near the same place, so the price he saw is the price he orders at.
import { fail, haversine, now, validPoint } from './lib.js';
import { freeNear, nearFilter } from './live.js';

function box(lat, lng, km) {
  const dLat = km / 111.32;
  const dLng = km / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return [lat - dLat, lat + dLat, lng - dLng, lng + dLng];
}

/** The passenger's app opened, or the pickup moved: his pin is here now (one per person). */
export async function savePin(db, userId, p) {
  if (!validPoint(p)) fail(400, 'bad_point', 'Joylashuv noto‘g‘ri');
  await db.prepare('INSERT INTO pins (user_id, lat, lng, at, booked) VALUES (?, ?, ?, ?, 0) ON CONFLICT(user_id) DO UPDATE SET lat = excluded.lat, lng = excluded.lng, at = excluded.at, booked = 0')
    .bind(userId, p.lat, p.lng, now()).run();
}

/** The passenger ordered: his pin is no longer waiting demand (the order counts while it looks for a driver). */
export const pinBooked = (db, userId) => db.prepare('UPDATE pins SET booked = 1 WHERE user_id = ?').bind(userId).run();

/** Demand, supply and the coefficient right now around a point, not counting `userId` (the person asking). */
export async function measure(db, s, lat, lng, userId = null) {
  const t = now();
  const me = userId ?? 0;
  const b = box(lat, lng, s.surge_radius_km);
  // the free drivers from the city cell (src/live.js), their rows only for who they are
  const nf = nearFilter(await freeNear(lat, lng, s.surge_radius_km, s), '', t - s.driver_fresh_s, { minLat: b[0], maxLat: b[1], minLng: b[2], maxLng: b[3] });
  const [pins, searching, drivers] = await Promise.all([
    db.prepare('SELECT p.lat, p.lng, p.at FROM pins p WHERE p.at >= ? AND p.booked = 0 AND p.user_id != ? AND p.lat BETWEEN ? AND ? AND p.lng BETWEEN ? AND ? AND NOT EXISTS (SELECT 1 FROM drivers d WHERE d.user_id = p.user_id)')
      .bind(t - s.pin_ttl_s, me, ...b).all(),
    db.prepare("SELECT from_lat AS lat, from_lng AS lng FROM bookings WHERE status = 'SEARCHING' AND passenger_id != ? AND from_lat BETWEEN ? AND ? AND from_lng BETWEEN ? AND ?").bind(me, ...b).all(),
    db.prepare(`SELECT user_id, lat, lng FROM drivers WHERE status = 'online' AND verified = 1 AND blocked = 0 AND ${nf.sql}
       AND (${s.driver_subs ? 1 : 0} = 0 OR sub_until > ${t | 0})`).bind(...nf.binds).all(),
  ]);
  const reach = s.surge_radius_km * 1000;
  const near = (la, ln) => Math.max(0, 1 - haversine(lat, lng, la, ln) / reach);
  let demand = 0;
  for (const p of pins.results) demand += near(p.lat, p.lng) * Math.max(0, 1 - (t - p.at) / s.pin_ttl_s);
  for (const o of searching.results) demand += near(o.lat, o.lng);
  let supply = 0;
  for (const d of drivers.results) {
    const at = nf.at(d);
    supply += near(at.lat, at.lng);
  }
  const ratio = demand / (supply + s.surge_prior);
  // more people than drivers: up, as much of it as there is demand against surge_min_demand; more free drivers than people: down, as
  // much of it as there are drivers against surge_min_supply (no drivers and nobody waiting is 1, not a discount)
  const raw = ratio >= 1
    ? 1 + s.surge_k * (ratio - 1) * Math.min(1, demand / s.surge_min_demand)
    : 1 - s.surge_k_down * (1 - ratio) * Math.min(1, supply / s.surge_min_supply);
  const stepped = Math.round(Math.round(raw / s.surge_step) * s.surge_step * 100) / 100;
  const coef = Math.min(s.surge_max, Math.max(s.surge_min, stepped));
  return { demand, supply, ratio, coef };
}

/** The coefficient around a point (for `userId`, who is not counted against himself). */
export async function surgeAt(db, s, lat, lng, userId = null) {
  if (!s.surge_on) return 1;
  return (await measure(db, s, lat, lng, userId)).coef;
}

/** The coefficient for this passenger here: the one he was shown a moment ago near the same place, else the current one (and he is a pin). */
export async function surgeFor(db, s, userId, lat, lng) {
  if (!s.surge_on) return 1;
  if (userId) {
    const q = await db.prepare('SELECT quote_surge, quote_at, quote_lat, quote_lng FROM pins WHERE user_id = ?').bind(userId).first();
    if (q && q.quote_surge != null && q.quote_at >= now() - s.surge_lock_s && haversine(q.quote_lat, q.quote_lng, lat, lng) <= 500) return q.quote_surge;
  }
  const v = await surgeAt(db, s, lat, lng, userId);
  if (userId) {
    const t = now();
    await db.prepare(`INSERT INTO pins (user_id, lat, lng, at, booked, quote_surge, quote_at, quote_lat, quote_lng) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET lat = excluded.lat, lng = excluded.lng, at = excluded.at, booked = 0, quote_surge = excluded.quote_surge, quote_at = excluded.quote_at, quote_lat = excluded.quote_lat, quote_lng = excluded.quote_lng`)
      .bind(userId, lat, lng, t, v, t, lat, lng).run();
  }
  return v;
}

/** A markup in per cent and a coefficient as one markup in per cent (fareOf takes one). */
export const withSurge = (markupPct, surge) => ((1 + markupPct / 100) * surge - 1) * 100;
