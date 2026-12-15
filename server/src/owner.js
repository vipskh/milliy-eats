// The hall owner's app (/v1/owner/*, role "owner"): his halls and studios (data, pictures, taken days), the bookings of them, his wallet,
// and his one Milliy Biznes subscription for all of them (bizsub.js), taken from the wallet when it runs out.
import { HALL_SERVICES, REGIONS, STUDIO_CATS, fail, loadSettings, normPhone, now, validPoint } from './lib.js';
import { walletView } from './money.js';
import { bizTrial, bizUntil, bizView } from './bizsub.js';
import { adminAnswer, adminBusy, bookingView, expire, photoMap, renewDue, today } from './vendors.js';

// as many places as he likes on one subscription (the cap only stops a runaway app)
const MAX_HALLS = 500, MAX_PHOTOS = 10, MAX_PHOTO = 800 * 1024, MAX_OWN_SERVICES = 10, MAX_PRICES = 20;
const TINTS = ['#D9E8A8', '#CFE0F2', '#F2D9D2', '#E5D9F2', '#F2EBC9', '#D2F2E4'];

const str = (v, n) => String(v ?? '').trim().slice(0, n);
const int = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : NaN);
const list = (s) => {
  try {
    const a = JSON.parse(s || '[]');
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
};

/** A hall as its owner sees it: everything he entered, its pictures, and where it stands (listed while his subscription runs). */
const ownView = (v, photos, pending, until) => ({
  id: v.id, name: v.name, region: v.region, district: v.district, address: v.address, landmark: v.landmark, lat: v.lat, lng: v.lng, phone: v.phone, phone2: v.phone2,
  capacity: v.capacity, price: v.price, hours: v.hours, about: v.about, services: list(v.services),
  section: v.section ?? 'hall', category: v.category ?? '', subcat: v.subcat ?? '', subcats: String(v.subcat ?? '').split(',').filter(Boolean), price_list: list(v.price_list),
  photos, enabled: !!v.enabled, sub_until: until, sub_seconds_left: Math.max(0, until - now()),
  // the admin checks a new place first (migration 0051): pending, or sent back with the reason
  status: v.review === 'pending' ? 'pending' : v.review === 'rejected' ? 'rejected' : !v.enabled ? 'hidden' : until > now() ? 'active' : 'unpaid',
  review: v.review ?? 'approved',
  review_note: v.review_note ?? '',
  pending,
});

async function myHall(db, user, id) {
  const v = await db.prepare("SELECT * FROM vendors WHERE id = ? AND owner_id = ? AND kind = 'hall'").bind(id, user.id).first();
  if (!v) fail(404, 'not_found', 'Zal topilmadi');
  return v;
}

async function hallsOf(db, user) {
  const { results } = await db.prepare("SELECT * FROM vendors WHERE owner_id = ? AND kind = 'hall' ORDER BY id").bind(user.id).all();
  const [photos, pend] = await Promise.all([
    photoMap(db, results.map((v) => v.id)),
    db.prepare("SELECT b.vendor_id, COUNT(*) AS n FROM hall_bookings b JOIN vendors v ON v.id = b.vendor_id WHERE v.owner_id = ? AND b.status = 'pending' GROUP BY b.vendor_id").bind(user.id).all(),
  ]);
  const n = new Map(pend.results.map((r) => [r.vendor_id, r.n]));
  const until = await bizUntil(db, user.id);
  return results.map((v) => ownView(v, photos.get(v.id), n.get(v.id) ?? 0, until));
}

/** Everything the app opens with: the owner, his wallet, the price of a subscription, his halls. */
export async function ownerMe(env, user) {
  const db = env.DB;
  await expire(db);
  await renewDue(db, user.id);
  const s = await loadSettings(db);
  const u = await db.prepare('SELECT wallet FROM users WHERE id = ?').bind(user.id).first();
  return {
    user: { id: user.id, phone: user.phone, name: user.name, lang: user.lang },
    wallet: u?.wallet ?? 0,
    // Milliy Biznes: one month for all his places
    sub: await bizView(db, user.id, s),
    // what an app not updated yet reads (one price for a hall and a studio now)
    sub_price: s.biz_sub_price,
    trial_days: s.biz_trial_days,
    studio_sub_price: s.biz_sub_price,
    studio_trial_days: s.biz_trial_days,
    studio_cats: STUDIO_CATS,
    regions: REGIONS,
    services: HALL_SERVICES,
    halls: await hallsOf(db, user),
  };
}

/** A new hall (listed at once, free for the trial days) or a change to one of the owner's halls; a change may name only some fields. */
export async function saveHall(env, user, id, body) {
  const db = env.DB;
  const old = id == null ? null : await myHall(db, user, id);
  const cur = old ? { ...old, services: list(old.services), price_list: list(old.price_list) } : {};
  const b = { ...cur, ...body };
  // the section is chosen when the place is made and stays
  const studio = (old ? old.section : body.section) === 'studio';
  let category = '', subcat = '', prices = [];
  if (studio) {
    const cat = STUDIO_CATS.find((x) => x.id === b.category);
    if (!cat) fail(400, 'bad_category', 'Yo‘nalishni tanlang');
    // one or more of the group's kinds (["photographer", "videographer"]); kept as "photographer,videographer"
    const given = (Array.isArray(b.subcats) ? b.subcats : String(b.subcat ?? '').split(',')).map((x) => String(x).trim()).filter((x, i, a) => x && a.indexOf(x) === i);
    if (!given.length || !given.every((x) => cat.subs.some((y) => y.id === x))) fail(400, 'bad_subcat', 'Xizmat turini tanlang');
    category = cat.id;
    subcat = given.join(',');
    prices = (Array.isArray(b.price_list) ? b.price_list : [])
      .map((x) => ({ name: str(x?.name, 60), price: int(x?.price) }))
      .filter((x, i, a) => x.name.length >= 2 && x.price >= 0 && x.price <= 10000000000 && a.findIndex((y) => y.name === x.name) === i)
      .slice(0, MAX_PRICES);
    if (!prices.length) fail(400, 'bad_prices', 'Kamida bitta xizmat va narxini yozing');
  }
  const name = str(b.name, 80);
  if (name.length < 2) fail(400, 'bad_name', 'Zal nomini yozing');
  const region = REGIONS.find((r) => r.name === b.region);
  if (!region) fail(400, 'bad_region', 'Viloyatni tanlang');
  if (!region.places.includes(b.district)) fail(400, 'bad_district', 'Tumanni tanlang');
  const phone = normPhone(b.phone);
  if (!phone) fail(400, 'bad_phone', 'Telefon raqami noto‘g‘ri');
  const phone2 = b.phone2 ? normPhone(b.phone2) : '';
  if (phone2 === null) fail(400, 'bad_phone', 'Ikkinchi telefon raqami noto‘g‘ri');
  const capacity = studio ? 0 : int(b.capacity);
  if (!studio && !(capacity >= 1 && capacity <= 10000)) fail(400, 'bad_capacity', 'Sig‘imni yozing');
  const price = studio ? Math.min(...prices.map((x) => x.price)) : int(b.price);
  if (!(price >= 0 && price <= 10000000000)) fail(400, 'bad_price', 'Narxni yozing');
  const point = b.lat == null || b.lat === '' ? null : { lat: Number(b.lat), lng: Number(b.lng) };
  if (point && !validPoint(point)) fail(400, 'bad_point', 'Joylashuv noto‘g‘ri');
  const ids = HALL_SERVICES.map((x) => x.id);
  // the listed ones by id, and up to ten of the owner's own words ("Karnay-surnay")
  const given = (Array.isArray(b.services) ? b.services : []).map((x) => str(x, 40)).filter((x, i, a) => x.length >= 2 && a.indexOf(x) === i);
  const services = [...given.filter((x) => ids.includes(x)), ...given.filter((x) => !ids.includes(x)).slice(0, MAX_OWN_SERVICES)];
  const vals = [name, region.name, b.district, str(b.address, 160), str(b.landmark, 120), point?.lat ?? null, point?.lng ?? null, phone, phone2, capacity, price, str(b.hours, 40), str(b.about, 800), JSON.stringify(studio ? [] : services), category, subcat, JSON.stringify(prices)];
  const cols = 'name, region, district, address, landmark, lat, lng, phone, phone2, capacity, price, hours, about, services, category, subcat, price_list';
  if (!old) {
    const n = await db.prepare('SELECT COUNT(*) AS n FROM vendors WHERE owner_id = ?').bind(user.id).first();
    if (n.n >= MAX_HALLS) fail(409, 'too_many', 'Zallar juda ko‘p');
    // listed at once while his subscription runs; his first place starts the free days (once)
    await bizTrial(db, user.id);
    // pending until the admin approves it (customers do not see it before)
    const r = await db.prepare(`INSERT INTO vendors (kind, section, owner_id, ${cols}, tint, sub_until, enabled, review, created_at) VALUES ('hall', ?, ?, ${vals.map(() => '?').join(', ')}, ?, 0, 1, 'pending', ?)`)
      .bind(studio ? 'studio' : 'hall', user.id, ...vals, TINTS[n.n % TINTS.length], now()).run();
    return (await hallsOf(db, user)).find((h) => h.id === r.meta.last_row_id);
  }
  const enabled = b.enabled === undefined ? old.enabled : b.enabled === false || b.enabled === 0 ? 0 : 1;
  // a place sent back goes to the admin again once the owner has changed it
  await db.prepare(`UPDATE vendors SET ${cols.split(', ').map((c) => c + ' = ?').join(', ')}, enabled = ?, review = CASE WHEN review = 'rejected' THEN 'pending' ELSE review END WHERE id = ? AND owner_id = ?`).bind(...vals, enabled, id, user.id).run();
  // a hall shown again whose subscription ran out is paid for now, if the wallet allows
  if (enabled && !old.enabled) await renewDue(db, user.id);
  return (await hallsOf(db, user)).find((h) => h.id === id);
}

/** A hall with no bookings is deleted; one with bookings is only hidden (the bookings keep their hall). */
export async function deleteHall(env, user, id) {
  const db = env.DB;
  await myHall(db, user, id);
  const used = await db.prepare('SELECT COUNT(*) AS n FROM hall_bookings WHERE vendor_id = ?').bind(id).first();
  if (used.n) {
    await db.prepare('UPDATE vendors SET enabled = 0 WHERE id = ?').bind(id).run();
    return { ok: true, hidden: true };
  }
  await db.batch([db.prepare('DELETE FROM vendor_photos WHERE vendor_id = ?').bind(id), db.prepare('DELETE FROM vendor_busy WHERE vendor_id = ?').bind(id), db.prepare('DELETE FROM vendors WHERE id = ?').bind(id)]);
  return { ok: true };
}

// ---------------------------------------------------------------- pictures
const b64 = (buf) => {
  let s = '';
  const a = new Uint8Array(buf);
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(s);
};

export async function photoAdd(env, user, id, req) {
  const db = env.DB;
  await myHall(db, user, id);
  const mime = (req.headers.get('Content-Type') || '').split(';')[0].trim();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) fail(400, 'bad_type', 'Rasm jpeg, png yoki webp bo‘lsin');
  const buf = await req.arrayBuffer();
  if (buf.byteLength < 100) fail(400, 'empty', 'Rasm bo‘sh');
  if (buf.byteLength > MAX_PHOTO) fail(413, 'too_big', 'Rasm 800 KB dan kichik bo‘lsin');
  const n = await db.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(sort), -1) AS top FROM vendor_photos WHERE vendor_id = ?').bind(id).first();
  if (n.n >= MAX_PHOTOS) fail(409, 'too_many', `Ko‘pi bilan ${MAX_PHOTOS} ta rasm`);
  await db.prepare('INSERT INTO vendor_photos (vendor_id, mime, data, sort, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, mime, b64(buf), n.top + 1, now()).run();
  return { photos: (await photoMap(db, [id])).get(id) };
}

