// Safety alerts (migration 0052) for the Support website: a passenger's SOS (src/contacts.js) and a RideCheck question left unanswered
// (src/ridecheck.js). Every operator's open page hears of a new one at once (liveStaff, t 'safety') and keeps ringing until somebody
// takes it; the operator sees who, which trip, the driver and the car, the car's last place and the live link, and closes it with a
// note of what was done. One open alert per trip and kind: a second SOS on the same trip does not add another.
import { fail, now } from './lib.js';
import { numberOf } from './bookings.js';
import { shareToken } from './share.js';
import { liveStaff } from './staff.js';

/** A new alert (or the trip's open one of this kind). Returns its id. */
export async function raiseAlert(db, bookingId, userId, kind, detail) {
  const open = await db.prepare("SELECT id FROM safety_alerts WHERE booking_id = ? AND kind = ? AND status != 'resolved'").bind(bookingId, kind).first();
  if (open) return open.id;
  const r = await db.prepare('INSERT INTO safety_alerts (booking_id, user_id, kind, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(bookingId, userId, kind, String(detail ?? '').slice(0, 200), now()).run();
  const id = r.meta.last_row_id;
  liveStaff(db, { t: 'safety', id, ev: 'new' });
  return id;
}

export async function alertSms(db, id, n) {
  await db.prepare('UPDATE safety_alerts SET sms = sms + ? WHERE id = ?').bind(n, id).run();
}

const SELECT = `SELECT a.*, s.name AS staff_name, b.status AS trip_status, b.from_text, b.to_text, b.last_lat, b.last_lng, b.last_at, b.started_at,
    pu.name AS passenger, pu.phone AS passenger_phone, du.name AS driver, du.phone AS driver_phone, m.name AS car,
    COALESCE(dc.plate, d.plate) AS plate, COALESCE(dc.color, d.color) AS color
  FROM safety_alerts a JOIN bookings b ON b.id = a.booking_id JOIN users pu ON pu.id = a.user_id LEFT JOIN users du ON du.id = b.driver_id
  LEFT JOIN drivers d ON d.user_id = b.driver_id LEFT JOIN driver_classes dc ON dc.user_id = b.driver_id AND dc.car_model_id = b.car_model_id
  LEFT JOIN car_models m ON m.id = b.car_model_id LEFT JOIN staff s ON s.id = a.staff_id`;

const view = (a) => ({
  id: a.id, kind: a.kind, detail: a.detail, status: a.status, note: a.note, sms: a.sms, created_at: a.created_at, taken_at: a.taken_at,
  resolved_at: a.resolved_at, staff: a.staff_name, staff_id: a.staff_id, booking_id: a.booking_id, number: numberOf(a.booking_id), trip_status: a.trip_status,
  from: a.from_text, to: a.to_text, user_id: a.user_id, passenger: a.passenger, passenger_phone: a.passenger_phone,
  driver: a.driver, driver_phone: a.driver_phone, car: [a.car, a.color, a.plate].filter(Boolean).join(' · '),
  last: a.last_lat != null ? { lat: a.last_lat, lng: a.last_lng, at: a.last_at } : null,
});

/** The open and taken alerts first, then the last 20 closed ones. */
export async function alertsList(db) {
  const [act, done] = await Promise.all([
    db.prepare(SELECT + " WHERE a.status != 'resolved' ORDER BY a.id DESC LIMIT 100").all(),
    db.prepare(SELECT + " WHERE a.status = 'resolved' ORDER BY a.resolved_at DESC LIMIT 20").all(),
  ]);
  return { alerts: act.results.map(view), resolved: done.results.map(view) };
}

/** One alert, with the trip's live link. */
export async function alertOne(db, id, origin) {
  const a = await db.prepare(SELECT + ' WHERE a.id = ?').bind(Number(id)).first();
  if (!a) fail(404, 'not_found', 'Signal topilmadi');
  return { alert: { ...view(a), link: `${origin}/t/${await shareToken(db, a.booking_id)}` } };
}

/** 'take': this operator handles it (the ringing stops for all); 'resolve': closed with a note of what was done. */
export async function alertAct(db, staff, id, body) {
  const a = await db.prepare('SELECT id, status, staff_id FROM safety_alerts WHERE id = ?').bind(Number(id)).first();
  if (!a) fail(404, 'not_found', 'Signal topilmadi');
  if (a.status === 'resolved') fail(409, 'resolved', 'Signal allaqachon yopilgan');
  const t = now();
  if (body?.take) {
    if (a.status === 'taken' && a.staff_id !== staff.id) fail(409, 'taken', 'Bu signalni boshqa operator oldi');
    await db.prepare("UPDATE safety_alerts SET status = 'taken', staff_id = ?, taken_at = COALESCE(taken_at, ?) WHERE id = ?").bind(staff.id, t, a.id).run();
  } else if (body?.resolve) {
    const note = String(body.note ?? '').trim().slice(0, 500);
    if (note.length < 3) fail(400, 'note_required', 'Nima qilinganini yozing');
    await db.prepare("UPDATE safety_alerts SET status = 'resolved', staff_id = COALESCE(staff_id, ?), note = ?, resolved_at = ? WHERE id = ?").bind(staff.id, note, t, a.id).run();
  } else fail(400, 'bad_action', 'Amal noto‘g‘ri');
  liveStaff(db, { t: 'safety', id: a.id, ev: body.take ? 'taken' : 'resolved' });
  return { ok: true };
}
