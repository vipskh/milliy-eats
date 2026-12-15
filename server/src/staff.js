// Milliy's staff (migration 0049): support operators and admins, each with their own login. The Support website (/support) talks to
// /staff/api/*: the chats handed over by Milliy Assistant (src/assistant.js), answering them, and a passenger's card — their rides
// (driver, car, plate, price, the road taken), Eats orders (the dishes), wallet, Lime, Milliy Pass, reports and earlier chats, and the
// driver's and the business's cards when the same phone drives or owns a restaurant, hall or studio (src/admincards.js). Every
// look at a passenger's data and every answer goes to staff_audit. The admin (Milliy Admin, ADMIN_PASSWORD) adds and removes staff
// at /admin/api/staff. Operators hear of new chats and messages at once over their own socket (taxi-live object "s<id>").
import { env as ENV, waitUntil } from 'cloudflare:workers';
import { fail, json, now } from './lib.js';
import { numberOf } from './bookings.js';
import { trackOf } from './route.js';
import { adminSupportChat, adminSupportChats, adminSupportReply, supportPhotoGet, supportPhotoPut } from './assistant.js';
import { lostRemind } from './inbox.js';
import { businessCard, driverCard } from './admincards.js';
import { alertAct, alertOne, alertsList } from './safety.js';

const SESSION_S = 30 * 86400;
const MAX_FAILS = 5;
const LOCK_S = 15 * 60;
const ITER = 100000;
/** Support chats are kept this long (the owner's decision, 2026-12-13: 6 months). */
export const SUPPORT_KEEP_S = 182 * 86400;

const hex = (u8) => [...u8].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha256 = async (s) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));

async function hashPass(password, saltHex) {
  const salt = Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, key, 256);
  return hex(new Uint8Array(bits));
}

/** The same time whether the strings match or not. */
function sameHex(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const validLogin = (l) => (/^[a-z0-9._-]{3,32}$/.test(l) ? l : fail(400, 'bad_login', 'Login 3-32 belgi: kichik harf, raqam, . _ -'));
const validPass = (p) => (typeof p === 'string' && p.length >= 8 && p.length <= 100 ? p : fail(400, 'bad_password', 'Parol kamida 8 belgi'));

/** An admin's session (Milliy Admin signs in with a staff login of the admin role): the staff row, or null. */
export async function staffAdmin(env, token) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  return env.DB.prepare(
    "SELECT st.* FROM staff_sessions ss JOIN staff st ON st.id = ss.staff_id WHERE ss.token_hash = ? AND ss.expires_at > ? AND st.active = 1 AND st.role = 'admin'",
  ).bind(await sha256(token), now()).first();
}

export async function audit(db, staffId, action, target = '') {
  await db.prepare('INSERT INTO staff_audit (staff_id, action, target, at) VALUES (?, ?, ?, ?)').bind(staffId, action, target, now()).run();
}

// ---------------------------------------------------------------- real time: every active operator's socket object "s<id>"

const stub = (name) => ENV.LIVE.get(ENV.LIVE.idFromName(name));

/** Tells every active staff member's open Support pages `msg` (a chat changed). */
export function liveStaff(db, msg) {
  if (!ENV.LIVE) return;
  const p = (async () => {
    const { results } = await db.prepare('SELECT id FROM staff WHERE active = 1').all();
    await Promise.all(results.map((r) => stub('s' + r.id).send(msg)));
  })().catch((e) => console.log('liveStaff', e && e.message));
  try {
    waitUntil(p);
  } catch {
    // outside a request the promise simply runs
  }
}

/** GET /staff/live?token=: the operator's socket (the hub's person socket, named "s<id>"). */
async function openStaffSocket(env, req, staff) {
  if (!ENV.LIVE) fail(501, 'no_live', 'Live updates are off');
  const h = new Headers(req.headers);
  h.set('X-Me', JSON.stringify({ u: 0, r: 'staff', s: staff.id }));
  return stub('s' + staff.id).fetch(new Request(new URL('/v1/live', req.url).toString(), { headers: h }));
}

// ---------------------------------------------------------------- sign in

