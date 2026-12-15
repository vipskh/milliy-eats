// RideCheck (Uber's name): during a trip the server looks every RC_EVERY_S seconds — the booking's alarm in taxi-live calls tick, see
// bookings.js nextTickAt — for three things, and asks the passenger "Is everything OK?" (a push, and the app's sheet from the booking):
//   stop    the car has stayed within RC_STILL_M for RC_STOP_S and is not at the destination
//   long    the trip has run more than twice its estimate and RC_LONG_EXTRA_S more
//   signal  no place from the driver's phone for RC_SIGNAL_S
// "Everything is OK" quiets it for RC_QUIET_S; "I need help" is the SOS (112 is the phone's own call; the trusted contacts get a text
// with the live link). Unanswered, the push comes again every RC_REPEAT_S (the phone vibrates each time: one notification, replaced) for
// RC_ANSWER_S; then the Support website rings (src/safety.js), the trusted contacts get the live link, and it is in the admin's reports. The passenger can switch it off in Settings
// (user_data 'prefs' -> prefs.ridecheck); the admin with the setting ridecheck_on.
import { push } from './push.js';
import { fail, loadSettings, now } from './lib.js';
import { noAnswerSms, sos } from './contacts.js';
import { alertSms, raiseAlert } from './safety.js';

export const RC_EVERY_S = 60;
const RC_STILL_M = 150;
const RC_STOP_S = 5 * 60;
const RC_NEAR_DEST_M = 300;
const RC_LONG_EXTRA_S = 10 * 60;
const RC_SIGNAL_S = 3 * 60;
const RC_ANSWER_S = 5 * 60;
/** Unanswered: asked again this often (the owner's decision, 2026-12-13: every 10 s for the 5 minutes). */
export const RC_REPEAT_S = 10;
const RC_QUIET_S = 10 * 60;

function haversine(aLat, aLng, bLat, bLng) {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLng - aLng) * r) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

const TEXT = {
  stop: ['Hammasi joyidami?', 'Mashina bir necha daqiqadan beri to‘xtab turibdi'],
  long: ['Hammasi joyidami?', 'Safar kutilganidan ancha uzoq davom etyapti'],
  signal: ['Hammasi joyidami?', 'Haydovchi bilan aloqa uzildi'],
};

/** Whether this passenger keeps RideCheck on (it is, unless switched off in Settings). */
async function wanted(db, userId) {
  const r = await db.prepare("SELECT v FROM user_data WHERE user_id = ? AND k = 'prefs'").bind(userId).first();
  try {
    return JSON.parse(r?.v ?? 'null')?.prefs?.ridecheck !== false;
  } catch {
    return true;
  }
}

/** What the passenger's app shows: the open question, or null. */
export const rideCheckView = (b) =>
  b.status === 'IN_PROGRESS' && b.rc_asked_at && !b.rc_answer ? { kind: b.rc_kind, asked_at: b.rc_asked_at, title: TEXT[b.rc_kind]?.[0] ?? '', body: TEXT[b.rc_kind]?.[1] ?? '' } : null;

