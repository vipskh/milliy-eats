// Bookings: the passenger asks for a taxi, the dispatcher offers it to the nearest driver of that car model (one driver at a time,
// each with offer_seconds to answer), the driver comes, waits, starts the taximeter and finishes. A searching booking has its timer in
// taxi-live (object "b<id>", src/live-do.js: its alarm calls POST /internal/tick, which passes an offer that ran out on, cancels a
// search that took too long and runs RideCheck); whoever looks at the booking moves it on too (tick), as a safety net.
import { fail, haversine, loadSettings, now, validPoint } from './lib.js';
import { notify } from './inbox.js';
import { push } from './push.js';
import { bookingChanged, carGone, carMoved, cellsCover, freeNear, live, meterCall, meterOn, nearFilter, watchBooking } from './live.js';
import { carMark } from './nearby.js';
import { ORDER_OPTIONS, normPhone } from './lib.js';
import { canWork, settleTrip, unpaidTrip } from './money.js';
import { subOk } from './driversub.js';
import { eatsOnBooking } from './eats-courier.js';
import { passOn } from './pass.js';
import { applyPromo, checkPromo, promoView } from './promo.js';
import { laymFor, laymSettle, laymView } from './laym.js';
import { fareOf, routeInfo, trackOf, trustRoute, trustTrip } from './route.js';
import { photoUrls } from './userdata.js';
import { pinBooked, surgeFor, withSurge } from './surge.js';
import { rideCheck, rideCheckEvery, rideCheckView } from './ridecheck.js';

const OPEN = "('SEARCHING','ACCEPTED','ARRIVED','IN_PROGRESS')";
export const numberOf = (id) => 'T' + (1000 + id);

const getBooking = (db, id) => db.prepare('SELECT * FROM bookings WHERE id = ?').bind(id).first();
const getModel = (db, id) => db.prepare('SELECT * FROM car_models WHERE id = ?').bind(id).first();
/** The courier trip of an Eats order: its words to the customer are the order's (src/eats-courier.js), not a taxi's ("driver found", "rate your trip"). */
const eatsTrip = async (db, id) => !!(await db.prepare('SELECT 1 AS x FROM eats_orders WHERE booking_id = ?').bind(id).first());
export const addEvent = async (db, id, status, note) => {
  await db.prepare('INSERT INTO booking_events (booking_id, status, at, note) VALUES (?, ?, ?, ?)').bind(id, status, now(), note ?? null).run();
  bookingChanged(db, id, status, note);   // the phones hear it at once (src/live.js)
  await eatsOnBooking({ DB: db }, id, status);   // an Eats order riding on this booking follows it (src/eats-courier.js)
};

// ---------------------------------------------------------------- what the phones see
function core(b, model) {
  return {
    id: b.id,
    number: numberOf(b.id),
    status: b.status,
    car: { id: b.car_model_id, name: model?.name ?? b.car_model_id },
    from: { lat: b.from_lat, lng: b.from_lng, text: b.from_text },
    to: b.to_lat == null ? null : { lat: b.to_lat, lng: b.to_lng, text: b.to_text },
    via: b.via_lat == null ? null : { lat: b.via_lat, lng: b.via_lng, text: b.via_text },
    comment: b.comment,
    options: JSON.parse(b.options || '[]'),
    other: b.other_phone ? { name: b.other_name, phone: b.other_phone } : null,
    parcel: model && model.category !== 'taxi' ? { size: b.parcel_size || null, note: b.parcel_note, recipient: b.recipient_phone || b.recipient_name ? { name: b.recipient_name, phone: b.recipient_phone } : null } : null,
    estimate: { distance_m: b.est_distance_m, duration_s: b.est_duration_s, fare: b.est_fare },
    surge: b.surge ?? 1,
    fare: b.final_fare,
    payment: b.payment_method,
    rating: b.rating,
    tip: b.tip ?? 0,
    tags: JSON.parse(b.rating_tags || '[]'),
    cancelled_by: b.cancelled_by,
    created_at: b.created_at,
    accepted_at: b.accepted_at, arrived_at: b.arrived_at, started_at: b.started_at, finished_at: b.finished_at,
  };
}

/**
 * What the passenger pays. With a destination (and fixed_price on, the default, like Yandex Go) the price shown when the order was made
 * is the price: it stays whatever the route or the traffic, and only the waiting at the pickup beyond the free minutes is added. The
 * driver bears a longer trip. Without a destination there is no price to fix, so the taximeter (distance + waiting) decides.
 */
export function settle(b, model, s, at = now(), trip = null) {
  const pickupWait = b.arrived_at ? Math.max(0, (b.started_at ?? at) - b.arrived_at) : 0;
  const waitCharge = waitPrice(b, model, s) * (Math.max(0, pickupWait - (b.free_wait_s ?? s.free_wait_s)) / 60);
  const fixed = s.fixed_price && b.to_lat != null && b.est_fare != null;
  const ride = b.started_at ? Math.max(0, at - b.started_at) : 0;
  let base, distance_m, duration_s;
  if (fixed) {
    base = b.est_fare;
    distance_m = b.meter_distance_m ?? 0;
    duration_s = ride;
  } else if (trip) {
    // Yandex's road from the start to the end: its km and its minutes with traffic, like the price of an order with a destination
    ({ distance_m, duration_s } = trip);
    base = model.start_fee + model.per_km * (distance_m / 1000) + (model.per_min_drive ?? 0) * (duration_s / 60);
  } else {
    // the taximeter: its km and every minute of the trip at the trip's minute price, the same as a trip with a destination is
    // priced (standing in a jam is a minute of the trip; per_min_wait is the waiting at the pickup only)
    distance_m = b.meter_points >= 3 ? b.meter_distance_m : (b.est_distance_m ?? 0);
    duration_s = ride;
    base = model.start_fee + model.per_km * (distance_m / 1000) + (model.per_min_drive ?? 0) * (ride / 60);
  }
  // at least the minimum, then the demand coefficient of the order on both (a fixed price has them already); the paid waiting at the
  // pickup on top, after the minimum, so it is never swallowed by it
  const rideFare = fixed ? base : Math.max(model.min_fare, base) * (b.surge ?? 1);
  const fare = Math.max(s.round_to, Math.round((rideFare + waitCharge) / s.round_to) * s.round_to);
  return { fare, mode: fixed ? 'fixed' : trip ? 'yandex' : 'meter', distance_m: Math.round(distance_m), duration_s: Math.round(duration_s) };
}

/** Waiting at the pickup: the free seconds of this booking and the so'm per minute after them (the phones run the clock from arrived_at). */
const waitPrice = (b, model, s) => b.wait_per_min ?? s.wait_per_min ?? model?.per_min_wait ?? 0;
const waitOf = (b, model, s) => ({ free_s: b.free_wait_s ?? s.free_wait_s, per_min: waitPrice(b, model, s) });

/**
 * Whether this trip is measured by its object in taxi-live (every report, every second). A trip with a destination at a fixed price
 * (fixed_price, the default) does not need it — its price is the one shown at the order — so its row keeps the road from a report every
 * PLAN_TRIP_S instead (the passenger still sees the car every second over the socket). Only a trip without a fixed price is metered.
 */
const meterFor = (b, s) => meterOn(s) && !(s.fixed_price && b.to_lat != null && b.est_fare != null);

async function meterView(env, b, model) {
  const running = b.status === 'IN_PROGRESS';
  let fareSoFar = null;
  let mode = null;
  if (running) {
    const s = await loadSettings(env.DB);
    // the taximeter's own numbers (taxi-live), fresher than the row's
    if (meterFor(b, s)) {
      const m = await meterCall(b.id, 'meterRead');
      if (m) b = { ...b, meter_distance_m: m.dist, meter_wait_s: m.wait, meter_points: m.points };
    }
    const r = settle(b, model, s);
    fareSoFar = r.fare;
    mode = r.mode;
  }
  if (b.status === 'COMPLETED') {
    return { distance_m: b.meter_distance_m, wait_s: b.meter_wait_s, fare_so_far: null, mode: b.fare_src ?? null,
      trip_distance_m: b.final_distance_m ?? null, trip_duration_s: b.final_duration_s ?? null, track: trackOf(b.track) };
  }
  return { distance_m: b.meter_distance_m, wait_s: b.meter_wait_s, fare_so_far: fareSoFar, mode };
}

