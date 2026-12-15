// Milliy Admin's cards: one driver (GET /admin/api/driver-card/<user id>) and one restaurant (GET /admin/api/restaurant-card/<id>) with
// everything the server knows of them: who they are, the car or the kitchen, the money, the numbers, the last trips or orders and the
// complaints. Read only; the changes stay where they were (PUT /admin/api/drivers/<id>, PUT /admin/api/eats/restaurants/<id>).
import { fail, loadSettings, now } from './lib.js';
import { numberOf } from './bookings.js';

const TZ = 5 * 3600;   // Tashkent
const dayStart = () => Math.floor((now() + TZ) / 86400) * 86400 - TZ;

/** A subscription's Click payments (purpose 'dsub_<plan>' for drivers, 'esub_<plan>' for restaurant owners), newest first. */
const subPayments = (db, uid, prefix) =>
  db.prepare(`SELECT id, amount, substr(purpose, 6) AS plan, status, created_at, updated_at FROM click_payments
    WHERE user_id = ? AND purpose LIKE ? AND status != 'new' ORDER BY id DESC LIMIT 30`).bind(uid, prefix + '%').all().then((r) => r.results);

export async function driverCard(db, uid) {
  const d = await db.prepare(
    `SELECT d.*, u.phone, u.name, u.created_at AS joined_at, u.blocked AS user_blocked, m.name AS car_name
     FROM drivers d JOIN users u ON u.id = d.user_id LEFT JOIN car_models m ON m.id = d.car_model_id WHERE d.user_id = ?`).bind(uid).first();
  if (!d) fail(404, 'not_found', 'Haydovchi topilmadi');
  const today = dayStart(), week = today - 6 * 86400, month = today - 29 * 86400;
  const [classes, stats, offers, rides, reports, payments, settings] = await Promise.all([
    db.prepare('SELECT c.kind, c.status, c.plate, c.color, c.note, m.name AS car FROM driver_classes c LEFT JOIN car_models m ON m.id = c.car_model_id WHERE c.user_id = ? ORDER BY c.kind').bind(uid).all(),
    db.prepare(
      `SELECT SUM(status = 'COMPLETED') AS done, SUM(status = 'CANCELLED' AND cancelled_by = 'driver') AS cancelled,
         COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN final_fare - COALESCE(commission, 0) END), 0) AS earned,
         COALESCE(SUM(CASE WHEN status = 'COMPLETED' AND finished_at >= ? THEN final_fare - COALESCE(commission, 0) END), 0) AS today,
         COALESCE(SUM(CASE WHEN status = 'COMPLETED' AND finished_at >= ? THEN final_fare - COALESCE(commission, 0) END), 0) AS week,
         SUM(status = 'COMPLETED' AND finished_at >= ?) AS month_trips,
         COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN final_distance_m END), 0) AS distance_m,
         MAX(finished_at) AS last_trip_at
       FROM bookings WHERE driver_id = ?`).bind(today, week, month, uid).first(),
    db.prepare("SELECT SUM(status = 'OFFERED') AS offered, SUM(status = 'ACCEPTED') AS accepted FROM booking_events WHERE note = ? AND status IN ('OFFERED', 'ACCEPTED') AND at >= ?").bind(String(uid), week).first(),
    db.prepare(
      `SELECT b.id, b.status, b.from_text, b.to_text, b.est_fare, b.final_fare, b.created_at, b.finished_at, b.rating, b.rating_comment, u.name AS passenger
       FROM bookings b JOIN users u ON u.id = b.passenger_id WHERE b.driver_id = ? ORDER BY b.id DESC LIMIT 20`).bind(uid).all(),
    db.prepare(
      `SELECT r.id, r.role, r.booking_id, r.text, r.status, r.created_at FROM reports r JOIN bookings b ON b.id = r.booking_id
       WHERE b.driver_id = ? OR r.user_id = ? ORDER BY r.id DESC LIMIT 20`).bind(uid, uid).all(),
    subPayments(db, uid, 'dsub_'),
    loadSettings(db),
  ]);
  let docs = [];
  try { docs = JSON.parse(d.documents || '[]'); } catch { /* an old row */ }
  return {
    driver: {
      user_id: d.user_id, name: d.full_name || d.name || '', phone: d.phone, joined_at: d.joined_at, created_at: d.created_at,
      status: d.status, verified: !!d.verified, blocked: !!d.blocked, balance: d.balance, sub_until: d.sub_until, sub_active: d.sub_until > now(),
      rating: d.rating_count ? Math.round((d.rating_sum / d.rating_count) * 100) / 100 : null, rating_count: d.rating_count,
      experience_years: d.experience_years, license_date: d.license_date || null, app_status: d.app_status, app_note: d.app_note,
      car: { name: d.car_name, make: d.car_make || null, model: d.car_model || null, year: d.car_year, color: d.car_color || d.color || null, plate: d.car_plate || d.plate },
      docs,
    },
    classes: classes.results,
    stats: {
      trips: stats?.done ?? 0, cancelled: stats?.cancelled ?? 0, earned: stats?.earned ?? 0, today: stats?.today ?? 0, week: stats?.week ?? 0,
      month_trips: stats?.month_trips ?? 0, distance_km: Math.round((stats?.distance_m ?? 0) / 1000), last_trip_at: stats?.last_trip_at ?? null,
      acceptance_pct: offers?.offered ? Math.min(100, Math.round((offers.accepted / offers.offered) * 100)) : null,
    },
    rides: rides.results.map((r) => ({ ...r, number: numberOf(r.id) })),
    reports: reports.results,
    // the subscription instead of a commission: needed only while the setting driver_subs is on
    sub: { required: !!settings.driver_subs, until: d.sub_until, active: d.sub_until > now(), payments },
  };
}