async function sessionOf(env, req, url) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('token') || '';
  if (!/^[a-f0-9]{64}$/.test(token)) fail(401, 'unauthorized', 'Kirish kerak');
  const s = await env.DB.prepare(
    'SELECT st.* FROM staff_sessions ss JOIN staff st ON st.id = ss.staff_id WHERE ss.token_hash = ? AND ss.expires_at > ? AND st.active = 1',
  ).bind(await sha256(token), now()).first();
  if (!s) fail(401, 'unauthorized', 'Sessiya tugagan, qaytadan kiring');
  return { staff: s, token };
}

async function login(env, body) {
  const db = env.DB;
  const l = String(body?.login ?? '').trim().toLowerCase();
  const p = String(body?.password ?? '');
  const st = await db.prepare('SELECT * FROM staff WHERE login = ?').bind(l).first();
  const t = now();
  if (st && st.locked_until > t) fail(429, 'locked', 'Ko‘p marta noto‘g‘ri parol: ' + Math.ceil((st.locked_until - t) / 60) + ' daqiqadan keyin urinib ko‘ring');
  // a wrong login takes as long as a wrong password
  const ok = st && st.active && sameHex(await hashPass(p, st.pass_salt), st.pass_hash);
  if (!ok) {
    if (!st) await hashPass(p, '00'.repeat(16));
    else {
      const fails = st.fails + 1;
      await db.prepare('UPDATE staff SET fails = ?, locked_until = ? WHERE id = ?').bind(fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? t + LOCK_S : 0, st.id).run();
    }
    fail(401, 'bad_login', 'Login yoki parol noto‘g‘ri');
  }
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await db.batch([
    db.prepare('INSERT INTO staff_sessions (token_hash, staff_id, created_at, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256(token), st.id, t, t + SESSION_S),
    db.prepare('UPDATE staff SET fails = 0, locked_until = 0, last_login_at = ? WHERE id = ?').bind(t, st.id),
    db.prepare('DELETE FROM staff_sessions WHERE expires_at < ?').bind(t),
  ]);
  await audit(db, st.id, 'login');
  return { token, staff: { id: st.id, login: st.login, name: st.name, role: st.role } };
}

// ---------------------------------------------------------------- a passenger's card

async function userCard(db, id) {
  const u = await db.prepare('SELECT id, phone, name, lang, blocked, wallet, laym, pass_until, created_at FROM users WHERE id = ?').bind(id).first();
  if (!u) fail(404, 'not_found', 'Mijoz topilmadi');
  const [rides, orders, reports, chats, stats] = await Promise.all([
    db.prepare(
      `SELECT b.id, b.status, b.from_text, b.to_text, b.est_fare, b.final_fare, b.discount, b.tip, b.cancel_fee, b.payment_method, b.created_at, b.finished_at,
         b.final_distance_m, b.rating, du.name AS driver, du.phone AS driver_phone, COALESCE(dc.plate, d.plate) AS plate, m.name AS car
       FROM bookings b LEFT JOIN users du ON du.id = b.driver_id LEFT JOIN drivers d ON d.user_id = b.driver_id
       LEFT JOIN driver_classes dc ON dc.user_id = b.driver_id AND dc.car_model_id = b.car_model_id LEFT JOIN car_models m ON m.id = b.car_model_id
       WHERE b.passenger_id = ? ORDER BY b.id DESC LIMIT 50`).bind(id).all(),
    db.prepare(
      `SELECT o.id, o.number, o.status, o.total, o.mode, o.cancel_reason, o.created_at, r.name AS restaurant,
         (SELECT GROUP_CONCAT(i.qty || '× ' || i.name, ', ') FROM eats_order_items i WHERE i.order_id = o.id) AS items
       FROM eats_orders o JOIN eats_restaurants r ON r.id = o.restaurant_id WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 50`).bind(id).all(),
    db.prepare('SELECT id, booking_id, text, status, created_at FROM reports WHERE user_id = ? ORDER BY id DESC LIMIT 30').bind(id).all(),
    db.prepare('SELECT id, status, topic, created_at, updated_at FROM support_chats WHERE user_id = ? ORDER BY id DESC LIMIT 30').bind(id).all(),
    db.prepare("SELECT COUNT(*) AS rides, SUM(CASE WHEN status = 'COMPLETED' THEN COALESCE(final_fare, 0) ELSE 0 END) AS spent FROM bookings WHERE passenger_id = ?").bind(id).first(),
  ]);
  // the same phone may drive and own a business: the operator sees those too (a driver's or an owner's chat opens on them)
  const [driver, business] = await Promise.all([driverCard(db, id).catch(() => null), businessCard(db, id)]);
  return {
    driver,
    business,
    user: { ...u, pass_active: u.pass_until > now() },
    stats,
    rides: rides.results.map((r) => ({ ...r, number: numberOf(r.id) })),
    orders: orders.results,
    reports: reports.results,
    chats: chats.results,
  };
}

/** One ride as its receipt, with the road the car took. */
async function rideDetail(db, id) {
  const b = await db.prepare(
    `SELECT b.*, du.name AS driver, du.phone AS driver_phone, COALESCE(dc.plate, d.plate) AS plate, m.name AS car, pu.name AS passenger, pu.phone AS passenger_phone
     FROM bookings b JOIN users pu ON pu.id = b.passenger_id LEFT JOIN users du ON du.id = b.driver_id LEFT JOIN drivers d ON d.user_id = b.driver_id
     LEFT JOIN driver_classes dc ON dc.user_id = b.driver_id AND dc.car_model_id = b.car_model_id LEFT JOIN car_models m ON m.id = b.car_model_id
     WHERE b.id = ?`).bind(id).first();
  if (!b) fail(404, 'not_found', 'Safar topilmadi');
  return {
    ride: {
      id: b.id, number: numberOf(b.id), status: b.status, passenger_id: b.passenger_id, passenger: b.passenger, passenger_phone: b.passenger_phone,
      driver: b.driver, driver_phone: b.driver_phone, car: b.car, plate: b.plate,
      from: { lat: b.from_lat, lng: b.from_lng, text: b.from_text }, to: b.to_lat != null ? { lat: b.to_lat, lng: b.to_lng, text: b.to_text } : null,
      created_at: b.created_at, accepted_at: b.accepted_at, arrived_at: b.arrived_at, started_at: b.started_at, finished_at: b.finished_at,
      est_fare: b.est_fare, final_fare: b.final_fare, discount: b.discount, tip: b.tip, cancel_fee: b.cancel_fee, laym_used: b.laym_used, payment_method: b.payment_method,
      distance_m: b.final_distance_m ?? b.meter_distance_m, duration_s: b.final_duration_s, wait_s: b.meter_wait_s, surge: b.surge, fare_src: b.fare_src,
      rating: b.rating, rating_comment: b.rating_comment, sos_at: b.sos_at, ridecheck: b.rc_kind ? { kind: b.rc_kind, answer: b.rc_answer } : null,
      track: trackOf(b.track),
    },
  };
}

async function orderDetail(db, id) {
  const o = await db.prepare('SELECT o.*, r.name AS restaurant, r.phone AS restaurant_phone, u.name AS customer, u.phone AS customer_phone FROM eats_orders o JOIN eats_restaurants r ON r.id = o.restaurant_id JOIN users u ON u.id = o.user_id WHERE o.id = ?').bind(id).first();
  if (!o) fail(404, 'not_found', 'Buyurtma topilmadi');
  const { results } = await db.prepare('SELECT name, options, unit_price, qty FROM eats_order_items WHERE order_id = ?').bind(id).all();
  return { order: { ...o, items: results } };
}

/** Phone digits or a name: up to 20 passengers. */
async function findUsers(db, q) {
  const v = String(q ?? '').trim();
  if (v.length < 3) return { users: [] };
  const digits = v.replace(/\D/g, '');
  const { results } = digits.length >= 3
    ? await db.prepare('SELECT id, phone, name, created_at FROM users WHERE phone LIKE ? ORDER BY id DESC LIMIT 20').bind('%' + digits + '%').all()
    : await db.prepare('SELECT id, phone, name, created_at FROM users WHERE name LIKE ? ORDER BY id DESC LIMIT 20').bind('%' + v + '%').all();
  return { users: results };
}

/** Chats older than SUPPORT_KEEP_S go (at most once a day, asked from the chats list). */
async function prune(db) {
  const t = now();
  const last = await db.prepare("SELECT value FROM settings WHERE key = 'support_pruned_at'").first();
  if (last && t - Number(last.value) < 86400) return;
  // the old chats' photos go from R2 first (up to 1000 a day; the rest the next day)
  const { results: pics } = await db.prepare('SELECT m.image FROM support_messages m JOIN support_chats c ON c.id = m.chat_id WHERE c.updated_at < ? AND m.image IS NOT NULL LIMIT 1000').bind(t - SUPPORT_KEEP_S).all();
  if (pics.length && ENV.DOCS) await ENV.DOCS.delete(pics.map((r) => r.image));
  await db.batch([
    db.prepare('DELETE FROM support_messages WHERE chat_id IN (SELECT id FROM support_chats WHERE updated_at < ?)').bind(t - SUPPORT_KEEP_S),
    db.prepare('DELETE FROM support_chats WHERE updated_at < ?').bind(t - SUPPORT_KEEP_S),
    db.prepare("INSERT INTO settings (key, value) VALUES ('support_pruned_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(String(t)),
  ]);
}

// ---------------------------------------------------------------- /staff/api/*

export async function staffRoute(req, env, url) {
  const db = env.DB;
  const p = url.pathname;
  const m = req.method;
  // a photo for a chat: the body is the picture, not JSON (read before anything else reads the body)
  const ph = p.match(/^\/staff\/api\/chats\/(\d+)\/image$/);
  if (ph && m === 'POST') {
    const { staff } = await sessionOf(env, req, url);
    const r = await supportPhotoPut(env, ph[1], req, staff, url.searchParams.get('text'));
    await audit(db, staff.id, 'photo', 'chat:' + ph[1]);
    return json(r);
  }
  const body = m === 'POST' ? await req.json().catch(() => ({})) : null;
  if (p === '/staff/api/login' && m === 'POST') return json(await login(env, body));

  const { staff, token } = await sessionOf(env, req, url);
  const im = p.match(/^\/staff\/api\/images\/(\d+)$/);
  if (im && m === 'GET') return supportPhotoGet(env, im[1]);
  if (p === '/staff/live' && m === 'GET') return openStaffSocket(env, req, staff);
  if (p === '/staff/api/me' && m === 'GET') return json({ staff: { id: staff.id, login: staff.login, name: staff.name, role: staff.role } });
  if (p === '/staff/api/logout' && m === 'POST') {
    await db.prepare('DELETE FROM staff_sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    return json({ ok: true });
  }

  if (p === '/staff/api/chats' && m === 'GET') {
    await prune(db).catch(() => {});
    return json(await adminSupportChats(db));
  }
  const ch = p.match(/^\/staff\/api\/chats\/(\d+)$/);
  if (ch && m === 'GET') return json(await adminSupportChat(db, ch[1]));
  if (ch && m === 'POST') {
    // the operator's own name on the answer
    const r = await adminSupportReply(env, ch[1], body?.close ? { close: true } : { text: body?.text, name: staff.name, staff_id: staff.id });
    await audit(db, staff.id, body?.close ? 'close' : 'reply', 'chat:' + ch[1]);
    return json(r);
  }
  // safety alerts (src/safety.js): SOS and RideCheck left unanswered
  if (p === '/staff/api/alerts' && m === 'GET') return json(await alertsList(db));
  const al = p.match(/^\/staff\/api\/alerts\/(\d+)$/);
  if (al && m === 'GET') {
    await audit(db, staff.id, 'view_alert', 'alert:' + al[1]);
    return json(await alertOne(db, al[1], url.origin));
  }
  if (al && m === 'POST') {
    const r = await alertAct(db, staff, al[1], body);
    await audit(db, staff.id, body?.take ? 'take_alert' : 'resolve_alert', 'alert:' + al[1]);
    return json(r);
  }
  // a lost item: ask the driver again
  const lr = p.match(/^\/staff\/api\/lost\/(\d+)\/remind$/);
  if (lr && m === 'POST') {
    await audit(db, staff.id, 'remind_driver', 'lost:' + lr[1]);
    return json(await lostRemind(env, lr[1]));
  }
  if (p === '/staff/api/users' && m === 'GET') {
    const q = url.searchParams.get('q');
    await audit(db, staff.id, 'search', String(q ?? '').slice(0, 40));
    return json(await findUsers(db, q));
  }
  const us = p.match(/^\/staff\/api\/users\/(\d+)$/);
  if (us && m === 'GET') {
    await audit(db, staff.id, 'view_user', 'user:' + us[1]);
    return json(await userCard(db, Number(us[1])));
  }
  const rd = p.match(/^\/staff\/api\/rides\/(\d+)$/);
  if (rd && m === 'GET') {
    await audit(db, staff.id, 'view_ride', 'ride:' + rd[1]);
    return json(await rideDetail(db, Number(rd[1])));
  }
  const od = p.match(/^\/staff\/api\/orders\/(\d+)$/);
  if (od && m === 'GET') {
    await audit(db, staff.id, 'view_order', 'order:' + od[1]);
    return json(await orderDetail(db, Number(od[1])));
  }
  fail(404, 'not_found', 'Topilmadi');
}

// ---------------------------------------------------------------- the admin's side (/admin/api/staff, ADMIN_PASSWORD)

export async function adminStaff(env, m, id, body) {
  const db = env.DB;
  if (m === 'GET' && !id) {
    const { results } = await db.prepare('SELECT id, login, name, role, active, created_at, last_login_at FROM staff ORDER BY active DESC, id').all();
    return { staff: results };
  }
  if (m === 'GET' && id === 'audit') {
    const { results } = await db.prepare('SELECT a.id, a.action, a.target, a.at, s.login, s.name FROM staff_audit a JOIN staff s ON s.id = a.staff_id ORDER BY a.id DESC LIMIT 200').all();
    return { audit: results };
  }
  if (m === 'POST' && !id) {
    const login = validLogin(String(body?.login ?? '').trim().toLowerCase());
    const name = String(body?.name ?? '').trim().slice(0, 40);
    if (name.length < 2) fail(400, 'bad_name', 'Ism kerak');
    const role = body?.role === 'admin' ? 'admin' : 'support';
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await hashPass(validPass(body?.password), salt);
    const r = await db.prepare('INSERT INTO staff (login, name, role, pass_hash, pass_salt, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(login) DO NOTHING').bind(login, name, role, hash, salt, now()).run();
    if (r.meta.changes !== 1) fail(409, 'taken', 'Bu login band');
    return { id: r.meta.last_row_id };
  }
  if (m === 'POST' && id) {
    const st = await db.prepare('SELECT id FROM staff WHERE id = ?').bind(Number(id)).first();
    if (!st) fail(404, 'not_found', 'Xodim topilmadi');
    if (body?.active !== undefined) {
      await db.prepare('UPDATE staff SET active = ? WHERE id = ?').bind(body.active ? 1 : 0, st.id).run();
      // switched off: out at once
      if (!body.active) await db.prepare('DELETE FROM staff_sessions WHERE staff_id = ?').bind(st.id).run();
    }
    if (body?.password !== undefined) {
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      await db.prepare('UPDATE staff SET pass_hash = ?, pass_salt = ?, fails = 0, locked_until = 0 WHERE id = ?').bind(await hashPass(validPass(body.password), salt), salt, st.id).run();
      await db.prepare('DELETE FROM staff_sessions WHERE staff_id = ?').bind(st.id).run();
    }
    if (body?.name !== undefined) await db.prepare('UPDATE staff SET name = ? WHERE id = ?').bind(String(body.name).trim().slice(0, 40), st.id).run();
    if (body?.role !== undefined) await db.prepare('UPDATE staff SET role = ? WHERE id = ?').bind(body.role === 'admin' ? 'admin' : 'support', st.id).run();
    return { ok: true };
  }
  fail(404, 'not_found', 'Topilmadi');
}