/** What cancelling costs now: nothing while searching or within the free minutes after the driver accepted; the fee once he has arrived or the free time is over. */
export function cancelFeeNow(b, s, at = now()) {
  if (b.pass_member) return 0;   // Milliy Pass: cancelling is free
  if (b.status === 'ARRIVED') return s.cancel_fee;
  if (b.status === 'ACCEPTED') return b.accepted_at && at - b.accepted_at > s.cancel_free_s ? s.cancel_fee : 0;
  return 0;
}

/** The booking as the passenger's phone reads it: the driver, where he is and the taximeter. */
export async function passengerView(env, b) {
  const model = await getModel(env.DB, b.car_model_id);
  let driver = null;
  let driverFinishing = false;
  if (b.driver_id && ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED'].includes(b.status)) {
    const d = await env.DB.prepare(
      `SELECT u.name, u.phone, d.*, COALESCE(dc.plate, d.plate) AS plate, COALESCE(dc.color, d.color) AS color, m.name AS car_name
       FROM drivers d JOIN users u ON u.id = d.user_id LEFT JOIN driver_classes dc ON dc.user_id = d.user_id AND dc.car_model_id = ? JOIN car_models m ON m.id = COALESCE(dc.car_model_id, d.car_model_id)
       WHERE d.user_id = ?`).bind(b.car_model_id, b.driver_id).first();
    if (d) {
      const live = b.status !== 'COMPLETED';
      const tc = await env.DB.prepare("SELECT COUNT(*) AS n FROM bookings WHERE driver_id = ? AND status = 'COMPLETED'").bind(b.driver_id).first();
      driver = {
        trips_total: tc.n, since: d.created_at, rating_count: d.rating_count,
        name: d.name, phone: d.phone, plate: d.plate, color: d.color, car: d.car_name, photos: await photoUrls(env.DB, b.driver_id),
        rating: d.rating_count ? Math.round((d.rating_sum / d.rating_count) * 100) / 100 : null,
        lat: live ? d.lat : null, lng: live ? d.lng : null, heading: live ? d.heading : null, located_at: live ? d.located_at : null,
        eta_s: b.status === 'ACCEPTED' && d.lat != null ? Math.round((haversine(d.lat, d.lng, b.from_lat, b.from_lng) * 1.3) / (25 / 3.6)) : null,
      };
      // a chained order: the driver is still finishing his trip, he comes by way of its destination
      if (b.status === 'ACCEPTED') {
        const cur = await env.DB.prepare("SELECT to_lat, to_lng FROM bookings WHERE driver_id = ? AND status = 'IN_PROGRESS' AND id != ?").bind(b.driver_id, b.id).first();
        if (cur && cur.to_lat != null && d.lat != null) {
          driver.eta_s = Math.round(((haversine(d.lat, d.lng, cur.to_lat, cur.to_lng) + haversine(cur.to_lat, cur.to_lng, b.from_lat, b.from_lng)) * 1.3) / (25 / 3.6));
        }
        driverFinishing = !!cur;
      }
    }
  }
  const s = await loadSettings(env.DB);
  const promo = await promoView(env.DB, b);
  const payable = Math.max(0, (b.final_fare ?? b.est_fare ?? 0) - promo.discount);
  const laym = await laymView(env.DB, b, payable);
  return { ...core(b, model), promo, laym, to_pay: Math.max(0, payable - laym.used), driver, meter: await meterView(env, b, model), chat_unread: await unread(env, b, 'passenger'), cancel_fee_now: cancelFeeNow(b, s), cancel_fee_amount: s.cancel_fee, cancel_fee: b.cancel_fee, cancel_free_s: s.cancel_free_s, due: b.due ?? 0, wait: waitOf(b, model, s), pass_member: !!b.pass_member, driver_finishing: driverFinishing, ridecheck: rideCheckView(b) };
}

/** The booking as a driver's phone reads it (an offer, or the trip in hand). The passenger's phone number comes only once it is accepted. */
export async function driverView(env, b, driver) {
  const model = await getModel(env.DB, b.car_model_id);
  const p = await env.DB.prepare('SELECT name, phone FROM users WHERE id = ?').bind(b.passenger_id).first();
  const mine = b.driver_id === driver.user_id;
  const promo = await promoView(env.DB, b);
  return {
    ...core(b, model),
    other: b.other_phone ? { name: b.other_name, phone: mine ? b.other_phone : null } : null,
    // the recipient's phone is for the courier once he has the order
    parcel: model && model.category !== 'taxi' ? { size: b.parcel_size || null, note: b.parcel_note, recipient: b.recipient_phone || b.recipient_name ? { name: b.recipient_name, phone: mine ? b.recipient_phone : null } : null } : null,
    promo,
    // the driver collects this in cash; the platform makes up the promo discount (and laym, on card trips) to him
    to_pay: Math.max(0, (b.final_fare ?? b.est_fare ?? 0) - promo.discount - (b.laym_used ?? 0)),
    commission: b.commission,
    passenger: { name: p?.name ?? '', phone: mine ? p?.phone : null },
    pickup_distance_m: driver.lat == null ? null : Math.round(haversine(driver.lat, driver.lng, b.from_lat, b.from_lng)),
    meter: await meterView(env, b, model),
    chat_unread: mine ? await unread(env, b, 'driver') : 0,
    offer_seconds_left: b.status === 'SEARCHING' && b.offered_at ? Math.max(0, (await loadSettings(env.DB)).offer_seconds - (now() - b.offered_at)) : null,
    wait: waitOf(b, model, await loadSettings(env.DB)),
  };
}

// ---------------------------------------------------------------- chat between the passenger and the driver
const CHAT_OPEN = ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'];
const readCol = (role) => (role === 'passenger' ? 'passenger_read_id' : 'driver_read_id');

/** Messages from the other side that this side has not read yet. */
async function unread(env, b, role) {
  if (!CHAT_OPEN.includes(b.status)) return 0;
  const other = role === 'passenger' ? 'driver' : 'passenger';
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE booking_id = ? AND from_role = ? AND id > ?').bind(b.id, other, b[readCol(role)]).first();
  return r.n;
}

/** The messages after `after` (an id, 0 for all); asking for them marks them read for this side. */
export async function chatList(env, b, role, after = 0) {
  const { results } = await env.DB.prepare('SELECT id, from_role, text, created_at FROM messages WHERE booking_id = ? AND id > ? ORDER BY id LIMIT 200').bind(b.id, Math.max(0, after | 0)).all();
  if (results.length) {
    const last = results[results.length - 1].id;
    await env.DB.prepare(`UPDATE bookings SET ${readCol(role)} = MAX(${readCol(role)}, ?) WHERE id = ?`).bind(last, b.id).run();
  }
  return results.map((m) => ({ id: m.id, mine: m.from_role === role, text: m.text, at: m.created_at }));
}

export async function chatSend(env, b, role, text) {
  const t = String(text ?? '').trim().slice(0, 500);
  if (!t) fail(400, 'empty', 'Xabar bo‘sh');
  if (!CHAT_OPEN.includes(b.status)) fail(409, 'chat_closed', 'Bu buyurtmada yozib bo‘lmaydi');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE booking_id = ?').bind(b.id).first();
  if (n.n >= 300) fail(429, 'chat_full', 'Xabarlar chegarasi tugadi');
  const res = await env.DB.prepare('INSERT INTO messages (booking_id, from_role, text, created_at) VALUES (?, ?, ?, ?)').bind(b.id, role, t, now()).run();
  await env.DB.prepare(`UPDATE bookings SET ${readCol(role)} = MAX(${readCol(role)}, ?) WHERE id = ?`).bind(res.meta.last_row_id, b.id).run();   // my own message is read by me
  live([role === 'passenger' ? b.driver_id : b.passenger_id], { t: 'chat', id: b.id });
  return { id: res.meta.last_row_id, mine: true, text: t, at: now() };
}

