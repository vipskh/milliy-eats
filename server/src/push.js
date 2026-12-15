// Push notifications through Firebase Cloud Messaging (HTTP v1). Each app sends its FCM token (POST /v1/push/token) saying which app it
// is: 'taxi' (passenger), 'driver' or 'biznes' (owner). A message goes to every token of that person in that app. It needs the secret
// FCM_SERVICE_ACCOUNT (the Firebase project's service account JSON); without it nothing is sent, so tests and dev run as before.
// Sending happens after the answer has gone (waitUntil); a failure is only logged. A token FCM no longer knows is forgotten.
import { env, waitUntil } from 'cloudflare:workers';
import { fail, now } from './lib.js';

export const APPS = ['taxi', 'driver', 'biznes'];

/** The app saves (or moves to this person) its token. */
export async function saveToken(db, userId, body) {
  const token = String(body.token ?? '').trim();
  const app = String(body.app ?? '');
  if (token.length < 20 || token.length > 4096) fail(400, 'bad_token', 'Token noto‘g‘ri');
  if (!APPS.includes(app)) fail(400, 'bad_app', 'Ilova noto‘g‘ri');
  const t = now();
  await db.prepare('INSERT INTO push_tokens (token, user_id, app, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, app = excluded.app, updated_at = excluded.updated_at')
    .bind(token, userId, app, t, t).run();
  return { ok: true };
}

/** Signing out: this phone stops getting this person's messages. */
export async function dropToken(db, userId, body) {
  await db.prepare('DELETE FROM push_tokens WHERE token = ? AND user_id = ?').bind(String(body.token ?? ''), userId).run();
  return { ok: true };
}

/**
 * Sends a message to a person's phones in one app. Returns at once; the sending finishes after the answer. With `categoryId` the message
 * goes as data only, so the app's notifications library draws it itself, with that category's buttons (Milliy Biznes: "Tasdiqlash" /
 * "Rad etish" on a new booking); an app that does not know the category shows it without buttons. With `tag` a new message replaces
 * the phone's earlier one of the same tag (and alerts again): RideCheck's question, asked every 10 s.
 */
export function push(userId, app, title, body = '', data = {}, categoryId = null, tag = null) {
  if (!userId || !env.FCM_SERVICE_ACCOUNT) return;
  const p = send(userId, app, String(title).slice(0, 120), String(body ?? '').slice(0, 300), data, categoryId, tag).catch((e) => console.log('push', (e && e.message) || e));
  try { waitUntil(p); } catch { /* outside a request the promise simply runs */ }
}

async function send(userId, app, title, body, data, categoryId, tag) {
  const db = env.DB;
  const { results } = await db.prepare('SELECT token FROM push_tokens WHERE user_id = ? AND app = ?').bind(userId, app).all();
  if (!results.length) return;
  const sa = JSON.parse(env.FCM_SERVICE_ACCOUNT);
  const bearer = await accessToken(sa);
  const strData = Object.fromEntries(Object.entries(data).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]));
  for (const { token } of results) {
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: categoryId
          ? // the expo-notifications data-only form (title, message, body = the data as JSON, categoryId): the app draws it with its buttons
            { token, data: { title, message: body, body: JSON.stringify(strData), categoryId, channelId: 'default' }, android: { priority: 'high' } }
          : { token, notification: { title, body }, data: strData, android: { priority: 'high', notification: { channel_id: 'default', sound: 'default', ...(tag ? { tag } : {}) } } },
      }),
    });
    if (r.ok) continue;
    const err = await r.text();
    // the app was removed or the token replaced: forget it
    if (r.status === 404 || err.includes('UNREGISTERED') || err.includes('registration token is not a valid')) {
      await db.prepare('DELETE FROM push_tokens WHERE token = ?').bind(token).run();
    } else console.log('push failed', r.status, err.slice(0, 300));
  }
}

// ---------------------------------------------------------------- Google's access token (a signed JWT exchanged for an hour's token)
let cached = null;   // { token, until } kept while the isolate lives

async function accessToken(sa) {
  const t = Math.floor(Date.now() / 1000);
  if (cached && cached.until > t + 60) return cached.token;
  const enc = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const aud = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const unsigned = enc({ alg: 'RS256', typ: 'JWT' }) + '.' + enc({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud, iat: t, exp: t + 3600 });
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  const r = await fetch(aud, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + b64url(sig) }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('google token: ' + JSON.stringify(j).slice(0, 200));
  cached = { token: j.access_token, until: t + (j.expires_in || 3600) };
  return cached.token;
}

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
