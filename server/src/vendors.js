// Vendors paying a monthly subscription to be listed: the wedding halls (listing, free days, bookings with the hall confirming them) and,
// later, the pharmacies. A hall is listed while its subscription runs; its taken days are the ones it set itself and those of bookings that
// are pending (held for 24 hours) or confirmed.
import { notify } from './inbox.js';
import { LISTED_UNTIL, renewBiz } from './bizsub.js';
import { live } from './live.js';
import { push } from './push.js';
import { fail, loadSettings, normPhone, now } from './lib.js';
import { sendSms } from './route.js';

const SUB_S = 30 * 86400;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const HOLD_S = 24 * 3600;
const MAX_DAYS = 14;
const WINDOW_DAYS = 400;

export const toUtc = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const fmt = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Every day from `from` to `to`, both included. */
const MONTHS_UZ = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
/** "12-dekabr" for 2026-12-12. */
export const dayUz = (day) => Number(day.slice(8, 10)) + '-' + MONTHS_UZ[Number(day.slice(5, 7)) - 1];
/** "12-dekabr", "12–14-dekabr" in one month, "30-dekabr – 2-yanvar" across two. */
export function dayRange(from, to) {
  if (!to || to === from) return dayUz(from);
  if (from.slice(0, 7) === to.slice(0, 7)) return Number(from.slice(8, 10)) + '–' + dayUz(to);
  return dayUz(from) + ' – ' + dayUz(to);
}

export function daysBetween(from, to) {
  const out = [];
  for (let t = toUtc(from); t <= toUtc(to) && out.length <= 400; t += 86400000) out.push(fmt(t));
  return out;
}
export const today = () => fmt(Date.now() + 5 * 3600 * 1000);   // Tashkent, UTC+5

/** Pending bookings nobody answered in 24 hours expire (done whenever somebody looks). */
export async function expire(db) {
  await db.prepare("UPDATE hall_bookings SET status = 'expired', updated_at = ? WHERE status = 'pending' AND created_at < ?").bind(now(), now() - HOLD_S).run();
}

/** Owners whose month ran out are renewed from their wallet (Milliy Biznes: one subscription for all an owner's places, bizsub.js). */
export const renewDue = (db, ownerId = null) => renewBiz(db, ownerId);

// ---------------------------------------------------------------- pictures
export const vphotoUrl = (id) => `/vphoto/${id}`;

/** The pictures of these vendors, cover first: vendor id -> [{id, url}]. */
export async function photoMap(db, ids) {
  const out = new Map(ids.map((id) => [id, []]));
  if (!ids.length) return out;
  const { results } = await db.prepare(`SELECT id, vendor_id FROM vendor_photos WHERE vendor_id IN (${ids.map(() => '?').join(', ')}) ORDER BY sort, id`).bind(...ids).all();
  for (const r of results) out.get(r.vendor_id)?.push({ id: r.id, url: vphotoUrl(r.id) });
  return out;
}

