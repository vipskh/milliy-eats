// What the passenger keeps on the phone (saved places, trusted contacts, preferences), copied here so that a new phone has it too, and
// the driver's pictures.
import { fail, now } from './lib.js';

const KEYS = ['places', 'contacts', 'prefs'];

export async function dataGet(env, user) {
  const { results } = await env.DB.prepare('SELECT k, v, updated_at FROM user_data WHERE user_id = ?').bind(user.id).all();
  const data = {};
  for (const r of results) {
    try {
      data[r.k] = { value: JSON.parse(r.v), updated_at: r.updated_at };
    } catch {
      // a broken row is left out
    }
  }
  return { data };
}

export async function dataPut(env, user, key, value) {
  if (!KEYS.includes(key)) fail(400, 'bad_key', 'Noma’lum kalit');
  // the trusted contacts: only {n, r, p} strings, two at most (a [null] kept here would crash the phone's Safety sheet)
  if (key === 'contacts') value = cleanContacts(value);
  const v = JSON.stringify(value ?? null);
  if (v.length > 20000) fail(400, 'too_big', 'Ma’lumot juda katta');
  await env.DB.prepare('INSERT INTO user_data (user_id, k, v, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at').bind(user.id, key, v, now()).run();
  return { ok: true };
}

const str = (x, len) => (typeof x === 'string' || typeof x === 'number' ? String(x).trim().slice(0, len) : '');
/** The list as the phones can read it: objects with a name and a phone (src/contacts.js texts the valid numbers of them). */
function cleanContacts(list) {
  if (!Array.isArray(list)) fail(400, 'bad_value', 'Kontaktlar ro‘yxat bo‘lsin');
  return list
    .filter((c) => c && typeof c === 'object' && !Array.isArray(c))
    .map((c) => ({ n: str(c.n, 60), r: str(c.r, 30), p: str(c.p, 30) }))
    .filter((c) => c.n && c.p)
    .slice(0, 2);
}

// ---------------------------------------------------------------- pictures
const MAX_PHOTO = 800 * 1024;
const b64 = (buf) => {
  let s = '';
  const a = new Uint8Array(buf);
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(s);
};

export async function photoPut(env, userId, kind, req) {
  if (!['face', 'car'].includes(kind)) fail(400, 'bad_kind', 'face yoki car');
  const mime = (req.headers.get('Content-Type') || '').split(';')[0].trim();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) fail(400, 'bad_type', 'Rasm jpeg, png yoki webp bo‘lsin');
  const buf = await req.arrayBuffer();
  if (buf.byteLength < 100) fail(400, 'empty', 'Rasm bo‘sh');
  if (buf.byteLength > MAX_PHOTO) fail(413, 'too_big', 'Rasm 800 KB dan kichik bo‘lsin');
  const t = now();
  await env.DB.prepare('INSERT INTO photos (user_id, kind, mime, data, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, kind) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at').bind(userId, kind, mime, b64(buf), t).run();
  return { ok: true, url: photoUrl(userId, kind, t) };
}

export const photoUrl = (userId, kind, v) => `/photo/${userId}/${kind}?v=${v}`;

export async function photoGet(env, userId, kind) {
  const r = await env.DB.prepare('SELECT mime, data FROM photos WHERE user_id = ? AND kind = ?').bind(userId, kind).first();
  if (!r) fail(404, 'not_found', 'Rasm yo‘q');
  const bin = atob(r.data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return new Response(out, { headers: { 'Content-Type': r.mime, 'Cache-Control': 'public, max-age=86400' } });
}

/** The addresses of a driver's pictures ({face, car}, null for one that is not there). */
export async function photoUrls(db, userId) {
  const { results } = await db.prepare('SELECT kind, updated_at FROM photos WHERE user_id = ?').bind(userId).all();
  const o = { face: null, car: null };
  for (const r of results) o[r.kind] = photoUrl(userId, r.kind, r.updated_at);
  return o;
}
