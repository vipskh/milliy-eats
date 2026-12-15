// Eats and the couriers: a restaurant order that is READY becomes a delivery booking (a "delivery" class trip owned by the customer) that
// Milliy Go couriers are offered like any other, and the booking's steps move the order: a courier accepts -> ASSIGNED, starts the trip ->
// PICKED, finishes -> DELIVERED. It is all one database, so the order and its booking never disagree.
import { addEvent, cancelBooking, tick } from './bookings.js';
import { advanceOrder } from './eats.js';
import { push } from './push.js';
import { notify } from './inbox.js';
import { now } from './lib.js';
import { live } from './live.js';

/** How many times a courier is looked for before the order waits for the admin (each try is a booking that found nobody or was given up). */
const MAX_TRIES = 3;
/** Rough road speed for the trip's time estimate: 8 m/s. */
const SPEED_MS = 8;

const tell = (userId, title, body, order) => push(userId, 'taxi', title, body, { type: 'eats', order_id: order.id });

/** The class a food courier rides: the setting eats_car_model, else the first enabled delivery class. */
async function courierModel(db) {
  const set = await db.prepare("SELECT value FROM settings WHERE key = 'eats_car_model'").first();
  if (set?.value) {
    const m = await db.prepare("SELECT * FROM car_models WHERE id = ? AND enabled = 1 AND category = 'delivery'").bind(set.value).first();
    if (m) return m;
  }
  return db.prepare("SELECT * FROM car_models WHERE enabled = 1 AND category = 'delivery' ORDER BY sort, name LIMIT 1").first();
}

/**
 * Looks for a courier for a READY order: makes the booking and starts offering it. Returns the booking id, or null when the order is not
 * waiting for a courier, there is no delivery class, or MAX_TRIES were used (`force`: the admin asks once more).
 */
export async function dispatchCourier(env, orderId, force = false) {
  const db = env.DB;
  const o = await db.prepare('SELECT o.*, r.name AS rname, r.address AS raddr, r.lat AS rlat, r.lng AS rlng, u.name AS uname, u.phone AS uphone FROM eats_orders o JOIN eats_restaurants r ON r.id = o.restaurant_id JOIN users u ON u.id = o.user_id WHERE o.id = ?').bind(orderId).first();
  if (!o || o.status !== 'READY' || o.booking_id || o.mode === 'pickup') return null;
  const tries = (await db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE client_key LIKE ?").bind('eats' + o.id + '-%').first()).n;
  if (tries >= MAX_TRIES && !force) return null;
  const model = await courierModel(db);
  if (!model) return null;
  const t = now();
  const toCollect = o.total;
  const comment = `Eats ${o.number}: ${o.rname}dan olib boring. Mijozdan olinadi: ${toCollect} so‘m.${o.note ? ' Izoh: ' + o.note : ''}`.slice(0, 200);
  const res = await db.prepare(`INSERT INTO bookings (passenger_id, car_model_id, from_lat, from_lng, from_text, to_lat, to_lng, to_text, comment,
      est_distance_m, est_duration_s, est_fare, client_key, created_at, search_from, payment_method, use_laym, recipient_name, recipient_phone, parcel_size, parcel_note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CASH', 0, ?, ?, 'small', ?)`)
    .bind(o.user_id, model.id, o.rlat, o.rlng, (o.rname + ', ' + o.raddr).slice(0, 200), o.lat, o.lng, o.address.slice(0, 200), comment,
      o.distance_m, Math.round(o.distance_m / SPEED_MS), o.delivery_fee + o.tip, 'eats' + o.id + '-' + (tries + 1), t, t, (o.uname || '').slice(0, 80), o.uphone, o.number).run();
  const id = res.meta.last_row_id;
  // the order points at its booking before the first event, so every step finds it
  await db.prepare('UPDATE eats_orders SET booking_id = ? WHERE id = ? AND booking_id IS NULL').bind(id, o.id).run();
  await addEvent(db, id, 'SEARCHING', 'eats');
  await tick(env, id);
  return id;
}

/** One of the booking's steps happened: the order that rides on it follows. Never throws: the taxi must not break because of Eats. */
export async function eatsOnBooking(env, bookingId, status) {
  try {
    const db = env.DB;
    const o = await db.prepare('SELECT * FROM eats_orders WHERE booking_id = ?').bind(bookingId).first();
    if (!o || ['DELIVERED', 'CANCELLED'].includes(o.status)) return;
    if (status === 'ACCEPTED' && o.status === 'READY') {
      await advanceOrder(env, o, 'ASSIGNED');
      tell(o.user_id, 'Kuryer topildi', 'Buyurtmangizni olib ketish uchun yo‘lda', o);
    } else if (status === 'IN_PROGRESS' && ['READY', 'ASSIGNED'].includes(o.status)) {
      await advanceOrder(env, o, 'PICKED');
      tell(o.user_id, 'Buyurtmangiz yo‘lda', 'Kuryer buyurtmani oldi', o);
    } else if (status === 'COMPLETED') {
      if (['READY', 'ASSIGNED'].includes(o.status)) await advanceOrder(env, o, 'PICKED');
      await advanceOrder(env, { ...o, status: 'PICKED' }, 'DELIVERED');
      tell(o.user_id, 'Buyurtma yetkazildi', 'Yoqimli ishtaha! Baho qoldiring', o);
    } else if (status === 'DRIVER_CANCELLED' && o.status === 'ASSIGNED') {
      // the booking is searching again: the order is waiting for a courier again
      await db.prepare("UPDATE eats_orders SET status = 'READY' WHERE id = ? AND status = 'ASSIGNED'").bind(o.id).run();
      live([o.user_id], { t: 'eats', id: o.id, status: 'READY' });
    } else if (status === 'CANCELLED') {
      // nobody took it (or it was given up): the order is free of this booking, and another try is made
      await db.prepare("UPDATE eats_orders SET booking_id = NULL, status = CASE WHEN status = 'ASSIGNED' THEN 'READY' ELSE status END WHERE id = ? AND booking_id = ?").bind(o.id, bookingId).run();
      const again = await dispatchCourier(env, o.id);
      if (!again) await notify(db, o.user_id, 'ride', 'Kuryer topilmadi', o.number + ': kuryer qidirilmoqda, biz siz bilan bog‘lanamiz', bookingId);
    }
  } catch (e) {
    console.log('eatsOnBooking', (e && e.stack) || e);
  }
}

/** The order was cancelled (by the restaurant or the admin) while a courier was looking or coming: his trip is cancelled too. */
export async function cancelCourierTrip(db, bookingId) {
  const b = await db.prepare('SELECT * FROM bookings WHERE id = ?').bind(bookingId).first();
  if (b && ['SEARCHING', 'ACCEPTED', 'ARRIVED'].includes(b.status)) await cancelBooking(db, b, 'system', null, 'eats_cancelled');
}
