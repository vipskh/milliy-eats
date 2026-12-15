// Trusted contacts: the passenger's own list (user_data 'contacts': [{n, r, p}], kept from the phone). When the trip of a Milliy Pass
// member starts and his "Auto-share every trip" is on (user_data 'prefs' → prefs.live), the first two get an SMS with the trip's live
// link. Any passenger's SOS (Safety → Emergency) sends it to them at once, Pass or not; the Support website rings (src/safety.js) and
// the admin sees it among the reports. RideCheck left unanswered for 5 minutes texts them too (noAnswerSms).
import { fail, normPhone, now } from './lib.js';
import { passOn } from './pass.js';
import { sendSms } from './route.js';
import { shareToken } from './share.js';
import { alertSms, raiseAlert } from './safety.js';

const MAX = 2;
const SOS_GAP_S = 120;
const OPEN = ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'];

async function dataOf(db, userId, k) {
  const r = await db.prepare('SELECT v FROM user_data WHERE user_id = ? AND k = ?').bind(userId, k).first();
  try { return r ? JSON.parse(r.v) : null; } catch { return null; }
}

/** The phone numbers of the first two contacts (valid Uzbek numbers, each once). */
export async function contactsOf(db, userId) {
  const list = await dataOf(db, userId, 'contacts');
  const seen = new Set();
  const out = [];
  for (const c of Array.isArray(list) ? list : []) {
    const p = normPhone(c?.p);
    if (p && !seen.has(p)) { seen.add(p); out.push(p); }
  }
  return out.slice(0, MAX);
}

const rowOf = (db, id) => db.prepare(
  `SELECT b.id, b.passenger_id, b.status, p.name AS pname, p.pass_until, COALESCE((SELECT plate FROM driver_classes WHERE user_id = b.driver_id AND car_model_id = b.car_model_id), dr.plate) AS plate, COALESCE((SELECT color FROM driver_classes WHERE user_id = b.driver_id AND car_model_id = b.car_model_id), dr.color) AS color, m.name AS car
   FROM bookings b JOIN users p ON p.id = b.passenger_id JOIN car_models m ON m.id = b.car_model_id LEFT JOIN drivers dr ON dr.user_id = b.driver_id
   WHERE b.id = ?`).bind(id).first();

const first = (n) => String(n || '').trim().split(/\s+/)[0] || 'Yaqiningiz';
const carOf = (b) => [b.car, b.color, b.plate].filter(Boolean).join(', ');

async function sendAll(env, to, text) {
  let n = 0;
  for (const p of to) if (await sendSms(env, p, text)) n++;
  return n;
}

/** The trip started: a member's contacts hear of it (when he asked for it). Returns how many SMS went. */
export async function shareOnStart(env, bookingId, origin) {
  const db = env.DB;
  const b = await rowOf(db, bookingId);
  if (!b || !passOn(b)) return 0;
  if (!(await dataOf(db, b.passenger_id, 'prefs'))?.prefs?.live) return 0;
  const to = await contactsOf(db, b.passenger_id);
  if (!to.length) return 0;
  const url = `${origin}/t/${await shareToken(db, bookingId)}`;
  const n = await sendAll(env, to, `Milliy Taxi: ${first(b.pname)} taksida yo'lga chiqdi. ${carOf(b)}. Kuzatish: ${url}`);
  await db.prepare('UPDATE bookings SET contacts_sms = ? WHERE id = ?').bind(n, bookingId).run();
  return n;
}

/** The passenger asks for help during a trip: every contact gets the live link (once in two minutes). */
export async function sos(env, user, bookingId, origin) {
  const db = env.DB;
  const b = await rowOf(db, bookingId);
  if (!b || b.passenger_id !== user.id) fail(404, 'not_found', 'Buyurtma topilmadi');
  if (!OPEN.includes(b.status)) fail(409, 'not_open', 'Safar faol emas');
  const t = now();
  const r = await db.prepare('UPDATE bookings SET sos_at = ? WHERE id = ? AND (sos_at IS NULL OR sos_at < ?)').bind(t, bookingId, t - SOS_GAP_S).run();
  if (r.meta.changes !== 1) return { sent: 0, contacts: 0, recent: true };
  await db.prepare('INSERT INTO reports (user_id, role, booking_id, text, created_at) VALUES (?, ?, ?, ?, ?)').bind(user.id, 'passenger', bookingId, 'SOS: yo‘lovchi yordam so‘radi', t).run();
  // the Support website rings at once, contacts or not
  const alert = await raiseAlert(db, bookingId, user.id, 'sos', 'Yo‘lovchi SOS bosdi');
  const to = await contactsOf(db, user.id);
  if (!to.length) return { sent: 0, contacts: 0, recent: false };
  const url = `${origin}/t/${await shareToken(db, bookingId)}`;
  const sent = await sendAll(env, to, `Milliy Taxi: ${first(b.pname)} yordam so'radi! ${carOf(b)}. Qayerda: ${url}`);
  await alertSms(db, alert, sent);
  return { sent, contacts: to.length, recent: false };
}

/**
 * Share my trip: the passenger picks some of his trusted contacts and they get an SMS with the live link (once in two minutes). Only
 * numbers that are in his own list are texted, so this cannot send to anybody else.
 */
export async function shareSms(env, user, bookingId, phones, origin) {
  const db = env.DB;
  const b = await rowOf(db, bookingId);
  if (!b || b.passenger_id !== user.id) fail(404, 'not_found', 'Buyurtma topilmadi');
  if (!OPEN.includes(b.status)) fail(409, 'not_open', 'Safar faol emas');
  const mine = await contactsOf(db, user.id);
  const asked = new Set((Array.isArray(phones) ? phones : []).map(normPhone).filter(Boolean));
  const to = mine.filter((p) => asked.has(p));
  if (!to.length) fail(400, 'no_contacts', 'Ishonchli kontakt tanlanmagan');
  const t = now();
  const r = await db.prepare('UPDATE bookings SET share_sms_at = ? WHERE id = ? AND (share_sms_at IS NULL OR share_sms_at < ?)').bind(t, bookingId, t - SOS_GAP_S).run();
  if (r.meta.changes !== 1) return { sent: 0, contacts: to.length, recent: true };
  const url = `${origin}/t/${await shareToken(db, bookingId)}`;
  const sent = await sendAll(env, to, `Milliy Taxi: ${first(b.pname)} safarini siz bilan ulashdi. ${carOf(b)}. Kuzatish: ${url}`);
  return { sent, contacts: to.length, recent: false };
}

/** RideCheck asked for 5 minutes and the passenger never answered: the contacts get the live link. Returns how many SMS went. */
export async function noAnswerSms(env, bookingId, origin) {
  const db = env.DB;
  const b = await rowOf(db, bookingId);
  if (!b) return 0;
  const to = await contactsOf(db, b.passenger_id);
  if (!to.length) return 0;
  const url = `${origin}/t/${await shareToken(db, bookingId)}`;
  return sendAll(env, to, `Milliy Taxi: ${first(b.pname)} taksida, 5 daqiqadan beri javob bermayapti. ${carOf(b)}. Qayerda: ${url}`);
}
