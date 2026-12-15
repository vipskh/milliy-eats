// Our own SMS gateway: an Android phone with our SIM card ("Milliy SMS" app) instead of an SMS company.
//
// The phone opens one socket (GET /v1/gateway?token=SMS_GATEWAY_TOKEN) to the Durable Object "gw" (src/live.js). A text to send is a row
// of sms_out (migration 0040); the object hands the queued rows to the phone as {t:'sms', id, to, text}; the phone answers
// {t:'sent', id, ok, error?}. A text the phone receives comes as {t:'in', from, text}: only kept for the admin (never answered).
// On with the setting sms_gateway = 1 (or SMS_PROVIDER = 'gateway'); the limits sms_hour_max / sms_day_max keep the SIM from being
// taken for a spammer by the operator.
import { loadSettings, normPhone, now } from './lib.js';

const MAX_TRIES = 3;
const RESEND_S = 60;   // handed to the phone and no answer in a minute: handed again

/** Is the gateway how SMS go out now? */
export async function gatewayOn(env) {
  if (env.SMS_PROVIDER === 'gateway') return true;
  return !!(await loadSettings(env.DB)).sms_gateway;
}

/** A text for the gateway phone: queued (or refused over the limits). `kick` tells the phone at once (not from inside the object). */
export async function queueSms(env, phone, text, kick = true) {
  const db = env.DB;
  const to = normPhone(phone);
  if (!to) return false;
  const s = await loadSettings(db);
  const t = now();
  const { hour, day } = await db.prepare('SELECT SUM(created_at >= ?) AS hour, COUNT(*) AS day FROM sms_out WHERE created_at >= ? AND status != \'failed\'').bind(t - 3600, t - 86400).first();
  const over = (hour ?? 0) >= s.sms_hour_max || (day ?? 0) >= s.sms_day_max;
  await db.prepare('INSERT INTO sms_out (to_phone, text, status, error, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(to, String(text).slice(0, 640), over ? 'failed' : 'queued', over ? 'limit' : null, t).run();
  if (over) {
    console.log('sms limit: not sent to', to);
    return false;
  }
  if (kick && env.LIVE) {
    try {
      await env.LIVE.get(env.LIVE.idFromName('gw')).flushSms();
    } catch (e) {
      console.log('sms kick', (e && e.message) || e);   // the phone asks again when it (re)connects
    }
  }
  return true;
}

/** The rows to hand the phone now (marked as handed); the object sends them. */
export async function takeQueued(db) {
  const t = now();
  const { results } = await db.prepare("SELECT id, to_phone, text FROM sms_out WHERE status = 'queued' OR (status = 'sending' AND sent_at < ?) ORDER BY id LIMIT 20").bind(t - RESEND_S).all();
  if (!results.length) return [];
  await db.prepare(`UPDATE sms_out SET status = 'sending', sent_at = ?, tries = tries + 1 WHERE id IN (${results.map(() => '?').join(',')})`).bind(t, ...results.map((r) => r.id)).run();
  // handed too often with no answer: given up
  await db.prepare("UPDATE sms_out SET status = 'failed', error = 'no answer' WHERE status = 'sending' AND tries > ?").bind(MAX_TRIES).run();
  return results;
}

/** Are texts still waiting for the phone's answer? (the object keeps an alarm while they are) */
export async function waiting(db) {
  return !!(await db.prepare("SELECT 1 FROM sms_out WHERE status IN ('queued', 'sending') LIMIT 1").first());
}

/** The phone says how a text went. */
export async function markSent(db, id, ok, error) {
  if (ok) return db.prepare("UPDATE sms_out SET status = 'sent', error = NULL, sent_at = ? WHERE id = ?").bind(now(), id).run();
  // a failure is tried again (the next hand-over) until MAX_TRIES
  return db.prepare("UPDATE sms_out SET status = CASE WHEN tries >= ? THEN 'failed' ELSE 'queued' END, error = ? WHERE id = ?").bind(MAX_TRIES, String(error ?? 'failed').slice(0, 200), id).run();
}

// ---------------------------------------------------------------- texts received

/**
 * A text the gateway phone received: only kept, for the admin to read. Bookings are not answered by SMS (the owner answers in Milliy
 * Biznes; the SMS only tells him of the booking), and nothing is ever texted back: a text back could loop (2026-12-05: the gateway's
 * SIM was an owner's number and answered itself ten times).
 */
export async function received(env, from, text) {
  const phone = normPhone(from);
  await env.DB.prepare('INSERT INTO sms_in (from_phone, text, at, result) VALUES (?, ?, ?, ?)')
    .bind(phone ?? String(from).slice(0, 20), String(text ?? '').slice(0, 640), now(), 'kept').run();
  return null;
}

/** Admin: the gateway's state and the last texts both ways. */
export async function adminSms(env) {
  const db = env.DB;
  const [out, inn, counts] = await Promise.all([
    db.prepare('SELECT * FROM sms_out ORDER BY id DESC LIMIT 100').all(),
    db.prepare('SELECT * FROM sms_in ORDER BY id DESC LIMIT 100').all(),
    db.prepare("SELECT status, COUNT(*) AS n FROM sms_out WHERE created_at >= ? GROUP BY status").bind(now() - 86400).all(),
  ]);
  let phone = null;
  if (env.LIVE) {
    try {
      phone = await env.LIVE.get(env.LIVE.idFromName('gw')).gatewayState();
    } catch { /* the object is not there */ }
  }
  return { on: await gatewayOn(env), phone, last_24h: Object.fromEntries(counts.results.map((r) => [r.status, r.n])), out: out.results, in: inn.results };
}