export async function restaurantCard(db, id) {
  const r = await db.prepare(
    `SELECT r.*, u.phone AS owner_phone, u.name AS owner_name, u.eats_sub_until, u.eats_trial_used, g.rating_avg, COALESCE(g.review_count, 0) AS review_count,
       (SELECT group_concat(c.code, ', ') FROM eats_restaurant_cuisines rc JOIN eats_cuisines c ON c.id = rc.cuisine_id WHERE rc.restaurant_id = r.id) AS cuisines,
       (SELECT COUNT(*) FROM eats_items i WHERE i.restaurant_id = r.id) AS dishes
     FROM eats_restaurants r LEFT JOIN users u ON u.id = r.owner_id LEFT JOIN eats_ratings g ON g.restaurant_id = r.id WHERE r.id = ?`).bind(id).first();
  if (!r) fail(404, 'not_found', 'Restoran topilmadi');
  const today = dayStart(), month = today - 29 * 86400;
  const [stats, orders, payments, settings] = await Promise.all([
    db.prepare(
      `SELECT COUNT(*) AS orders, SUM(status = 'DELIVERED') AS delivered, SUM(status = 'CANCELLED') AS cancelled,
         SUM(status NOT IN ('DELIVERED', 'CANCELLED')) AS active, SUM(created_at >= ?) AS today_orders,
         COALESCE(SUM(CASE WHEN status = 'DELIVERED' THEN subtotal END), 0) AS sales,
         COALESCE(SUM(CASE WHEN status = 'DELIVERED' AND created_at >= ? THEN subtotal END), 0) AS sales_today,
         COALESCE(SUM(CASE WHEN status = 'DELIVERED' AND created_at >= ? THEN subtotal END), 0) AS sales_month,
         MAX(created_at) AS last_order_at
       FROM eats_orders WHERE restaurant_id = ?`).bind(today, today, month, id).first(),
    db.prepare(
      `SELECT o.id, o.number, o.status, o.total, o.mode, o.cancel_reason, o.created_at, u.name AS customer,
         (SELECT group_concat(i.qty || '× ' || i.name, ', ') FROM eats_order_items i WHERE i.order_id = o.id) AS items
       FROM eats_orders o JOIN users u ON u.id = o.user_id WHERE o.restaurant_id = ? ORDER BY o.id DESC LIMIT 20`).bind(id).all(),
    r.owner_id ? subPayments(db, r.owner_id, 'esub_') : [],
    loadSettings(db),
  ]);
  const hhmm = (m) => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  return {
    restaurant: {
      id: r.id, name: r.name, image: r.image, phone: r.phone, address: r.address, lat: r.lat, lng: r.lng,
      open: !!r.is_open, active: !!r.is_active, review: r.review, review_note: r.review_note,
      hours: hhmm(r.opens_min) + '–' + hhmm(r.closes_min), time: r.time_min + '–' + r.time_max + ' min', min_order: r.min_order, price_level: r.price_level,
      wallet: r.wallet_balance, halal: !!r.halal, pickup: !!r.pickup, cuisines: r.cuisines || '', dishes: r.dishes,
      rating: r.rating_avg != null ? Math.round(r.rating_avg * 10) / 10 : null, review_count: r.review_count,
      owner_phone: r.owner_phone, owner_name: r.owner_name, created_at: r.created_at,
    },
    stats: {
      orders: stats?.orders ?? 0, delivered: stats?.delivered ?? 0, cancelled: stats?.cancelled ?? 0, active: stats?.active ?? 0, today_orders: stats?.today_orders ?? 0,
      sales: stats?.sales ?? 0, sales_today: stats?.sales_today ?? 0, sales_month: stats?.sales_month ?? 0, last_order_at: stats?.last_order_at ?? null,
    },
    orders: orders.results,
    // the owner's subscription (one for all his restaurants, eatssub.js): while eats_subs is on, a restaurant whose owner's ran out is
    // not shown and takes no orders; one with no owner (put in by the admin) needs none
    sub: {
      required: !!settings.eats_subs && !!r.owner_id, owner: !!r.owner_id, until: r.eats_sub_until ?? 0, active: (r.eats_sub_until ?? 0) > now(),
      trial_used: !!r.eats_trial_used, payments,
    },
  };
}