export async function photoDelete(env, user, id, photoId) {
  const db = env.DB;
  await myHall(db, user, id);
  await db.prepare('DELETE FROM vendor_photos WHERE id = ? AND vendor_id = ?').bind(photoId, id).run();
  return { photos: (await photoMap(db, [id])).get(id) };
}

/** The pictures in a new order (the first is the cover). */
export async function photoOrder(env, user, id, ids) {
  const db = env.DB;
  await myHall(db, user, id);
  const order = (Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger).slice(0, MAX_PHOTOS);
  if (order.length) await db.batch(order.map((pid, i) => db.prepare('UPDATE vendor_photos SET sort = ? WHERE id = ? AND vendor_id = ?').bind(i, pid, id)));
  return { photos: (await photoMap(db, [id])).get(id) };
}

// ---------------------------------------------------------------- days and bookings
/** The hall's calendar from today: the days the owner took, and the days of bookings (pending ones are held for 24 hours). */
export async function hallDays(env, user, id) {
  const db = env.DB;
  await myHall(db, user, id);
  await expire(db);
  const from = today();
  const [own, booked] = await Promise.all([
    db.prepare('SELECT day FROM vendor_busy WHERE vendor_id = ? AND day >= ? ORDER BY day').bind(id, from).all(),
    db.prepare("SELECT id, from_day, to_day, status FROM hall_bookings WHERE vendor_id = ? AND status IN ('pending', 'confirmed') AND to_day >= ? ORDER BY from_day").bind(id, from).all(),
  ]);
  return { own: own.results.map((r) => r.day), booked: booked.results.map((r) => ({ id: r.id, from: r.from_day, to: r.to_day, status: r.status })) };
}

