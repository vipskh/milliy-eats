// Distance and time of a trip (the phone's Yandex route, checked here), the fare of a car model, and sending an SMS.
import { haversine } from './lib.js';

/** { distance_m, duration_s, source: 'line' }: a rough guess (a straight line x 1.3 at 28 km/h) for when the phone sent no believable
 *  Yandex route. The price comes from Yandex's route; OSRM is not asked (its OpenStreetMap roads gave wrong prices). */
export async function routeInfo(env, from, to, via = null) {
  const pts = via ? [from, via, to] : [from, to];
  let line = 0;
  for (let i = 1; i < pts.length; i++) line += haversine(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng) * 1.3;
  return { distance_m: Math.round(line), duration_s: Math.round(line / (28 / 3.6)), source: 'line' };
}

/**
 * The fare in so'm, as Yandex Go counts it: the ride (start fee + km x rate + the trip's minutes x rate), at least the minimum (the
 * minimum is the start fee with its first km and minutes), times the demand coefficient and any markup (`markupPct`: a ride booked
 * ahead, the surge); so in a rush the minimum rises too. Paid waiting is added on top, at its own rate, after the minimum (a short
 * trip with waiting costs more than one without). Rounded to `roundTo`.
 */
export function fareOf(model, distanceM, waitS, roundTo = 500, durationS = 0, markupPct = 0) {
  const ride = model.start_fee + model.per_km * (distanceM / 1000) + (model.per_min_drive ?? 0) * (durationS / 60);
  const total = Math.max(model.min_fare, ride) * (1 + markupPct / 100) + model.per_min_wait * (waitS / 60);
  // the minimum moves with the coefficient both ways (a quiet hour can be below it, like Yandex Go's)
  return Math.max(roundTo, Math.round(total / roundTo) * roundTo);
}

/**
 * The route the passenger's phone got from Yandex (its roads, the time with traffic), when it is believable: not shorter than the straight
 * line, at most three times it, at 5-90 km/h. Else null, and the server's own estimate is used (a phone cannot make a trip cheap).
 */
export function trustRoute(given, from, to, via) {
  if (!given || typeof given !== 'object') return null;
  const d = Number(given.distance_m), t = Number(given.duration_s);
  if (!(d > 0 && t > 0 && d < 300000)) return null;
  const pts = [from, ...(via ? [via] : []), to];
  let line = 0;
  for (let i = 1; i < pts.length; i++) line += haversine(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng);
  if (d < line * 0.98 || d > line * 3 + 500) return null;
  const kmh = (d / t) * 3.6;
  if (kmh < 5 || kmh > 90) return null;
  return { distance_m: Math.round(d), duration_s: Math.round(t), source: 'yandex' };
}

/**
 * A trip without a destination is priced at the finish by the driver's phone asking Yandex for the road from where it started to where
 * it ended (through some of its own fixes when it went round). The phone could make it up, so it is taken only when it agrees with what
 * the server counted itself: the km within 0.7-1.4 of the taximeter's (300 m either way for GPS noise), and the minutes not more than the
 * trip really took (x 1.3 + 2 min). Without a taximeter to check against (fewer than three fixes) it is not taken. Else null: the meter.
 */
export function trustTrip(given, b, at) {
  if (!given || typeof given !== 'object') return null;
  const d = Number(given.distance_m), t = Number(given.duration_s);
  if (!(d > 0 && t > 0 && d < 300000)) return null;
  if (!(b.meter_points >= 3)) return null;
  const m = b.meter_distance_m ?? 0;
  if (d < m * 0.7 - 300 || d > m * 1.4 + 300) return null;
  const ride = b.started_at ? Math.max(0, at - b.started_at) : 0;
  if (t > ride * 1.3 + 120) return null;
  return { distance_m: Math.round(d), duration_s: Math.round(t) };
}

/** The stored road as [[lat, lng], ...]. */
export const trackOf = (s) => (s ? s.split(';').map((x) => x.split(',').map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite)) : []);

/** True when some SMS provider is set up (SMS_PROVIDER=eskiz with its secrets, or a webhook). */
export const smsConfigured = (env) => (env.SMS_PROVIDER === 'eskiz' && !!env.ESKIZ_EMAIL && !!env.ESKIZ_PASSWORD) || !!env.SMS_WEBHOOK_URL;

// Eskiz.uz: log in with the account's email and password for a token (good for 30 days), then send with it. The token is kept for as
// long as this instance of the Worker lives; a 401 means it ran out, so the Worker logs in once more and tries again.
let eskizToken = null;
const eskizBase = (env) => (env.ESKIZ_URL || 'https://notify.eskiz.uz/api').replace(/\/+$/, '');

async function eskizLogin(env) {
  const form = new FormData();
  form.set('email', env.ESKIZ_EMAIL);
  form.set('password', env.ESKIZ_PASSWORD);
  const res = await fetch(eskizBase(env) + '/auth/login', { method: 'POST', body: form });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j?.data?.token) throw new Error('eskiz login failed');
  return j.data.token;
}

async function eskizSend(env, phone, text, retry = true) {
  if (!eskizToken) eskizToken = await eskizLogin(env);
  const form = new FormData();
  form.set('mobile_phone', phone);
  form.set('message', text);
  form.set('from', env.ESKIZ_FROM || '4546');
  const res = await fetch(eskizBase(env) + '/message/sms/send', { method: 'POST', headers: { Authorization: 'Bearer ' + eskizToken }, body: form });
  if (res.status === 401 && retry) {
    eskizToken = null;
    return eskizSend(env, phone, text, false);
  }
  return res.ok;
}

/** Sends a text: through Eskiz (SMS_PROVIDER=eskiz), or the webhook named in SMS_WEBHOOK_URL (it takes {"to","text"}). false when
 *  nothing is set up or the provider refused; the caller decides what that means. */
export async function sendSms(env, phone, text) {
  try {
    // our own gateway phone (src/smsgw.js), when it is on
    const gw = await import('./smsgw.js');
    if (await gw.gatewayOn(env)) return await gw.queueSms(env, phone, text);
    if (env.SMS_PROVIDER === 'eskiz' && env.ESKIZ_EMAIL && env.ESKIZ_PASSWORD) return await eskizSend(env, phone, text);
    if (env.SMS_WEBHOOK_URL) {
      const res = await fetch(env.SMS_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(env.SMS_WEBHOOK_TOKEN ? { Authorization: 'Bearer ' + env.SMS_WEBHOOK_TOKEN } : {}) },
        body: JSON.stringify({ to: phone, text }),
      });
      return res.ok;
    }
  } catch (e) {
    console.log('sms failed', (e && e.message) || e);
  }
  return false;
}
