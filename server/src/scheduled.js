// Rides booked for later. They wait in scheduled_rides; `schedule_lead_s` before the time they become ordinary bookings (and are offered to
// drivers). Each has its timer in taxi-live (object "s<id>", POST /internal/timer → scheduleTimer), so it is released on time even when no
// phone is asking; any phone asking (a driver's offer poll, the passenger's active booking) still calls releaseDue, as a safety net.
import { createBooking } from './bookings.js';
import { notify } from './inbox.js';
import { HttpError, fail, loadSettings, now, validPoint } from './lib.js';
import { watchTimer } from './live.js';
import { checkPromo } from './promo.js';
import { fareOf, routeInfo, trustRoute } from './route.js';

const MAX_AHEAD = 7 * 86400;
const MIN_AHEAD = 5 * 60;

const view = (r) => {
  const b = JSON.parse(r.body);
  return { id: r.id, status: r.status, at: r.at, car: r.car_model_id, from: b.from, to: b.to ?? null, comment: b.comment ?? '', promo_code: b.promo_code ?? '', estimate_fare: r.est_fare, booking_id: r.booking_id, created_at: r.created_at };
};

export async function scheduleCreate(env, user, body) {
  const db = env.DB;
  const at = Math.floor(Number(body.scheduled_at));
  const t = now();
  if (!(at >= t + MIN_AHEAD)) fail(400, 'bad_time', 'Vaqt kamida 5 daqiqadan keyin bo‘lsin');
  if (at > t + MAX_AHEAD) fail(400, 'bad_time', 'Ko‘pi bilan 7 kun oldin band qilish mumkin');
  if (!validPoint(body.from)) fail(400, 'bad_from', 'Olib ketish nuqtasi noto‘g‘ri');
  if (!body.to || !validPoint(body.to)) fail(400, 'bad_to', 'Oldindan buyurtma uchun borish manzili kerak');
  const model = await db.prepare('SELECT * FROM car_models WHERE id = ? AND enabled = 1').bind(String(body.car_model_id || '')).first();
  if (!model) fail(400, 'bad_car', 'Mashina modeli topilmadi');
  const n = await db.prepare("SELECT COUNT(*) AS n FROM scheduled_rides WHERE passenger_id = ? AND status = 'PENDING'").bind(user.id).first();
  if (n.n >= 5) fail(409, 'too_many', 'Ko‘pi bilan 5 ta oldindan buyurtma');
  const s = await loadSettings(db);
  const est = trustRoute(body.route, body.from, body.to, null) ?? (await routeInfo(env, body.from, body.to, null));
  if (est.distance_m > 150000) fail(400, 'too_far', 'Masofa juda uzoq');
  // booked ahead: schedule_markup_pct more (the same route goes with the release, so the price stays what was shown)
  const fare = fareOf(model, est.distance_m, 0, s.round_to, est.duration_s, s.schedule_markup_pct);
  if (body.promo_code) await checkPromo(env, user, body.promo_code, fare);   // refused now rather than on the day
  const keep = { from: body.from, to: body.to, comment: String(body.comment ?? '').slice(0, 200), promo_code: body.promo_code ? String(body.promo_code) : '', payment_method: body.payment_method === 'WALLET' ? 'WALLET' : 'CASH', route: est.source === 'yandex' ? { distance_m: est.distance_m, duration_s: est.duration_s } : null };
  const res = await db.prepare('INSERT INTO scheduled_rides (passenger_id, car_model_id, at, body, est_fare, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(user.id, model.id, at, JSON.stringify(keep), fare, t).run();
  const row = await db.prepare('SELECT * FROM scheduled_rides WHERE id = ?').bind(res.meta.last_row_id).first();
  watchTimer('sch', row.id);
  return view(row);
}

export async function scheduleList(env, user) {
  const { results } = await env.DB.prepare("SELECT * FROM scheduled_rides WHERE passenger_id = ? AND status IN ('PENDING', 'RELEASED') AND at >= ? ORDER BY at").bind(user.id, now() - 86400).all();
  return results.map(view);
}

export async function scheduleCancel(env, user, id) {
  const r = await env.DB.prepare("UPDATE scheduled_rides SET status = 'CANCELLED' WHERE id = ? AND passenger_id = ? AND status = 'PENDING'").bind(id, user.id).run();
  if (r.meta.changes !== 1) fail(409, 'cannot_cancel', 'Bu buyurtmani bekor qilib bo‘lmaydi');
  return { ok: true };
}

/** Turns the rides that are due into bookings. Safe to call often: it is one small query when nothing is due. */
export async function releaseDue(env) {
  const db = env.DB;
  const s = await loadSettings(db);
  const { results } = await db.prepare("SELECT * FROM scheduled_rides WHERE status = 'PENDING' AND at <= ? ORDER BY at LIMIT 5").bind(now() + s.schedule_lead_s).all();
  for (const r of results) {
    const user = await db.prepare('SELECT * FROM users WHERE id = ?').bind(r.passenger_id).first();
    const b = JSON.parse(r.body);
    try {
      // the key makes it safe to try twice: the same ride is never booked twice
      const booking = await createBooking(env, user, { from: b.from, to: b.to, comment: b.comment, promo_code: b.promo_code || undefined, payment_method: b.payment_method, car_model_id: r.car_model_id, client_key: 'sch' + r.id, route: b.route ?? undefined });
      await db.prepare("UPDATE scheduled_rides SET status = 'RELEASED', booking_id = ? WHERE id = ? AND status = 'PENDING'").bind(booking.id, r.id).run();
      await notify(db, user.id, 'ride', 'Oldindan buyurtmangiz uchun haydovchi qidirilmoqda', b.to?.text ?? '', booking.id);
    } catch (e) {
      // he has another trip in hand: it is tried again on the next look; anything else cannot be mended
      if (e instanceof HttpError && e.code === 'active_booking') continue;
      await db.prepare("UPDATE scheduled_rides SET status = 'FAILED' WHERE id = ?").bind(r.id).run();
      await notify(db, user.id, 'ride', 'Oldindan buyurtma yuborilmadi', e instanceof HttpError ? e.message : '', null);
    }
  }
}

/**
 * The timer of ride `id` (taxi-live's alarm): releases what is due and says when to look again — its release time while it waits, a
 * minute later while the passenger is still on another trip, null once it is released, failed or cancelled. `plan`: only the time.
 */
export async function scheduleTimer(env, id, plan = false) {
  const db = env.DB;
  if (!plan) await releaseDue(env);
  const r = await db.prepare("SELECT at FROM scheduled_rides WHERE id = ? AND status = 'PENDING'").bind(id).first();
  if (!r) return null;
  const s = await loadSettings(db);
  return Math.max(r.at - s.schedule_lead_s, now() + 60 * (plan ? 0 : 1));
}