export async function hallBusy(env, user, id, days, on) {
  await myHall(env.DB, user, id);
  await adminBusy(env.DB, id, days, on);
  return hallDays(env, user, id);
}

/** The bookings of all the owner's halls, the ones waiting for an answer first; with the client's name and phone. */
export async function ownerBookings(env, user) {
  const db = env.DB;
  await expire(db);
  const { results } = await db.prepare(
    "SELECT b.*, v.name AS vname, v.price AS vprice, v.section AS vsection, u.phone AS uphone, u.name AS uname FROM hall_bookings b JOIN vendors v ON v.id = b.vendor_id JOIN users u ON u.id = b.user_id WHERE v.owner_id = ? ORDER BY (b.status = 'pending') DESC, b.from_day DESC, b.id DESC LIMIT 100",
  ).bind(user.id).all();
  return results.map((b) => ({ ...bookingView(b, { name: b.vname, price: b.vprice, section: b.vsection }), client_phone: b.uphone, client_name: b.uname || '' }));
}

export async function ownerAnswer(env, user, id, status) {
  const db = env.DB;
  await expire(db);
  const b = await db.prepare('SELECT v.owner_id FROM hall_bookings b JOIN vendors v ON v.id = b.vendor_id WHERE b.id = ?').bind(id).first();
  if (!b || b.owner_id !== user.id) fail(404, 'not_found', 'Bron topilmadi');
  return adminAnswer(db, id, status);
}

export async function ownerWallet(env, user) {
  return walletView(env, user);
}