export async function vphotoGet(env, id) {
  const r = await env.DB.prepare('SELECT mime, data FROM vendor_photos WHERE id = ?').bind(id).first();
  if (!r) fail(404, 'not_found', 'Rasm yo‘q');
  const bin = atob(r.data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return new Response(out, { headers: { 'Content-Type': r.mime, 'Cache-Control': 'public, max-age=604800, immutable' } });
}

const parseList = (s) => {
  try {
    const a = JSON.parse(s || '[]');
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
};

const hallView = (v, busy, photos) => ({
  id: v.id, name: v.name, region: v.region ?? 'Toshkent shahri', district: v.district, address: v.address, landmark: v.landmark ?? '', capacity: v.capacity, price: v.price, hours: v.hours,
  phone: v.phone, phone2: v.phone2 ?? '', about: v.about, services: parseList(v.services),
  top: !!v.top, tint: v.tint, lat: v.lat, lng: v.lng, photos: photos.map((p) => p.url), busy,
});

/** A studio as the passenger sees it: a hall's card with what it does and its price list. */
const studioView = (v, busy, photos) => ({
  ...hallView(v, busy, photos), category: v.category, subcat: v.subcat, subcats: String(v.subcat ?? '').split(',').filter(Boolean), price_list: parseList(v.price_list),
});

/** The halls that are listed (subscription running), each with its taken days; the premium ones first. */
export async function listHalls(env) {
  const db = env.DB;
  await expire(db);
  await renewDue(db);
  return listed(db, 'hall');
}

/** The studios that are listed (photo and video, wedding services), with their taken days and price lists; the premium ones first. */
export async function listStudios(env) {
  const db = env.DB;
  await expire(db);
  await renewDue(db);
  return listed(db, 'studio');
}

async function listed(db, section) {
  const { results: halls } = await db.prepare(`SELECT * FROM vendors WHERE kind = 'hall' AND section = ? AND enabled = 1 AND review = 'approved' AND ${LISTED_UNTIL} > ? ORDER BY top DESC, id`).bind(section, now()).all();
  if (!halls.length) return [];
  const from = today();
  const until = fmt(toUtc(from) + WINDOW_DAYS * 86400000);
  const [own, held, photos] = await Promise.all([
    db.prepare('SELECT vendor_id, day FROM vendor_busy WHERE day >= ? AND day <= ?').bind(from, until).all(),
    db.prepare("SELECT vendor_id, from_day, to_day FROM hall_bookings WHERE status IN ('pending', 'confirmed') AND to_day >= ?").bind(from).all(),
    photoMap(db, halls.map((h) => h.id)),
  ]);
  const busy = new Map(halls.map((h) => [h.id, new Set()]));
  for (const r of own.results) busy.get(r.vendor_id)?.add(r.day);
  for (const r of held.results) for (const d of daysBetween(r.from_day, r.to_day)) busy.get(r.vendor_id)?.add(d);
  return halls.map((h) => (section === 'studio' ? studioView : hallView)(h, [...busy.get(h.id)].sort(), photos.get(h.id)));
}

export const bookingView = (b, v) => ({
  id: b.id, number: (v?.section === 'studio' ? 'S' : 'H') + (1000 + b.id), hall_id: b.vendor_id, hall: v?.name ?? '', section: v?.section ?? 'hall', item: b.item ?? '',
  from: b.from_day, to: b.to_day, guests: b.guests, note: b.note, status: b.status, price: v?.price ?? 0, created_at: b.created_at,
});

export async function createHallBooking(env, user, body) {
  const db = env.DB;
  await expire(db);
  const from = String(body.from ?? ''), to = String(body.to ?? body.from ?? '');
  if (!DAY.test(from) || !DAY.test(to) || to < from) fail(400, 'bad_days', 'Kunlar noto‘g‘ri');
  if (from <= today()) fail(400, 'bad_days', 'Kamida ertangi kunni tanlang');
  const days = daysBetween(from, to);
  if (days.length > MAX_DAYS) fail(400, 'bad_days', `Ko‘pi bilan ${MAX_DAYS} kun`);
  const v = await db.prepare(`SELECT * FROM vendors WHERE id = ? AND kind = 'hall' AND enabled = 1 AND review = 'approved' AND ${LISTED_UNTIL} > ?`).bind(Number(body.hall_id), now()).first();
  if (!v) fail(404, 'not_found', 'To‘yxona topilmadi');
  const studio = v.section === 'studio';
  // a studio is booked for one day, for one of its services; a hall for its days and its guests
  if (studio && to !== from) fail(400, 'bad_days', 'Bitta kunni tanlang');
  let item = '';
  if (studio) {
    const items = parseList(v.price_list).map((x) => String(x?.name ?? ''));
    item = String(body.item ?? '').trim().slice(0, 60);
    if (items.length && !items.includes(item)) fail(400, 'bad_item', 'Xizmatni tanlang');
  }
  const guests = studio ? Math.max(0, Math.round(Number(body.guests) || 0)) : Math.round(Number(body.guests));
  if (!studio && (!(guests >= 1) || (v.capacity && guests > v.capacity))) fail(400, 'bad_guests', 'Mehmonlar soni noto‘g‘ri' + (v.capacity ? ` (ko‘pi bilan ${v.capacity})` : ''));
  const open = await db.prepare("SELECT COUNT(*) AS n FROM hall_bookings WHERE user_id = ? AND status = 'pending'").bind(user.id).first();
  if (open.n >= 5) fail(409, 'too_many', 'Kutilayotgan bronlar juda ko‘p');
  // the days must be free: not taken by the hall, not held or confirmed for somebody else
  const taken = await db.prepare('SELECT COUNT(*) AS n FROM vendor_busy WHERE vendor_id = ? AND day >= ? AND day <= ?').bind(v.id, from, to).first();
  const clash = await db.prepare("SELECT COUNT(*) AS n FROM hall_bookings WHERE vendor_id = ? AND status IN ('pending', 'confirmed') AND from_day <= ? AND to_day >= ?").bind(v.id, to, from).first();
  if (taken.n || clash.n) fail(409, 'days_taken', 'Bu kunlar band');
  const t = now();
  const res = await db.prepare('INSERT INTO hall_bookings (vendor_id, user_id, from_day, to_day, guests, note, item, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(v.id, user.id, from, to, guests, String(body.note ?? '').trim().slice(0, 300), item, t, t).run();
  const b = await db.prepare('SELECT * FROM hall_bookings WHERE id = ?').bind(res.meta.last_row_id).first();
  const number = (studio ? 'S' : 'H') + (1000 + b.id);
  if (studio) await notify(db, user.id, 'hall', 'Studio broni yuborildi', `${v.name} · ${from}${item ? ' · ' + item : ''}. Tasdiqlashini kuting (24 soat).`);
  else await notify(db, user.id, 'hall', 'To‘yxona broni yuborildi', `${v.name} · ${from}${to !== from ? ' – ' + to : ''}. To‘yxona tasdiqlashini kuting (24 soat).`);
  // Milliy Biznes on the screen hears it at once over the live hub (the push is for a phone in the pocket)
  live([v.owner_id], { t: 'hall_new', id: b.id, number });
  push(v.owner_id, 'biznes', 'Yangi bron ' + number, `${v.name} · ${from}${to !== from ? ' – ' + to : ''}${item ? ' · ' + item : ''}${studio ? '' : ' · ' + guests + ' mehmon'}`, { type: 'booking', id: b.id }, 'booking');
  // the hall hears of it by SMS (it can also see it in the admin panel / its cabinet)
  // the place hears of it by SMS too (only told: the owner answers in Milliy Biznes), the days written out: "12-dekabr", "12–14-dekabr"
  if (v.phone) {
    const days = dayRange(from, to);
    const text = studio ? `Milliy: yangi bron ${number}. ${v.name}, ${days}${item ? ', ' + item : ''}.` : `Milliy: yangi bron ${number}. ${v.name}, ${days}, ${guests} mehmon.`;
    await sendSms(env, v.phone, text).catch(() => false);
  }
  return bookingView(b, v);
}

export async function myHallBookings(env, user) {
  const db = env.DB;
  await expire(db);
  const { results } = await db.prepare('SELECT b.*, v.name AS vname, v.price AS vprice, v.section AS vsection FROM hall_bookings b JOIN vendors v ON v.id = b.vendor_id WHERE b.user_id = ? ORDER BY b.id DESC LIMIT 50').bind(user.id).all();
  return results.map((b) => bookingView(b, { name: b.vname, price: b.vprice, section: b.vsection }));
}

export async function cancelHallBooking(env, user, id) {
  const r = await env.DB.prepare("UPDATE hall_bookings SET status = 'cancelled', updated_at = ? WHERE id = ? AND user_id = ? AND status IN ('pending', 'confirmed')").bind(now(), id, user.id).run();
  if (r.meta.changes !== 1) fail(409, 'cannot_cancel', 'Bu bronni bekor qilib bo‘lmaydi');
  return { ok: true };
}

// ---------------------------------------------------------------- admin
const int = (v, d = 0) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);

export async function adminVendors(db) {
  const { results } = await db.prepare('SELECT * FROM vendors ORDER BY kind, id').all();
  const busy = await db.prepare('SELECT vendor_id, COUNT(*) AS n FROM vendor_busy GROUP BY vendor_id').all();
  const n = new Map(busy.results.map((r) => [r.vendor_id, r.n]));
  return results.map((v) => ({ ...v, busy_days: n.get(v.id) ?? 0 }));
}

export async function adminHallBookings(db) {
  await expire(db);
  const { results } = await db.prepare('SELECT b.*, v.name AS vname, u.phone AS uphone FROM hall_bookings b JOIN vendors v ON v.id = b.vendor_id JOIN users u ON u.id = b.user_id ORDER BY (b.status = \'pending\') DESC, b.id DESC LIMIT 60').all();
  return results.map((b) => ({ ...bookingView(b, { name: b.vname }), phone: b.uphone }));
}

export async function adminSaveVendor(db, id, body) {
  const kind = ['hall', 'pharmacy'].includes(body.kind) ? body.kind : 'hall';
  const name = String(body.name ?? '').trim().slice(0, 80);
  if (name.length < 2) fail(400, 'bad_name', 'Nom kerak');
  const vals = [kind, name, String(body.district ?? '').slice(0, 60), String(body.address ?? '').slice(0, 160), normPhone(body.phone) || String(body.phone ?? '').slice(0, 20), String(body.about ?? '').slice(0, 800), int(body.price), int(body.capacity), String(body.hours ?? '').slice(0, 40), body.lat === '' || body.lat == null ? null : Number(body.lat), body.lng === '' || body.lng == null ? null : Number(body.lng), body.top ? 1 : 0, String(body.tint || '#D9E8A8').slice(0, 9), int(body.sub_until), body.enabled === 0 || body.enabled === false ? 0 : 1];
  if (id == null) {
    const r = await db.prepare('INSERT INTO vendors (kind, name, district, address, phone, about, price, capacity, hours, lat, lng, top, tint, sub_until, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(...vals, now()).run();
    return { id: r.meta.last_row_id };
  }
  const r = await db.prepare('UPDATE vendors SET kind = ?, name = ?, district = ?, address = ?, phone = ?, about = ?, price = ?, capacity = ?, hours = ?, lat = ?, lng = ?, top = ?, tint = ?, sub_until = ?, enabled = ? WHERE id = ?').bind(...vals, id).run();
  if (r.meta.changes !== 1) fail(404, 'not_found', 'Topilmadi');
  return { id };
}

/** The hall (or the admin for it) answers a booking: confirmed days are held for good; the passenger is told. */
export async function adminAnswer(db, id, status) {
  if (!['confirmed', 'rejected'].includes(status)) fail(400, 'bad_status', 'confirmed yoki rejected');
  const b = await db.prepare('SELECT b.*, v.name AS vname FROM hall_bookings b JOIN vendors v ON v.id = b.vendor_id WHERE b.id = ?').bind(id).first();
  if (!b) fail(404, 'not_found', 'Topilmadi');
  if (b.status !== 'pending') fail(409, 'not_pending', 'Bron allaqachon javob olgan');
  await db.prepare('UPDATE hall_bookings SET status = ?, updated_at = ? WHERE id = ?').bind(status, now(), id).run();
  const days = `${b.from_day}${b.to_day !== b.from_day ? ' – ' + b.to_day : ''}`;
  await notify(db, b.user_id, 'hall', status === 'confirmed' ? 'To‘yxona broni tasdiqlandi' : 'To‘yxona broni rad etildi', `${b.vname} · ${days}`);
  return { ok: true };
}

export async function adminBusy(db, vendorId, days, on) {
  const list = (Array.isArray(days) ? days : [days]).map(String).filter((d) => DAY.test(d)).slice(0, 400);
  if (!list.length) fail(400, 'bad_days', 'Kunlar kerak');
  for (const d of list) {
    if (on) await db.prepare('INSERT OR IGNORE INTO vendor_busy (vendor_id, day) VALUES (?, ?)').bind(vendorId, d).run();
    else await db.prepare('DELETE FROM vendor_busy WHERE vendor_id = ? AND day = ?').bind(vendorId, d).run();
  }
  return { ok: true, days: list.length };
}