/** One look at a running trip (from tick). `changed(id)` tells the phones that the booking changed (live note). */
export async function rideCheck(env, b, changed) {
  const db = env.DB;
  if (b.status !== 'IN_PROGRESS') return;
  const s = await loadSettings(db);
  if (!s.ridecheck_on) return;
  const t = now();

  // asked and no answer: asked again every RC_REPEAT_S; after RC_ANSWER_S the Support website, the contacts and the admin, once
  if (b.rc_asked_at && !b.rc_answer) {
    if (t - b.rc_asked_at >= RC_ANSWER_S) {
      const r = await db.prepare("UPDATE bookings SET rc_answer = 'none' WHERE id = ? AND rc_answer IS NULL AND rc_asked_at = ?").bind(b.id, b.rc_asked_at).run();
      if (r.meta.changes === 1) {
        const why = TEXT[b.rc_kind]?.[1] ?? b.rc_kind;
        await db.prepare('INSERT INTO reports (user_id, role, booking_id, text, created_at) VALUES (?, ?, ?, ?, ?)')
          .bind(b.passenger_id, 'passenger', b.id, 'RideCheck: yo‘lovchi 5 daqiqada javob bermadi (' + why + ')', t).run();
        const alert = await raiseAlert(db, b.id, b.passenger_id, 'ridecheck', 'RideCheck: 5 daqiqa javob yo‘q · ' + why);
        await alertSms(db, alert, await noAnswerSms(env, b.id, env.PUBLIC_URL || ''));
        changed(b.id);
      }
    } else if (!b.rc_pushed_at || t - b.rc_pushed_at >= RC_REPEAT_S - 1) {
      const r = await db.prepare('UPDATE bookings SET rc_pushed_at = ? WHERE id = ? AND rc_answer IS NULL AND (rc_pushed_at IS NULL OR rc_pushed_at <= ?)').bind(t, b.id, t - RC_REPEAT_S + 1).run();
      if (r.meta.changes === 1) ask(b, b.rc_kind);
    }
    return;
  }

  // where the car last moved: the stop is counted from there
  const has = b.last_lat != null && b.last_lng != null;
  let anchorAt = b.rc_at;
  if (has && (b.rc_lat == null || haversine(b.rc_lat, b.rc_lng, b.last_lat, b.last_lng) > RC_STILL_M)) {
    anchorAt = b.last_at ?? t;
    await db.prepare('UPDATE bookings SET rc_lat = ?, rc_lng = ?, rc_at = ? WHERE id = ?').bind(b.last_lat, b.last_lng, anchorAt, b.id).run();
  }

  if (b.rc_quiet_until && t < b.rc_quiet_until) return;
  const nearDest = has && b.to_lat != null && haversine(b.last_lat, b.last_lng, b.to_lat, b.to_lng) <= RC_NEAR_DEST_M;
  let kind = null;
  if (b.last_at == null ? t - (b.started_at ?? t) >= RC_SIGNAL_S : t - b.last_at >= RC_SIGNAL_S) kind = 'signal';
  else if (anchorAt && t - anchorAt >= RC_STOP_S && !nearDest) kind = 'stop';
  else if (b.est_duration_s && b.started_at && t - b.started_at > b.est_duration_s * 2 + RC_LONG_EXTRA_S) kind = 'long';
  if (!kind) return;
  // the passenger switched it off: nothing is asked (looked at only now, when there is something to ask)
  if (!(await wanted(db, b.passenger_id))) return;

  const r = await db.prepare('UPDATE bookings SET rc_kind = ?, rc_asked_at = ?, rc_pushed_at = ?, rc_answer = NULL WHERE id = ? AND (rc_asked_at IS NULL OR rc_answer IS NOT NULL)').bind(kind, t, t, b.id).run();
  if (r.meta.changes !== 1) return;
  ask(b, kind);
  changed(b.id);
}

/** The question as a push: one notification per trip (tag), replaced each time, so the phone vibrates again without a pile of them. */
const ask = (b, kind) =>
  push(b.passenger_id, 'taxi', TEXT[kind]?.[0] ?? 'Hammasi joyidami?', (TEXT[kind]?.[1] ?? '') + '. Ilovani ochib javob bering.', { type: 'ridecheck', booking_id: b.id, kind }, null, 'rc' + b.id);

/** When the trip's alarm should look again: soon while a question waits for its answer. */
export const rideCheckEvery = (b) => (b?.rc_asked_at && !b.rc_answer ? RC_REPEAT_S : RC_EVERY_S);

/** The passenger's answer: 'ok' quiets it for a while, 'help' is the SOS. */
export async function rideCheckAnswer(env, user, id, answer, origin) {
  const db = env.DB;
  const b = await db.prepare('SELECT id, passenger_id, status, rc_asked_at, rc_answer FROM bookings WHERE id = ?').bind(id).first();
  if (!b || b.passenger_id !== user.id) fail(404, 'not_found', 'Buyurtma topilmadi');
  if (answer !== 'ok' && answer !== 'help') fail(400, 'bad_answer', 'Javob noto‘g‘ri');
  const t = now();
  if (answer === 'ok') {
    // the stop counts again from now
    await db.prepare("UPDATE bookings SET rc_answer = 'ok', rc_quiet_until = ?, rc_at = ? WHERE id = ?").bind(t + RC_QUIET_S, t, id).run();
    return { ok: true };
  }
  await db.prepare("UPDATE bookings SET rc_answer = 'help' WHERE id = ?").bind(id).run();
  return { ok: true, sos: b.status === 'IN_PROGRESS' || b.status === 'ARRIVED' || b.status === 'ACCEPTED' ? await sos(env, user, id, origin) : null };
}