// ---------------------------------------------------------------- the passenger
export async function createBooking(env, user, body) {
  const db = env.DB;
  const from = body.from, to = body.to ?? null;
  const via = body.via ?? null;
  if (!validPoint(from)) fail(400, 'bad_from', 'Olib ketish nuqtasi noto‘g‘ri');
  if (to && !validPoint(to)) fail(400, 'bad_to', 'Borish nuqtasi noto‘g‘ri');
  if (via && !to) fail(400, 'via_needs_to', 'To‘xtash uchun manzil ham kerak');
  if (via && !validPoint(via)) fail(400, 'bad_via', 'To‘xtash nuqtasi noto‘g‘ri');
  const model = await db.prepare('SELECT * FROM car_models WHERE id = ? AND enabled = 1').bind(String(body.car_model_id || '')).first();
  if (!model) fail(400, 'bad_car', 'Mashina modeli topilmadi');
  const key = body.client_key ? String(body.client_key).slice(0, 64) : null;
  const allowed = ORDER_OPTIONS.map((o) => o.id);
  // an option that is for some classes only ("I open the door myself": Business and Premier) is dropped for the others
  const fits = (id) => { const o = ORDER_OPTIONS.find((x) => x.id === id); return !!o && (!o.only || o.only.includes(model.id)); };
  const options = Array.isArray(body.options) ? [...new Set(body.options.map(String).filter((o) => allowed.includes(o) && fits(o)))] : [];
  let other = null;
  if (body.for_other) {
    const oname = String(body.for_other.name ?? '').trim().slice(0, 80);
    const ophone = normPhone(body.for_other.phone);
    if (oname.length < 2 || !ophone) fail(400, 'bad_other', 'Boshqa odamning ismi va telefon raqamini to‘g‘ri kiriting');
    other = { oname, ophone };
  }
  // a delivery or cargo class needs a destination; who receives it is optional (the app no longer asks), and there is no code to tell
  let parcel = null;
  if (model.category !== 'taxi') {
    const p = body.parcel ?? {};
    if (!to) fail(400, 'parcel_needs_to', 'Yetkazish manzili kerak');
    const rname = String(p.recipient_name ?? '').trim().slice(0, 80);
    const given = String(p.recipient_phone ?? '').trim();
    const rphone = given ? normPhone(given) : null;
    if (given && !rphone) fail(400, 'bad_recipient', 'Qabul qiluvchining telefon raqami noto‘g‘ri');
    const size = ['doc', 'small', 'medium', 'large'].includes(p.size) ? p.size : null;
    parcel = { rname, rphone: rphone ?? '', size: size ?? '', note: String(p.note ?? '').trim().slice(0, 200) };
  }

  if (key) {
    const same = await db.prepare('SELECT id FROM bookings WHERE passenger_id = ? AND client_key = ?').bind(user.id, key).first();
    if (same) return passengerView(env, await tick(env, same.id));
  }
  // a courier trip of an Eats order does not stop the customer from ordering a taxi
  const open = await db.prepare(`SELECT id FROM bookings WHERE passenger_id = ? AND status IN ${OPEN} AND id NOT IN (SELECT booking_id FROM eats_orders WHERE booking_id IS NOT NULL)`).bind(user.id).first();
  if (open) fail(409, 'active_booking', 'Sizda faol buyurtma bor', { booking_id: open.id });

  const s = await loadSettings(db);
  // a ride booked ahead comes from scheduled_rides with the key 'sch<id>': it costs schedule_markup_pct more
  const ahead = !!key && key.startsWith('sch');
  let est = null;
  if (to) {
    // the phone's Yandex route (with traffic) when believable, else ours
    est = trustRoute(body.route, from, to, via) ?? (await routeInfo(env, from, to, via));
    if (est.distance_m > 150000) fail(400, 'too_far', 'Masofa juda uzoq');
  }
  // demand: the coefficient this passenger was shown (a ride booked ahead has its own markup instead)
  const surge = ahead ? 1 : await surgeFor(db, s, user.id, from.lat, from.lng);
  const estFare = est ? fareOf(model, est.distance_m, 0, s.round_to, est.duration_s, withSurge(ahead ? s.schedule_markup_pct : 0, surge)) : fareOf(model, 0, 0, s.round_to, 0, withSurge(ahead ? s.schedule_markup_pct : 0, surge));   // no destination: the minimum, with the demand
  let promoCode = '';
  let promoOff = 0;
  if (body.promo_code) {
    const pr = await checkPromo(env, user, body.promo_code, estFare);
    promoCode = pr.code;
    promoOff = pr.discount;
  }
  const payment = body.payment_method === 'WALLET' ? 'WALLET' : 'CASH';
  // laym pays a part of a trip paid by card only
  const useLaym = body.use_laym === true;
  const laymOff = useLaym ? laymFor(user.laym ?? 0, Math.max(0, estFare - promoOff), s.laym_max_pct) : 0;
  const owed = await unpaidTrip(db, user.id);
  if (owed) fail(402, 'unpaid_trip', 'Avvalgi safar uchun to‘lov qilinmagan', { booking_id: owed.id, due: owed.due });   // a code that does not fit is refused before the order is made
  const t = now();
  let id;
  try {
    const res = await db.prepare(
      `INSERT INTO bookings (passenger_id, car_model_id, from_lat, from_lng, from_text, to_lat, to_lng, to_text, comment,
         est_distance_m, est_duration_s, est_fare, client_key, created_at, search_from, via_lat, via_lng, via_text, promo_code, payment_method, use_laym)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(user.id, model.id, from.lat, from.lng, String(from.text ?? '').slice(0, 200), to?.lat ?? null, to?.lng ?? null, String(to?.text ?? '').slice(0, 200),
        String(body.comment ?? '').slice(0, 200), est?.distance_m ?? null, est?.duration_s ?? null, estFare, key, t, t,
        via?.lat ?? null, via?.lng ?? null, String(via?.text ?? '').slice(0, 200), promoCode, payment, useLaym ? 1 : 0).run();
    id = res.meta.last_row_id;
  } catch (e) {
    // the same key twice at once: the other request made it
    const same = key && (await db.prepare('SELECT id FROM bookings WHERE passenger_id = ? AND client_key = ?').bind(user.id, key).first());
    if (same) return passengerView(env, await getBooking(db, same.id));
    throw e;
  }
  if (options.length || other) await db.prepare('UPDATE bookings SET options = ?, other_name = ?, other_phone = ? WHERE id = ?').bind(JSON.stringify(options), other?.oname ?? '', other?.ophone ?? '', id).run();
  // a ride a Milliy Pass member booked ahead (released from scheduled_rides with the key 'sch<id>') waits longer for free
  // Milliy Pass: free cancelling, a longer free wait (more on a ride booked ahead), offered to drivers first
  const member = passOn(user);
  // a ride booked ahead: waiting costs wait_per_min_ahead a minute (the driver came at the time asked for)
  await db.prepare('UPDATE bookings SET pass_member = ?, free_wait_s = ?, route_src = ?, wait_per_min = ?, surge = ? WHERE id = ?')
    .bind(member ? 1 : 0, member ? (ahead ? s.pass_wait_s : s.pass_wait_now_s) : null, est?.source ?? null, ahead ? s.wait_per_min_ahead : null, surge, id).run();
  await pinBooked(db, user.id);
  if (parcel) await db.prepare('UPDATE bookings SET recipient_name = ?, recipient_phone = ?, parcel_size = ?, parcel_note = ? WHERE id = ?').bind(parcel.rname, parcel.rphone, parcel.size, parcel.note, id).run();
  await addEvent(db, id, 'SEARCHING');
  return passengerView(env, await tick(env, id));
}

/** A fare estimate for each car model: what the passenger sees before ordering. */
export async function quote(env, body, userId = null) {
  if (!validPoint(body.from) || !validPoint(body.to)) fail(400, 'bad_points', 'Nuqtalar noto‘g‘ri');
  const s = await loadSettings(env.DB);
  if (body.via && !validPoint(body.via)) fail(400, 'bad_via', 'To‘xtash nuqtasi noto‘g‘ri');
  // the phone's Yandex route when believable (the same one goes with the order, so the price shown is the price), else ours
  const r = trustRoute(body.route, body.from, body.to, body.via ?? null) ?? (await routeInfo(env, body.from, body.to, body.via ?? null));
  if (r.distance_m > 150000) fail(400, 'too_far', 'Masofa juda uzoq');
  // a ride booked ahead costs schedule_markup_pct more
  const markup = body.scheduled ? s.schedule_markup_pct : 0;
  // demand near the pickup (a ride booked ahead: its markup only); asking for prices makes the passenger a pin
  const surge = body.scheduled ? 1 : await surgeFor(env.DB, s, userId, body.from.lat, body.from.lng);
  const { results: models } = await env.DB.prepare('SELECT * FROM car_models WHERE enabled = 1 ORDER BY sort, name').all();
  const bbox = boxAround(body.from.lat, body.from.lng, s.dispatch_radius_km);
  const fresh = now() - s.driver_fresh_s;
  // the free drivers near: from the city cell (their places in memory), the rows only for who they are (src/live.js nearFilter)
  const nf = nearFilter(await freeNear(body.from.lat, body.from.lng, s.dispatch_radius_km, s), 'd.', fresh, bbox);
  const { results: rows } = await env.DB.prepare(
    `SELECT dc.car_model_id, d.user_id, d.lat, d.lng FROM drivers d JOIN driver_classes dc ON dc.user_id = d.user_id AND dc.status = 'approved' AND dc.off = 0 WHERE d.status = 'online' AND d.verified = 1 AND d.blocked = 0 AND (${s.driver_subs ? 1 : 0} = 0 OR d.sub_until > ${now() | 0})
       AND ${nf.sql}`).bind(...nf.binds).all();
  // a row the cell does not know (a new cell) is placed where the row says; one it knows, where the cell says: still in the box
  const near = rows.map((r) => ({ ...r, ...nf.at(r) })).filter((r) => r.lat >= bbox.minLat && r.lat <= bbox.maxLat && r.lng >= bbox.minLng && r.lng <= bbox.maxLng);
  const out = {
    distance_m: r.distance_m, duration_s: r.duration_s, route: r.source, surge,
    options: models.map((m) => {
      const mine = near.filter((d) => d.car_model_id === m.id);
      // the nearest driver of the class: the phone asks Yandex how long he needs to the pickup (this straight-line time is the guess before)
      let best = null;
      for (const d of mine) {
        const m2 = haversine(d.lat, d.lng, body.from.lat, body.from.lng);
        if (!best || m2 < best.m) best = { m: m2, lat: d.lat, lng: d.lng };
      }
      const nearest = best ? best.m : null;
      return {
        car: { id: m.id, name: m.name, seats: m.seats, image: m.image },
        fare: fareOf(m, r.distance_m, 0, s.round_to, r.duration_s, withSurge(markup, surge)),
        drivers_nearby: mine.length,
        eta_s: nearest == null ? null : Math.round((nearest * 1.3) / (25 / 3.6)),
        nearest_at: best ? { lat: Math.round(best.lat * 1e5) / 1e5, lng: Math.round(best.lng * 1e5) / 1e5 } : null,
      };
    }),
  };
  if (s.quote_log) await logQuote(env.DB, userId, body, r, surge, out.options);
  return out;
}

/** One row of quote_log (migration 0039): what was asked, which road priced it, and the fares; rows older than 3 days go now and then. */
async function logQuote(db, userId, body, r, surge, options) {
  const g = body.route && typeof body.route === 'object' ? body.route : null;
  const int = (x) => (Number.isFinite(Number(x)) ? Math.round(Number(x)) : null);
  try {
    await db.prepare(`INSERT INTO quote_log (at, user_id, from_lat, from_lng, to_lat, to_lng, via, given_m, given_s, source, distance_m, duration_s, surge, scheduled, fares)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(now(), userId, body.from.lat, body.from.lng, body.to.lat, body.to.lng, body.via ? 1 : 0, g ? int(g.distance_m) : null, g ? int(g.duration_s) : null,
        r.source ?? null, int(r.distance_m), int(r.duration_s), surge, body.scheduled ? 1 : 0, JSON.stringify(Object.fromEntries(options.map((o) => [o.car.id, o.fare])))).run();
    if (Math.random() < 0.02) await db.prepare('DELETE FROM quote_log WHERE at < ?').bind(now() - 3 * 86400).run();
  } catch (e) {
    console.log('quote_log', (e && e.message) || e);   // a missing table (migration not applied) never stops a price
  }
}

export async function cancelByPassenger(env, user, id, reasonId) {
  const db = env.DB;
  const b = await getBooking(db, id);
  if (!b || b.passenger_id !== user.id) fail(404, 'not_found', 'Buyurtma topilmadi');
  if (!['SEARCHING', 'ACCEPTED', 'ARRIVED'].includes(b.status)) fail(409, 'cannot_cancel', 'Bu buyurtmani endi bekor qilib bo‘lmaydi');
  const reason = reasonId ? await db.prepare("SELECT id FROM cancel_reasons WHERE id = ? AND side = 'passenger'").bind(reasonId).first() : null;
  const fee = cancelFeeNow(b, await loadSettings(db));
  await cancelBooking(db, b, 'passenger', reason?.id);
  if (fee) await db.prepare('UPDATE bookings SET cancel_fee = ? WHERE id = ?').bind(fee, id).run();
  return passengerView(env, await getBooking(db, id));
}

export async function rate(env, user, id, stars, extra = {}) {
  const db = env.DB;
  const n = Math.round(Number(stars));
  if (!(n >= 1 && n <= 5)) fail(400, 'bad_rating', 'Baho 1 dan 5 gacha');
  const b = await getBooking(db, id);
  if (!b || b.passenger_id !== user.id) fail(404, 'not_found', 'Buyurtma topilmadi');
  if (b.status !== 'COMPLETED' || b.rating != null) fail(409, 'cannot_rate', 'Baholab bo‘lmaydi');
  const tags = Array.isArray(extra.tags) ? extra.tags.map((x) => String(x).trim().slice(0, 30)).filter(Boolean).slice(0, 8) : [];
  const tip = Math.min(500000, Math.max(0, Math.round(Number(extra.tip) || 0)));
  const comment = String(extra.comment ?? '').trim().slice(0, 300);
  await db.batch([
    db.prepare('UPDATE bookings SET rating = ?, rating_tags = ?, rating_comment = ?, tip = ? WHERE id = ? AND rating IS NULL').bind(n, JSON.stringify(tags), comment, tip, id),
    db.prepare('UPDATE drivers SET rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE user_id = ?').bind(n, b.driver_id),
  ]);
  return passengerView(env, await getBooking(db, id));
}

// ---------------------------------------------------------------- the dispatcher
/** A busy driver is free again when no order is in his hands (a chained one may be waiting after the trip that ended). */
const freeIfIdle = (db, userId) =>
  db.prepare("UPDATE drivers SET status = 'online' WHERE user_id = ? AND status = 'busy' AND NOT EXISTS (SELECT 1 FROM bookings WHERE driver_id = ? AND status IN ('ACCEPTED', 'ARRIVED', 'IN_PROGRESS'))").bind(userId, userId).run();

/**
 * Order chaining: drivers on a trip with a destination who are within chain_near_m of it, and whose destination is within
 * chain_radius_km of this pickup, with no order queued yet. Their distance is what is left of the trip plus the way to the pickup.
 */
async function chainCandidates(db, b, s, t) {
  const box = boxAround(b.from_lat, b.from_lng, s.chain_radius_km);
  const { results } = await db.prepare(
    `SELECT d.user_id, d.lat, d.lng, c.to_lat, c.to_lng FROM drivers d JOIN users u ON u.id = d.user_id
       JOIN bookings c ON c.driver_id = d.user_id AND c.status = 'IN_PROGRESS' AND c.to_lat IS NOT NULL
     WHERE d.status = 'busy' AND d.verified = 1 AND d.blocked = 0 AND u.blocked = 0 AND d.balance >= ${s.min_balance | 0}
       AND EXISTS (SELECT 1 FROM driver_classes dc WHERE dc.user_id = d.user_id AND dc.car_model_id = ? AND dc.status = 'approved' AND dc.off = 0)
       AND (${s.driver_subs ? 1 : 0} = 0 OR d.sub_until > ${t | 0})
       AND d.located_at >= ? AND c.to_lat BETWEEN ? AND ? AND c.to_lng BETWEEN ? AND ?
       AND d.user_id NOT IN (SELECT value FROM json_each(?))
       AND NOT EXISTS (SELECT 1 FROM bookings x WHERE x.driver_id = d.user_id AND x.status IN ('ACCEPTED', 'ARRIVED'))
       AND NOT EXISTS (SELECT 1 FROM bookings x WHERE x.offered_to = d.user_id AND x.status = 'SEARCHING' AND x.offered_at >= ?)`)
    .bind(b.car_model_id, t - s.driver_fresh_s, box.minLat, box.maxLat, box.minLng, box.maxLng, b.offered_list, t - s.offer_seconds).all();
  return results
    .map((d) => ({ id: d.user_id, left: haversine(d.lat, d.lng, d.to_lat, d.to_lng), next: haversine(d.to_lat, d.to_lng, b.from_lat, b.from_lng) }))
    .filter((d) => d.left <= s.chain_near_m && d.next <= s.chain_radius_km * 1000)
    .map((d) => ({ id: d.id, m: d.left + d.next }));
}

const boxAround = (lat, lng, km) => {
  const dLat = km / 111.32;
  const dLng = km / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return { minLat: lat - dLat, maxLat: lat + dLat, minLng: lng - dLng, maxLng: lng + dLng };
};

export async function cancelBooking(db, b, by, reasonId, note) {
  const res = await db.prepare("UPDATE bookings SET status = 'CANCELLED', cancelled_by = ?, cancel_reason_id = ?, finished_at = ?, offered_to = NULL WHERE id = ? AND status IN ('SEARCHING', 'ACCEPTED', 'ARRIVED')")
    .bind(by, reasonId ?? null, now(), b.id).run();
  if (res.meta.changes !== 1) return false;
  if (b.driver_id) await freeIfIdle(db, b.driver_id);
  await addEvent(db, b.id, 'CANCELLED', note ?? by);
  if (b.offered_to) live([b.offered_to], { t: 'booking', id: b.id, status: 'CANCELLED' });   // the driver it was offered to: the offer is gone
  return true;
}

/**
 * When a searching booking next needs looking after (its timer in taxi-live asks, POST /internal/plan and /internal/tick): just after
 * its offer runs out; nobody to offer it to: in 5 s; never past the search timeout. null: it is no longer searching.
 */
export async function nextTickAt(env, id) {
  const b = await env.DB.prepare('SELECT status, offered_to, offered_at, search_from, rc_asked_at, rc_answer FROM bookings WHERE id = ?').bind(id).first();
  // a running trip: RideCheck looks every RC_EVERY_S, every RC_REPEAT_S while its question waits (src/ridecheck.js); the alarm stops when the trip is over
  if (b?.status === 'IN_PROGRESS') return (await loadSettings(env.DB)).ridecheck_on ? now() + rideCheckEvery(b) : null;
  if (!b || b.status !== 'SEARCHING') return null;
  const s = await loadSettings(env.DB);
  const at = b.offered_to && b.offered_at ? b.offered_at + s.offer_seconds + 1 : now() + 5;
  return Math.min(at, b.search_from + s.search_timeout_s + 1);
}

/** Looks after a booking that is still searching: times it out, or passes it to the next driver once the offer ran out. Returns the fresh row. */
export async function tick(env, id) {
  const db = env.DB;
  const b = await getBooking(db, id);
  // a running trip (not an Eats courier's): RideCheck
  if (b?.status === 'IN_PROGRESS') {
    if (!(await eatsTrip(db, id))) await rideCheck(env, b, (bid) => bookingChanged(db, bid, 'IN_PROGRESS'));
    return b;
  }
  if (!b || b.status !== 'SEARCHING') return b;
  const s = await loadSettings(db);
  const t = now();
  if (t - b.search_from > s.search_timeout_s) {
    const eatsTripNow = await eatsTrip(db, b.id);   // asked first: cancelling lets the order go of its trip
    if ((await cancelBooking(db, b, 'system', null, 'no_driver')) && !eatsTripNow) await notify(db, b.passenger_id, 'ride', 'Haydovchi topilmadi', 'Qayta urinib ko‘ring', b.id);
    return getBooking(db, id);
  }
  if (b.offered_to && b.offered_at && t - b.offered_at < s.offer_seconds) return b;   // still with a driver
  await offerNext(env, b, s);
  return getBooking(db, id);
}

/** Offers the booking to the nearest free driver of its car model who has not been offered it yet. */
async function offerNext(env, b, s) {
  const db = env.DB;
  const t = now();
  const box = boxAround(b.from_lat, b.from_lng, s.dispatch_radius_km);
  const nf = nearFilter(await freeNear(b.from_lat, b.from_lng, s.dispatch_radius_km, s), 'd.', t - s.driver_fresh_s, box);
  const { results } = await db.prepare(
    `SELECT d.user_id, d.lat, d.lng, EXISTS (SELECT 1 FROM driver_classes dc WHERE dc.user_id = d.user_id AND dc.car_model_id = ?1 AND dc.status = 'approved' AND dc.off = 0) AS own
     FROM drivers d JOIN users u ON u.id = d.user_id
     WHERE d.status = 'online' AND d.verified = 1 AND d.blocked = 0 AND u.blocked = 0 AND d.balance >= ${s.min_balance | 0}
       -- his own class, or (as in Yandex Go) Komfort / Komfort+ taking a lower taxi class when none of its own is free: offered after them
       AND EXISTS (SELECT 1 FROM driver_classes dc JOIN car_models cm ON cm.id = dc.car_model_id JOIN car_models bm ON bm.id = ?1
                   WHERE dc.user_id = d.user_id AND dc.status = 'approved' AND dc.off = 0
                     AND (dc.car_model_id = ?1 OR (${s.class_up} = 1 AND cm.category = 'taxi' AND bm.category = 'taxi' AND cm.sort > bm.sort AND cm.sort <= 30)))
       AND (${s.driver_subs ? 1 : 0} = 0 OR d.sub_until > ${t | 0})
       AND ${nf.sql}
       AND d.user_id NOT IN (SELECT value FROM json_each(?))
       AND NOT EXISTS (SELECT 1 FROM bookings x WHERE x.offered_to = d.user_id AND x.status = 'SEARCHING' AND x.offered_at >= ?)`)
    .bind(b.car_model_id, ...nf.binds, b.offered_list, t - s.offer_seconds).all();
  const radiusM = s.dispatch_radius_km * 1000;
  const ranked = results
    .map((d) => {
      const at = nf.at(d);
      return { id: d.user_id, own: !!d.own, m: haversine(at.lat, at.lng, b.from_lat, b.from_lng) };
    })
    .filter((d) => d.m <= radiusM);
  // a higher class only when no driver of the booked class is free
  if (ranked.some((d) => d.own)) for (let i = ranked.length - 1; i >= 0; i--) if (!ranked[i].own) ranked.splice(i, 1);
  if (s.chain_on) ranked.push(...(await chainCandidates(db, b, s, t)));
  ranked.sort((x, y) => x.m - y.m);
  if (!ranked.length) {
    // nobody now: the offer that ran out is cleared, and the next look tries again (a driver may come online)
    if (b.offered_to) {
      await db.prepare("UPDATE bookings SET offered_to = NULL, offered_at = NULL WHERE id = ? AND status = 'SEARCHING' AND offered_to = ?").bind(b.id, b.offered_to).run();
      live([b.offered_to], { t: 'offer', id: b.id });
    }
    return false;
  }
  const list = JSON.parse(b.offered_list);
  list.push(ranked[0].id);
  // only if nobody else moved the booking on in the meantime
  const res = await db.prepare("UPDATE bookings SET offered_to = ?, offered_at = ?, offered_list = ? WHERE id = ? AND status = 'SEARCHING' AND offered_list = ?")
    .bind(ranked[0].id, t, JSON.stringify(list), b.id, b.offered_list).run();
  if (res.meta.changes === 1) {
    await addEvent(db, b.id, 'OFFERED', String(ranked[0].id));
    if (b.offered_to && b.offered_to !== ranked[0].id) live([b.offered_to], { t: 'offer', id: b.id });   // its time ran out: gone from that driver
    push(ranked[0].id, 'driver', 'Yangi buyurtma', b.from_text || '', { type: 'offer', booking_id: b.id }, 'offer');   // drawn by the app with "Qabul qilish" / "Rad etish"
  }
  return res.meta.changes === 1;
}

// ---------------------------------------------------------------- the driver
export async function currentOffer(env, driver) {
  const db = env.DB;
  const s = await loadSettings(db);
  const t = now();
  // A driver asking is a chance to move on bookings whose offer ran out and whose passenger has stopped looking.
  if (driver.lat != null) {
    const box = boxAround(driver.lat, driver.lng, s.dispatch_radius_km);
    const { results } = await db.prepare(
      `SELECT id FROM bookings WHERE status = 'SEARCHING' AND car_model_id IN (SELECT car_model_id FROM driver_classes WHERE user_id = ? AND status = 'approved' AND off = 0) AND (offered_to IS NULL OR offered_at <= ?)
         AND from_lat BETWEEN ? AND ? AND from_lng BETWEEN ? AND ? ORDER BY pass_member DESC, id LIMIT 3`)
      .bind(driver.user_id, t - s.offer_seconds, box.minLat, box.maxLat, box.minLng, box.maxLng).all();
    for (const r of results) await tick(env, r.id);
  }
  const b = await db.prepare("SELECT * FROM bookings WHERE offered_to = ? AND status = 'SEARCHING' AND offered_at > ?").bind(driver.user_id, t - s.offer_seconds).first();
  return b ? driverView(env, b, driver) : null;
}

export async function activeForDriver(env, driver) {
  // the trip in hand first; a chained order waits behind it as `next`
  const { results } = await env.DB.prepare(
    "SELECT * FROM bookings WHERE driver_id = ? AND status IN ('ACCEPTED', 'ARRIVED', 'IN_PROGRESS') ORDER BY CASE status WHEN 'IN_PROGRESS' THEN 0 WHEN 'ARRIVED' THEN 1 ELSE 2 END, id LIMIT 2")
    .bind(driver.user_id).all();
  if (!results.length) return null;
  const view = await driverView(env, results[0], driver);
  view.next = results[1] ? await driverView(env, results[1], driver) : null;
  return view;
}

export async function setOnline(env, driver, online) {
  if (!driver.verified || driver.blocked) fail(403, 'not_verified', 'Haydovchi hisobi tasdiqlanmagan');
  if (driver.status === 'busy') fail(409, 'busy', 'Safar davomida holatni o‘zgartirib bo‘lmaydi');
  const s = await loadSettings(env.DB);
  if (online && !subOk(driver, s)) fail(402, 'no_sub', 'Obuna muddati tugagan: obunani yangilang');
  if (online && !canWork(driver, s)) fail(403, 'low_balance', 'Balansingiz yetarli emas: hisobni to‘ldiring');
  await env.DB.prepare('UPDATE drivers SET status = ? WHERE user_id = ?').bind(online ? 'online' : 'offline', driver.user_id).run();
  if (!online) carGone(env, driver);
}

export async function acceptOffer(env, driver, id) {
  const db = env.DB;
  const s = await loadSettings(db);
  const res = await db.prepare("UPDATE bookings SET status = 'ACCEPTED', driver_id = ?, accepted_at = ?, offered_to = NULL WHERE id = ? AND status = 'SEARCHING' AND offered_to = ? AND offered_at >= ?")
    .bind(driver.user_id, now(), id, driver.user_id, now() - s.offer_seconds - 3).run();
  if (res.meta.changes !== 1) fail(409, 'offer_expired', 'Taklif muddati tugagan yoki boshqa haydovchiga berilgan');
  await db.prepare("UPDATE drivers SET status = 'busy' WHERE user_id = ?").bind(driver.user_id).run();
  carGone(env, driver);
  await addEvent(db, id, 'ACCEPTED', String(driver.user_id));
  const b = await getBooking(db, id);
  if (!(await eatsTrip(db, id))) push(b.passenger_id, 'taxi', 'Haydovchi topildi', [driver.plate, driver.color].filter(Boolean).join(' · '), { type: 'ride', booking_id: id });
  return driverView(env, b, driver);
}

export async function declineOffer(env, driver, id) {
  const db = env.DB;
  const res = await db.prepare("UPDATE bookings SET offered_to = NULL, offered_at = NULL WHERE id = ? AND status = 'SEARCHING' AND offered_to = ?").bind(id, driver.user_id).run();
  if (res.meta.changes !== 1) fail(409, 'no_offer', 'Taklif topilmadi');
  await tick(env, id);   // the next driver straight away
  return { ok: true };
}

async function move(env, driver, id, from, to, extra = '', binds = []) {
  const res = await env.DB.prepare(`UPDATE bookings SET status = ?${extra} WHERE id = ? AND driver_id = ? AND status = ?`).bind(to, ...binds, id, driver.user_id, from).run();
  if (res.meta.changes !== 1) fail(409, 'bad_state', 'Buyurtma holati mos kelmaydi');
  await addEvent(env.DB, id, to);
}

export async function arrived(env, driver, id) {
  const running = await env.DB.prepare("SELECT 1 FROM bookings WHERE driver_id = ? AND status = 'IN_PROGRESS' AND id != ?").bind(driver.user_id, id).first();
  if (running) fail(409, 'finish_first', 'Avval joriy safarni tugating');
  await move(env, driver, id, 'ACCEPTED', 'ARRIVED', ', arrived_at = ?', [now()]);
  const b = await getBooking(env.DB, id);
  if (!(await eatsTrip(env.DB, id))) push(b.passenger_id, 'taxi', 'Haydovchi yetib keldi', 'Sizni kutmoqda', { type: 'ride', booking_id: id });
  return driverView(env, b, driver);
}

/** The passenger is in: the taximeter starts from the driver's position. */
export async function start(env, driver, id) {
  await move(env, driver, id, 'ARRIVED', 'IN_PROGRESS',
    ', started_at = ?, meter_distance_m = 0, meter_wait_s = 0, meter_points = 0, last_lat = ?, last_lng = ?, last_at = ?, start_lat = ?, start_lng = ?, track = ?',
    [now(), driver.lat ?? null, driver.lng ?? null, driver.lat == null ? null : now(), driver.lat ?? null, driver.lng ?? null, driver.lat == null ? '' : pt(driver)]);
  // the taximeter runs in the trip's object (taxi-live) when the price is not fixed; its row gets what it says every METER_ROW_S and at the end
  if (meterFor(await getBooking(env.DB, id), await loadSettings(env.DB))) {
    await meterCall(id, 'meterStart', { last: driver.lat == null ? null : { lat: driver.lat, lng: driver.lng, at: now() }, track: driver.lat == null ? '' : pt(driver) });
  }
  // RideCheck: the booking's alarm looks at the trip every minute until it is over
  watchBooking(id);
  return driverView(env, await getBooking(env.DB, id), driver);
}

/** The trip is over: the fare is what the taximeter counted. Without a usable GPS track (fewer than three fixes) the estimate's distance is used. */
export async function finish(env, driver, id, code, route = null) {
  const db = env.DB;
  let b = await getBooking(db, id);
  if (!b || b.driver_id !== driver.user_id || b.status !== 'IN_PROGRESS') fail(409, 'bad_state', 'Buyurtma holati mos kelmaydi');
  const model = await getModel(db, b.car_model_id);
  const s = await loadSettings(db);
  const at = now();
  // the taximeter's last word (taxi-live) goes into the row, road and all; the price is counted from the row as always
  const metered = meterFor(b, s) ? await meterCall(id, 'meterRead', true) : undefined;
  if (metered) {
    await meterRow(db, id, metered, metered.last?.at ?? at);
    b = await getBooking(db, id);
  }
  const fixed = s.fixed_price && b.to_lat != null && b.est_fare != null;
  const { fare, mode, distance_m, duration_s } = settle(b, model, s, at, fixed ? null : trustTrip(route, b, at));
  // drivers on subscriptions pay no commission
  const commission = s.driver_subs ? 0 : Math.round((fare * model.commission_pct) / 100);
  const res = await db.prepare("UPDATE bookings SET status = 'COMPLETED', final_fare = ?, commission = ?, finished_at = ?, fare_src = ?, final_distance_m = ?, final_duration_s = ? WHERE id = ? AND status = 'IN_PROGRESS'")
    .bind(fare, commission, at, mode, distance_m, duration_s, id).run();
  if (res.meta.changes !== 1) fail(409, 'bad_state', 'Buyurtma holati mos kelmaydi');
  if (metered) await meterCall(id, 'meterStop');
  const discount = await applyPromo(db, b, fare);
  if (discount) await db.prepare('UPDATE bookings SET discount = ? WHERE id = ?').bind(discount, id).run();
  // laym: what it paid is made up to the driver by the platform, like the promo discount; what was paid by card gives laym back
  const laym = await laymSettle(db, b, fare - discount);
  const { wallet } = await settleTrip(db, { ...b, driver_id: driver.user_id }, fare, discount + laym.used, commission);
  if (!(await eatsTrip(db, id))) await notify(db, b.passenger_id, 'receipt', 'Safar yakunlandi', `${numberOf(id)} · ${fare - discount - laym.used} so‘m${wallet ? ' (karta)' : ''}${discount ? ' (chegirma ' + discount + ' so‘m)' : ''}${laym.used ? ' (laym −' + laym.used + ')' : ''}${laym.earned ? ' · +' + laym.earned + ' laym' : ''}`, id);
  await freeIfIdle(db, driver.user_id);
  const nx = await db.prepare("SELECT id, passenger_id FROM bookings WHERE driver_id = ? AND status = 'ACCEPTED' ORDER BY id LIMIT 1").bind(driver.user_id).first();
  if (nx && !(await eatsTrip(db, nx.id))) push(nx.passenger_id, 'taxi', 'Haydovchi sizga yo‘lga chiqdi', 'Oldingi safarini tugatdi', { type: 'ride', booking_id: nx.id });
  await addEvent(db, id, 'COMPLETED');
  return driverView(env, await getBooking(db, id), driver);
}

/** The driver gives the trip up before it starts: it goes back to searching (without him) instead of being cancelled. */
export async function cancelByDriver(env, driver, id, reasonId) {
  const db = env.DB;
  const b = await getBooking(db, id);
  if (!b || b.driver_id !== driver.user_id || !['ACCEPTED', 'ARRIVED'].includes(b.status)) fail(409, 'bad_state', 'Buyurtma holati mos kelmaydi');
  const reason = reasonId ? await db.prepare("SELECT id FROM cancel_reasons WHERE id = ? AND side = 'driver'").bind(reasonId).first() : null;
  await db.prepare("UPDATE bookings SET status = 'SEARCHING', driver_id = NULL, offered_to = NULL, offered_at = NULL, accepted_at = NULL, arrived_at = NULL, search_from = ?, cancel_reason_id = ? WHERE id = ?")
    .bind(now(), reason?.id ?? null, id).run();
  await freeIfIdle(db, driver.user_id);
  await addEvent(db, id, 'DRIVER_CANCELLED', String(driver.user_id));
  if (!(await eatsTrip(db, id))) push(b.passenger_id, 'taxi', 'Haydovchi safardan voz kechdi', 'Yangi haydovchi qidirilmoqda', { type: 'ride', booking_id: id });
  await tick(env, id);
  return { ok: true };
}

/** How often a free driver's row is written while the city cells keep his place. */
const ROW_EVERY_S = 30;
/** With an order: the row and the taximeter take a report every this many seconds (the passenger hears every one). */
const TRIP_EVERY_S = 2;

/** How often a trip's row gets what its taximeter (taxi-live) says while it runs: the views read the object itself; the end writes it all. */
const METER_ROW_S = 30;

/** The trip's row takes what its taximeter says (`at`: when; with the road when it came). */
async function meterRow(db, id, m, at) {
  const road = typeof m.track === 'string';
  await db.prepare(`UPDATE bookings SET meter_distance_m = ?, meter_wait_s = ?, meter_points = ?, last_lat = ?, last_lng = ?, last_at = ?${road ? ', track = ?' : ''} WHERE id = ?`)
    .bind(m.dist, m.wait, m.points, m.last?.lat ?? null, m.last?.lng ?? null, at, ...(road ? [m.track] : []), id).run();
}

/** A point of the road, five decimals (about a metre). */
const pt = (p) => Number(p.lat).toFixed(5) + ',' + Number(p.lng).toFixed(5);

/**
 * How long taxi-live may carry a driver's reports by itself (the socket's plan, see reportLocation): with an order, the passenger's car
 * and the taximeter in the trip's object get every report from it, the API (the row, the meter's row) one every PLAN_TRIP_S; a free
 * driver's car goes to the cells from it, the API (his row, a backup) one every PLAN_FREE_S. Without the trip's object (meter_live off)
 * the row is the taximeter: then every TRIP_EVERY_S, as before.
 */
const PLAN_TRIP_S = 10;
const PLAN_FREE_S = 25;

/** The driver's phone reports where it is. While the trip runs the taximeter counts: distance when moving, waiting time when standing. */
export async function reportLocation(env, driver, p, via = 'http') {
  const db = env.DB;
  if (!validPoint(p)) fail(400, 'bad_point', 'Joylashuv noto‘g‘ri');
  const t = now();
  const { results: mine } = await db.prepare("SELECT id, passenger_id, status, last_lat, last_lng, last_at, to_lat, est_fare FROM bookings WHERE driver_id = ? AND status IN ('ACCEPTED', 'ARRIVED', 'IN_PROGRESS')").bind(driver.user_id).all();
  const free = driver.status === 'online' && driver.verified && !driver.blocked && !mine.length;
  const s = free ? await loadSettings(db) : null;
  // a free driver's place lives in the city cells (src/live.js): his row is written every ROW_EVERY_S only, a backup; with an order in
  // hand every time (the taximeter, the passenger's polls and the shared trip page read it)
  const quiet = free && cellsCover(s) && driver.located_at != null && t - driver.located_at < ROW_EVERY_S;
  // with an order the reports come every second over the socket: the row and the taximeter take one every TRIP_EVERY_S, the passenger
  // sees every one (a report by HTTP, every 3 s, is always taken)
  const tripQuiet = via === 'socket' && mine.length > 0 && driver.located_at != null && t - driver.located_at < TRIP_EVERY_S;
  if (!quiet && !tripQuiet) await db.prepare('UPDATE drivers SET lat = ?, lng = ?, heading = ?, located_at = ? WHERE user_id = ?').bind(p.lat, p.lng, Number.isFinite(p.heading) ? p.heading : null, t, driver.user_id).run();
  // the passenger watching this driver come (or drive) sees the car move without asking
  for (const r of mine) live([r.passenger_id], { t: 'pos', id: r.id, lat: p.lat, lng: p.lng, heading: Number.isFinite(p.heading) ? p.heading : null });
  // a free driver: his cells hear of it (the passengers' maps, and dispatch and the quote find him there)
  if (free && (!s.driver_subs || driver.sub_until > t)) await carMoved(env, driver, p.lat, p.lng, p.heading);
  const b = mine.find((r) => r.status === 'IN_PROGRESS');
  const ss = b ? (s ?? (await loadSettings(db))) : s;
  const meterLive = b ? meterFor(b, ss) : false;
  // the row counts the trip: every TRIP_EVERY_S when there is no trip object at all (meter_live off), every PLAN_TRIP_S for a fixed price
  const rowEvery = b && !meterLive && !meterOn(ss) ? TRIP_EVERY_S : PLAN_TRIP_S;
  // over the socket: what taxi-live may do with the next reports by itself, without asking (src/live-do.js); null = ask every time
  const carOk = free && cellsCover(s) && (!s.driver_subs || driver.sub_until > t);
  const plan = via !== 'socket'
    ? null
    : mine.length
      ? { ttl: rowEvery, trips: mine.map((r) => ({ id: r.id, p: r.passenger_id })), meter: b && meterLive ? b.id : null, car: null }
      : free && !cellsCover(s)
        ? null
        : { ttl: PLAN_FREE_S, trips: [], meter: null, car: carOk ? { id: await carMark(env, driver.user_id), car: driver.car_model_id || null } : null };
  const done = plan ? { ok: true, plan } : { ok: true };
  if (!b) return done;
  // the taximeter in the trip's object (every report, every second over the socket); the row: what it says, every METER_ROW_S
  if (meterLive) {
    const m = await meterCall(b.id, 'meterPoint', { lat: p.lat, lng: p.lng, at: t });
    if (m) {
      if (b.last_at == null || t - b.last_at >= METER_ROW_S) await meterRow(db, b.id, m, t);
      return done;
    }
    // the object did not answer: the row counts this one, as before (and taxi-live asks again every time)
    if (plan) plan.meter = null, plan.ttl = TRIP_EVERY_S;
  } else if (tripQuiet) return done;
  if (b.last_at != null) {
    const dt = t - b.last_at;
    const dist = haversine(b.last_lat, b.last_lng, p.lat, p.lng);
    // a gap of more than a minute, or a jump faster than 60 m/s (216 km/h), is a bad fix, not driving
    if (dt > 0 && dt <= 60 && dist / dt <= 60) {
      const moving = dist / dt >= 1.5;
      await db.prepare("UPDATE bookings SET meter_distance_m = meter_distance_m + ?, meter_wait_s = meter_wait_s + ?, meter_points = meter_points + 1, last_lat = ?, last_lng = ?, last_at = ?, track = CASE WHEN ? = 1 AND LENGTH(COALESCE(track, '')) < 60000 THEN COALESCE(NULLIF(track, '') || ';', '') || ? ELSE track END WHERE id = ?")
        .bind(moving ? Math.round(dist) : 0, !moving && dt <= 30 ? dt : 0, p.lat, p.lng, t, moving ? 1 : 0, pt(p), b.id).run();
      return done;
    }
  }
  await db.prepare('UPDATE bookings SET last_lat = ?, last_lng = ?, last_at = ? WHERE id = ?').bind(p.lat, p.lng, t, b.id).run();
  return done;
}

// ---------------------------------------------------------------- history
export async function history(env, user, limit = 20) {
  const { results } = await env.DB.prepare(
    `SELECT b.*, m.name AS car_name FROM bookings b JOIN car_models m ON m.id = b.car_model_id WHERE b.passenger_id = ? AND b.id NOT IN (SELECT booking_id FROM eats_orders WHERE booking_id IS NOT NULL) ORDER BY b.id DESC LIMIT ?`)
    .bind(user.id, Math.min(50, Math.max(1, limit))).all();
  return results.map((b) => ({ ...core(b, { name: b.car_name }) }));
}

export { getBooking };

// ---------------------------------------------------------------- the driver app: trips, earnings, rating a passenger
const TZ = 5 * 3600;   // Tashkent, UTC+5: "today" starts at local midnight
const dayStart = (t) => Math.floor((t + TZ) / 86400) * 86400 - TZ;

export async function driverTrips(env, driver, limit = 30) {
  const { results } = await env.DB.prepare(
    `SELECT b.id, b.status, b.car_model_id, b.from_text, b.to_text, b.final_fare, b.commission, b.meter_distance_m, b.meter_wait_s, b.started_at, b.finished_at, b.created_at, b.passenger_rating, b.cancelled_by, b.cancel_fee
     FROM bookings b WHERE b.driver_id = ? AND b.status IN ('COMPLETED', 'CANCELLED') ORDER BY b.id DESC LIMIT ?`)
    .bind(driver.user_id, Math.min(100, Math.max(1, limit))).all();
  return results.map((b) => ({
    id: b.id, number: numberOf(b.id), status: b.status, car: b.car_model_id,
    from: b.from_text, to: b.to_text, fare: b.final_fare, commission: b.commission, cancel_fee: b.cancel_fee, net: b.status === 'CANCELLED' ? b.cancel_fee : (b.final_fare == null ? null : b.final_fare - (b.commission ?? 0)),
    distance_m: b.meter_distance_m, wait_s: b.meter_wait_s, started_at: b.started_at, finished_at: b.finished_at, created_at: b.created_at, passenger_rating: b.passenger_rating,
  }));
}

/**
 * GET /v1/bookings/:id/compliments: the top compliments of this booking's driver — the tags his passengers chose with 4 or 5 stars on
 * their last thousand rated trips, most chosen first (Milliy Go's driver profile). Only for the passenger of the booking.
 */
export async function driverCompliments(env, user, id) {
  const b = await env.DB.prepare('SELECT driver_id FROM bookings WHERE id = ? AND passenger_id = ?').bind(id, user.id).first();
  if (!b) fail(404, 'not_found', 'Safar topilmadi');
  if (!b.driver_id) return { compliments: [] };
  const { results } = await env.DB.prepare("SELECT rating_tags FROM bookings WHERE driver_id = ? AND rating >= 4 AND rating_tags NOT IN ('', '[]') ORDER BY id DESC LIMIT 1000").bind(b.driver_id).all();
  const n = new Map();
  for (const r of results) {
    let tags = [];
    try { tags = JSON.parse(r.rating_tags); } catch { /* an old row */ }
    for (const t of new Set(tags)) n.set(t, (n.get(t) ?? 0) + 1);
  }
  return { compliments: [...n.entries()].sort((a, c) => c[1] - a[1]).slice(0, 3).map(([tag, count]) => ({ tag, count })) };
}

/** How long after a trip its driver may still call the passenger (a thing left, a question about the fare): a day, then the number hides. */
export const PASSENGER_PHONE_S = 86400;

/**
 * GET /v1/driver/trips/:id: one of the driver's own finished or cancelled trips in full — the passenger (the phone for PASSENGER_PHONE_S
 * after the trip), the road the car took, the times, the waiting, the fare and what the driver keeps.
 */
export async function driverTripDetail(env, driver, id) {
  const b = await env.DB.prepare(
    `SELECT b.*, u.name AS passenger_name, u.phone AS passenger_phone, m.name AS car_name FROM bookings b JOIN users u ON u.id = b.passenger_id
     LEFT JOIN car_models m ON m.id = b.car_model_id WHERE b.id = ? AND b.driver_id = ? AND b.status IN ('COMPLETED', 'CANCELLED')`).bind(Number(id), driver.user_id).first();
  if (!b) fail(404, 'not_found', 'Safar topilmadi');
  const ended = b.finished_at ?? b.created_at;
  const wait = b.arrived_at ? Math.max(0, (b.started_at ?? ended) - b.arrived_at) : 0;
  return {
    trip: {
      id: b.id, number: numberOf(b.id), status: b.status, car: b.car_name ?? b.car_model_id, cancelled_by: b.cancelled_by,
      passenger: { name: b.other_name || b.passenger_name || '', phone: now() - ended < PASSENGER_PHONE_S ? b.other_phone || b.passenger_phone : null },
      from: { lat: b.from_lat, lng: b.from_lng, text: b.from_text }, via: b.via_text || null,
      to: b.to_lat != null ? { lat: b.to_lat, lng: b.to_lng, text: b.to_text } : null,
      created_at: b.created_at, accepted_at: b.accepted_at, arrived_at: b.arrived_at, started_at: b.started_at, finished_at: b.finished_at,
      distance_m: b.final_distance_m ?? b.meter_distance_m, duration_s: b.final_duration_s ?? (b.started_at && b.finished_at ? b.finished_at - b.started_at : null), wait_s: wait,
      fare: b.final_fare, commission: b.commission, cancel_fee: b.cancel_fee, discount: b.discount, tip: b.tip, surge: b.surge, payment: b.payment_method,
      net: b.status === 'CANCELLED' ? b.cancel_fee : (b.final_fare == null ? null : b.final_fare - (b.commission ?? 0)),
      comment: b.comment || null, rating: b.rating, rating_comment: b.rating_comment || null, passenger_rating: b.passenger_rating,
      track: trackOf(b.track),
    },
  };
}

/** Today, the last seven days and the acceptance rate (offers taken / offers made, seven days). Fares are what the driver collects in cash; net = fare - commission. */
export async function driverEarnings(env, driver) {
  const db = env.DB;
  const t = now();
  const today = dayStart(t), week = today - 6 * 86400;
  const sum = async (since) => {
    const r = await db.prepare("SELECT COUNT(*) AS trips, COALESCE(SUM(final_fare), 0) AS fare, COALESCE(SUM(commission), 0) AS commission, COALESCE(SUM(meter_distance_m), 0) AS distance_m FROM bookings WHERE driver_id = ? AND status = 'COMPLETED' AND finished_at >= ?").bind(driver.user_id, since).first();
    const f = await db.prepare("SELECT COALESCE(SUM(cancel_fee), 0) AS fees FROM bookings WHERE driver_id = ? AND status = 'CANCELLED' AND cancelled_by = 'passenger' AND finished_at >= ?").bind(driver.user_id, since).first();
    return { ...r, fees: f.fees };
  };
  const [d, w, offered, accepted] = await Promise.all([
    sum(today), sum(week),
    db.prepare("SELECT COUNT(*) AS n FROM booking_events WHERE status = 'OFFERED' AND note = ? AND at >= ?").bind(String(driver.user_id), week).first(),
    db.prepare("SELECT COUNT(*) AS n FROM booking_events WHERE status = 'ACCEPTED' AND note = ? AND at >= ?").bind(String(driver.user_id), week).first(),
  ]);
  const view = (r) => ({ trips: r.trips, fare: r.fare, commission: r.commission, fees: r.fees, net: r.fare - r.commission + r.fees, distance_m: r.distance_m });
  return { today: view(d), week: view(w), acceptance_pct: offered.n ? Math.min(100, Math.round((accepted.n / offered.n) * 100)) : null };
}

export async function ratePassenger(env, driver, id, stars) {
  const n = Math.round(Number(stars));
  if (!(n >= 1 && n <= 5)) fail(400, 'bad_rating', 'Baho 1 dan 5 gacha');
  const res = await env.DB.prepare("UPDATE bookings SET passenger_rating = ? WHERE id = ? AND driver_id = ? AND status = 'COMPLETED' AND passenger_rating IS NULL").bind(n, id, driver.user_id).run();
  if (res.meta.changes !== 1) fail(409, 'cannot_rate', 'Baholab bo‘lmaydi');
  return { ok: true };
}

/** The rider's own figures for the account screen: completed trips, member since, and the average of what drivers rated them. */
export async function passengerStats(env, user) {
  const r = await env.DB.prepare("SELECT COUNT(*) AS trips, AVG(passenger_rating) AS rating, COUNT(passenger_rating) AS rated FROM bookings WHERE passenger_id = ? AND status = 'COMPLETED' AND id NOT IN (SELECT booking_id FROM eats_orders WHERE booking_id IS NOT NULL)").bind(user.id).first();
  return { trips_total: r.trips, since: user.created_at, rating: r.rated ? Math.round(r.rating * 100) / 100 : null };
}
