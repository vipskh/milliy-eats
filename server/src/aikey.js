// The AI assistant's own settings, set by the admin in Milliy Admin (Settings -> AI assistant): on or off, the model, and the Gemini API key.
// The key is checked with Gemini before it is kept, kept encrypted (AES-GCM, its key derived from the secret TOKEN_SECRET with HKDF) in
// the settings table, and never given back: the admin sees only its last 4 characters. These rows are left out of the admin's plain
// settings list (admin.js state). Without a key kept here the secret GEMINI_API_KEY is used, if there is one.
import { fail } from './lib.js';

export const AI_MODELS = ['gemini-3.8-flash', 'gemini-3.8-pro'];
const K = { key: 'ai_key_enc', last4: 'ai_key_last4', on: 'ai_on', model: 'ai_model' };
export const AI_SETTING_KEYS = Object.values(K);

const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function cryptoKey(env) {
  if (!env.TOKEN_SECRET) fail(503, 'no_secret', 'TOKEN_SECRET sozlanmagan');
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.TOKEN_SECRET), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('milliy-ai'), info: new TextEncoder().encode('gemini-key') },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

async function seal(env, plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cryptoKey(env), new TextEncoder().encode(plain)));
  return b64(iv) + '.' + b64(ct);
}

async function open(env, sealed) {
  const [iv, ct] = String(sealed).split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await cryptoKey(env), unb64(ct));
  return new TextDecoder().decode(pt);
}

async function rows(db) {
  const { results } = await db.prepare(`SELECT key, value FROM settings WHERE key IN (${AI_SETTING_KEYS.map(() => '?').join(', ')})`).bind(...AI_SETTING_KEYS).all();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
}

let cache = null; // { at, cfg } for a few seconds: every message asks
/** What the assistant runs with: { on, key, model } (key null: no key, the passenger goes to an operator). */
export async function aiConfig(env) {
  if (cache && Date.now() - cache.at < 15000) return cache.cfg;
  const r = await rows(env.DB);
  let key = null;
  if (r[K.key]) key = await open(env, r[K.key]).catch(() => null);
  key ??= env.GEMINI_API_KEY || null;
  const cfg = { on: r[K.on] === undefined ? true : r[K.on] === '1', key, model: AI_MODELS.includes(r[K.model]) ? r[K.model] : env.GEMINI_MODEL || AI_MODELS[0] };
  cache = { at: Date.now(), cfg };
  return cfg;
}

/** GET /admin/api/ai: on, the model, whether there is a key and its last 4 characters. */
export async function aiAdminView(env) {
  const r = await rows(env.DB);
  const cfg = await aiConfig(env);
  return { on: cfg.on, model: cfg.model, models: AI_MODELS, has_key: !!cfg.key, last4: r[K.last4] ?? (env.GEMINI_API_KEY ? env.GEMINI_API_KEY.slice(-4) : null), from: r[K.key] ? 'admin' : env.GEMINI_API_KEY ? 'secret' : null };
}

/** Asks Gemini whether the key works (the model's own page): 'ok', 'key' (refused), 'model' (no such model), 'net'. */
async function keyWorks(env, key, model) {
  const res = await fetch((env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta/models/') + encodeURIComponent(model), { headers: { 'x-goog-api-key': key } }).catch(() => null);
  if (!res) return 'net';
  return res.ok ? 'ok' : res.status === 404 ? 'model' : 'key';
}

/** POST /admin/api/ai {key?, remove?, model?, on?}: a new key is tried first and kept only when Gemini takes it. */
export async function aiAdminSave(env, body) {
  const db = env.DB;
  const put = (k, v) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, String(v)).run();
  const model = body?.model === undefined ? (await aiConfig(env)).model : String(body.model);
  if (!AI_MODELS.includes(model)) fail(400, 'bad_model', 'Model noto‘g‘ri');
  if (body?.remove) {
    await db.prepare('DELETE FROM settings WHERE key IN (?, ?)').bind(K.key, K.last4).run();
  } else if (body?.key !== undefined) {
    const key = String(body.key).trim();
    if (key.length < 20 || key.length > 200 || /\s/.test(key)) fail(400, 'bad_key', 'Kalit noto‘g‘ri ko‘rinishda');
    const w = await keyWorks(env, key, model);
    if (w === 'model') fail(400, 'no_model', 'Gemini’da ' + model + ' modeli topilmadi: boshqa modelni tanlang');
    if (w === 'net') fail(502, 'gemini_down', 'Gemini bilan aloqa bo‘lmadi, keyinroq urinib ko‘ring');
    if (w !== 'ok') fail(400, 'key_refused', 'Gemini bu kalitni qabul qilmadi');
    await put(K.key, await seal(env, key));
    await put(K.last4, key.slice(-4));
  }
  if (body?.model !== undefined) await put(K.model, model);
  if (body?.on !== undefined) await put(K.on, body.on ? '1' : '0');
  cache = null;
  return aiAdminView(env);
}