/**
 * An owner's business for the Support website: every restaurant (Milliy Eats) and hall or studio (Milliy Biznes) of this person, approved
 * or not, open or paused, and both subscriptions with their payments — null when the person owns nothing.
 */
export async function businessCard(db, uid) {
  const [u, rests, places, settings, eatsPay, bizPay] = await Promise.all([
    db.prepare('SELECT eats_sub_until, eats_trial_used, biz_sub_until, wallet FROM users WHERE id = ?').bind(uid).first(),
    db.prepare(
      `SELECT r.id, r.name, r.address, r.phone, r.review, r.review_note, r.is_open, r.is_active, r.created_at,
         (SELECT COUNT(*) FROM eats_orders o WHERE o.restaurant_id = r.id) AS orders,
         (SELECT COUNT(*) FROM eats_orders o WHERE o.restaurant_id = r.id AND o.status NOT IN ('DELIVERED', 'CANCELLED')) AS active
       FROM eats_restaurants r WHERE r.owner_id = ? ORDER BY r.id`).bind(uid).all(),
    db.prepare('SELECT id, name, section, region, district, address, phone, review, review_note, enabled, created_at FROM vendors WHERE owner_id = ? ORDER BY id').bind(uid).all(),
    loadSettings(db),
    subPayments(db, uid, 'esub_'),
    db.prepare("SELECT id, amount, purpose AS plan, status, created_at, updated_at FROM click_payments WHERE user_id = ? AND (purpose = 'bsub' OR purpose LIKE 'vsub_%') AND status != 'new' ORDER BY id DESC LIMIT 30").bind(uid).all().then((r) => r.results),
  ]);
  if (!rests.results.length && !places.results.length) return null;
  const t = now();
  return {
    restaurants: rests.results.map((r) => ({ ...r, open: !!r.is_open, active: !!r.is_active, is_open: undefined, is_active: undefined })),
    places: places.results.map((v) => ({ ...v, enabled: !!v.enabled })),
    eats_sub: rests.results.length ? { required: !!settings.eats_subs, until: u?.eats_sub_until ?? 0, active: (u?.eats_sub_until ?? 0) > t, trial_used: !!u?.eats_trial_used, payments: eatsPay } : null,
    biz_sub: places.results.length ? { until: u?.biz_sub_until ?? 0, active: (u?.biz_sub_until ?? 0) > t, payments: bizPay } : null,
    wallet: u?.wallet ?? 0,
  };
}
