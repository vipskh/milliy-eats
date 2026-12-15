// Eats: restaurants and food delivery for the passenger's phone (the tables are in migrations/0041_eats.sql).
// Prices are always worked out here: the app sends what was chosen (item ids, option ids, a promo code, the point), never an amount.
import { cancelCourierTrip, dispatchCourier } from './eats-courier.js';
import { fail, haversine, json, loadSettings, now, validPoint } from './lib.js';
import { restChanged } from './eats-live.js';
import { eatsSubOk, SUB_OK_SQL } from './eatssub.js';
import { live, watchTimer } from './live.js';
import { push } from './push.js';

const TASHKENT_OFFSET_S = 5 * 3600;
const OPEN_STATUSES = ['PLACED', 'ACCEPTED', 'READY', 'ASSIGNED', 'PICKED'];
const MAX_OPEN_ORDERS = 3;
const MAX_LINES = 30;
const SORTS = ['recommended', 'rating', 'time', 'distance', 'fee'];

// ---------------------------------------------------------------- settings (the admin's `settings` table; these keys have defaults)
export async function eatsSettings(db) {
  const base = await loadSettings(db);
  const { results } = await db.prepare("SELECT key, value FROM settings WHERE key LIKE 'eats_%'").all();
  const s = Object.fromEntries(results.map((r) => [r.key, r.value]));
  const num = (k, d, min = 0) => (s[k] === undefined ? d : Math.max(min, Number(s[k]) || 0));
  return {
    round_to: base.round_to,
    eats_subs: base.eats_subs,
    delivery_base: num('eats_delivery_base', 6000),          // so'm, for the first included_km
    delivery_included_km: num('eats_delivery_included_km', 1),
    delivery_per_km: num('eats_delivery_per_km', 1500),      // so'm for each km after that
    delivery_max: num('eats_delivery_max', 30000),
    road_factor: Math.max(1, num('eats_road_factor', 1.3)),  // the straight line x this = the road
    max_km: num('eats_max_km', 15, 1),
    service_fee: num('eats_service_fee', 0),
    tip_max: num('eats_tip_max', 100000),
    cancel_by_customer: ['PLACED', 'ACCEPTED'],               // statuses a customer may still cancel from
    accept_remind_s: num('eats_accept_remind_s', 300, 60),     // an order the restaurant has not accepted: the owner is reminded ...
    accept_cancel_s: num('eats_accept_cancel_s', 600, 120),    // ... and then it is cancelled, the customer told (src/eats.js acceptTimer)
  };
}

/** Monday 0 ... Sunday 6 of a moment, in Tashkent (1 January 1970 was a Thursday). */
export const weekdayOf = (at) => (Math.floor((at + TASHKENT_OFFSET_S) / 86400) + 3) % 7;
/** Whether a restaurant works on that weekday (work_days: a bit a day from Monday; none set: every day). */
export const worksOn = (r, day) => (((r.work_days ?? 127) >> day) & 1) === 1;

/**
 * Whether a restaurant takes orders now: the admin's and its own switch, its working days and its hours (Tashkent time). A night past
 * midnight (22:00-02:00) belongs to the day it began: at 01:00 on Saturday it is open if it works on Friday.
 */
export function isOpenNow(r, at = now()) {
  if (!r.is_active || !r.is_open) return false;
  const m = Math.floor(((at + TASHKENT_OFFSET_S) % 86400) / 60);
  const day = weekdayOf(at);
  if (r.opens_min <= r.closes_min) return worksOn(r, day) && m >= r.opens_min && m < r.closes_min;
  if (m >= r.opens_min) return worksOn(r, day);
  return m < r.closes_min && worksOn(r, (day + 6) % 7);
}
const hhmm = (m) => String(Math.floor((m % 1440) / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const roundUp = (n, to) => (to > 0 ? Math.ceil(n / to) * to : n);

/** The delivery fee for a road distance: the base covers included_km, then so much per km, never more than the maximum. */
export function deliveryFee(s, roadM) {
  const km = roadM / 1000;
  const extra = Math.max(0, km - s.delivery_included_km) * s.delivery_per_km;
  return Math.min(s.delivery_max, roundUp(s.delivery_base + extra, s.round_to));
}

// ---------------------------------------------------------------- the catalogue
export const cuisineList = async (db) =>
  (await db.prepare('SELECT id, code, name_uz, name_ru, icon FROM eats_cuisines WHERE is_active = 1 ORDER BY sort, id').all()).results;

/** The deals shown on cards: those without a code, running now, for the restaurant or for all. */
async function cardOffers(db, ids) {
  if (!ids.length) return new Map();
  const t = now();
  const { results } = await db
    .prepare(`SELECT id, restaurant_id, title, kind, value, min_order FROM eats_offers
      WHERE code IS NULL AND is_active = 1 AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at >= ?)
        AND (restaurant_id IS NULL OR restaurant_id IN (${ids.map(() => '?').join(',')})) ORDER BY id`)
    .bind(t, t, ...ids).all();
  const by = new Map(ids.map((id) => [id, []]));
  for (const o of results) {
    if (o.restaurant_id === null) for (const id of ids) by.get(id).push(o);
    else by.get(o.restaurant_id)?.push(o);
  }
  return by;
}

const card = (r, cuisines, offers, rating, point, s) => {
  const roadM = point ? haversine(r.lat, r.lng, point.lat, point.lng) * s.road_factor : null;
  // a free-delivery deal with a minimum order is free only above it: the card then shows the usual fee and says from what sum it is free
  const freeOffer = offers.find((o) => o.kind === 'free_delivery');
  const free = !!freeOffer && freeOffer.min_order === 0;
  const deal = offers.find((o) => o.kind !== 'free_delivery');
  return {
    id: r.id, slug: r.slug, name: r.name, image: r.image, logo: r.logo, address: r.address, phone: r.phone,
    lat: r.lat, lng: r.lng,
    cuisines: cuisines.map((c) => ({ id: c.id, code: c.code, name_uz: c.name_uz, name_ru: c.name_ru })),
    rating: rating?.review_count ? rating.rating_avg : null, review_count: rating?.review_count ?? 0,
    time_min: r.time_min, time_max: r.time_max, price_level: r.price_level, min_order: r.min_order,
    open: isOpenNow(r), hours: r.opens_min === 0 && r.closes_min === 1440 ? '24/7' : hhmm(r.opens_min) + ' – ' + hhmm(r.closes_min),
    // what `open` is made of, so a screen kept open can tell when the hours begin or end (minutes after midnight, Tashkent)
    accepting: !!(r.is_active && r.is_open), opens_min: r.opens_min, closes_min: r.closes_min, work_days: r.work_days ?? 127,
    // the customer may come for the food himself (Pickup)
    pickup: !!r.pickup,
    distance_m: point ? Math.round(haversine(r.lat, r.lng, point.lat, point.lng)) : null,
    delivery_fee: roadM === null ? null : free ? 0 : deliveryFee(s, roadM),
    free_delivery: !!freeOffer, free_over: freeOffer ? freeOffer.min_order : null,
    promo: deal ? deal.title : freeOffer ? freeOffer.title : '',
    offers: offers.map((o) => ({ id: o.id, title: o.title, kind: o.kind, value: o.value, min_order: o.min_order })),
    diet: dietOf(r),
  };
};

/** The diet marks of a restaurant: from its dishes' marks (a vegan dish is vegetarian too) and its own halal switch. */
function dietOf(r) {
  const f = new Set(String(r.item_flags ?? '').split(/\s+/).filter(Boolean));
  const out = [];
  if (f.has('v') || f.has('vg')) out.push('Vegetarian');
  if (f.has('vg')) out.push('Vegan');
  if (f.has('gf')) out.push('Gluten-free');
  if (r.halal) out.push('Halal');
  return out;
}

export async function listRestaurants(env, q, point) {
  const db = env.DB;
  const s = await eatsSettings(db);
  const where = ['r.is_active = 1'];
  const args = [];
  // a restaurant whose owner's subscription ran out is not shown (eatssub.js)
  if (s.eats_subs) { where.push(SUB_OK_SQL); args.push(now()); }
  if (q.id) { where.push('r.id = ?'); args.push(Number(q.id)); }
  else if (point) {
    // a box first (an index on lat/lng), the exact distance after
    const dLat = s.max_km / 111;
    const dLng = s.max_km / (111 * Math.cos((point.lat * Math.PI) / 180));
    where.push('r.lat BETWEEN ? AND ? AND r.lng BETWEEN ? AND ?');
    args.push(point.lat - dLat, point.lat + dLat, point.lng - dLng, point.lng + dLng);
  }
  if (q.cuisine) { where.push('EXISTS (SELECT 1 FROM eats_restaurant_cuisines rc JOIN eats_cuisines c ON c.id = rc.cuisine_id WHERE rc.restaurant_id = r.id AND c.code = ?)'); args.push(String(q.cuisine)); }
  const text = String(q.q ?? '').trim().toLowerCase().slice(0, 60);
  if (text) {
    where.push('(lower(r.name) LIKE ? OR EXISTS (SELECT 1 FROM eats_items i WHERE i.restaurant_id = r.id AND i.is_available = 1 AND lower(i.name) LIKE ?))');
    args.push('%' + text + '%', '%' + text + '%');
  }
  const rows = (await db.prepare(`SELECT r.*, (SELECT group_concat(i.flags, ' ') FROM eats_items i WHERE i.restaurant_id = r.id AND i.is_available = 1 AND i.flags != '') AS item_flags FROM eats_restaurants r WHERE ${where.join(' AND ')} ORDER BY r.id LIMIT 200`).bind(...args).all()).results;
  const ids = rows.map((r) => r.id);
  const ph = ids.map(() => '?').join(',');
  const [cu, rt, offers] = ids.length
    ? await Promise.all([
        db.prepare(`SELECT rc.restaurant_id, c.id, c.code, c.name_uz, c.name_ru FROM eats_restaurant_cuisines rc JOIN eats_cuisines c ON c.id = rc.cuisine_id WHERE rc.restaurant_id IN (${ph}) ORDER BY rc.sort, c.sort`).bind(...ids).all(),
        db.prepare(`SELECT * FROM eats_ratings WHERE restaurant_id IN (${ph})`).bind(...ids).all(),
        cardOffers(db, ids),
      ])
    : [{ results: [] }, { results: [] }, new Map()];
  const cuisinesOf = new Map(ids.map((id) => [id, []]));
  for (const c of cu.results) cuisinesOf.get(c.restaurant_id).push(c);
  const ratingOf = new Map(rt.results.map((x) => [x.restaurant_id, x]));
  let out = rows.map((r) => card(r, cuisinesOf.get(r.id), offers.get(r.id) ?? [], ratingOf.get(r.id), point, s));
  if (point && !q.id) out = out.filter((c) => c.distance_m <= s.max_km * 1000);
  if (q.offers === '1') out = out.filter((c) => c.offers.length);
  if (q.fast === '1') out = out.filter((c) => c.time_max <= 30);
  if (q.top === '1') out = out.filter((c) => c.rating !== null && c.rating >= 4.7);
  if (q.free === '1') out = out.filter((c) => c.free_delivery);
  if (q.price) { const ok = String(q.price).split(',').map(Number); out = out.filter((c) => ok.includes(c.price_level)); }
  const sort = SORTS.includes(q.sort) ? q.sort : 'recommended';
  const by = {
    rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
    time: (a, b) => a.time_min - b.time_min,
    distance: (a, b) => (a.distance_m ?? 0) - (b.distance_m ?? 0),
    fee: (a, b) => (a.delivery_fee ?? 0) - (b.delivery_fee ?? 0),
  }[sort];
  // a closed restaurant goes to the end whatever the order
  out.sort((a, b) => (b.open ? 1 : 0) - (a.open ? 1 : 0) || (by ? by(a, b) : 0));
  return out;
}

export async function restaurantDetail(env, id, user, point) {
  const db = env.DB;
  const r = await db.prepare('SELECT * FROM eats_restaurants WHERE id = ? AND is_active = 1').bind(id).first();
  if (!r) fail(404, 'not_found', 'Restoran topilmadi');
  const s = await eatsSettings(db);
  if (!(await eatsSubOk(db, r, s))) fail(404, 'not_found', 'Restoran topilmadi');
  const [list, sections, items, options, reviews, fav] = await Promise.all([
    listRestaurants(env, { id }, point).then((l) => l[0]),
    db.prepare('SELECT id, title FROM eats_sections WHERE restaurant_id = ? ORDER BY sort, id').bind(id).all(),
    db.prepare('SELECT id, section_id, name, description, price, image, tag, is_available, kcal, flags, sort FROM eats_items WHERE restaurant_id = ? ORDER BY sort, id').bind(id).all(),
    db.prepare('SELECT o.id, o.item_id, o.kind, o.title, o.price_delta, o.is_default FROM eats_item_options o JOIN eats_items i ON i.id = o.item_id WHERE i.restaurant_id = ? ORDER BY o.sort, o.id').bind(id).all(),
    db.prepare(`SELECT v.rating, v.text, v.created_at, u.name FROM eats_reviews v JOIN eats_orders o ON o.id = v.order_id JOIN users u ON u.id = o.user_id
      WHERE o.restaurant_id = ? ORDER BY v.id DESC LIMIT 20`).bind(id).all(),
    db.prepare('SELECT 1 AS x FROM eats_favourites WHERE user_id = ? AND restaurant_id = ?').bind(user.id, id).first(),
  ]);
  const base = list ?? card(r, [], [], null, point, s);
  const optsOf = new Map();
  for (const o of options.results) (optsOf.get(o.item_id) ?? optsOf.set(o.item_id, []).get(o.item_id)).push({ id: o.id, kind: o.kind, title: o.title, price_delta: o.price_delta, is_default: !!o.is_default });
  return {
    restaurant: { ...base, favourite: !!fav },
    sections: sections.results,
    items: items.results.map((i) => ({ ...i, is_available: !!i.is_available, options: optsOf.get(i.id) ?? [] })),
    reviews: reviews.results.map((v) => ({ rating: v.rating, text: v.text, at: v.created_at, name: (v.name || '').split(' ')[0] || 'Mijoz' })),
  };
}

// ---------------------------------------------------------------- favourites
export async function setFavourite(db, user, restaurantId, on) {
  if (on) {
    const r = await db.prepare('SELECT id FROM eats_restaurants WHERE id = ?').bind(restaurantId).first();
    if (!r) fail(404, 'not_found', 'Restoran topilmadi');
    await db.prepare('INSERT OR IGNORE INTO eats_favourites (user_id, restaurant_id, created_at) VALUES (?, ?, ?)').bind(user.id, restaurantId, now()).run();
  } else {
    await db.prepare('DELETE FROM eats_favourites WHERE user_id = ? AND restaurant_id = ?').bind(user.id, restaurantId).run();
  }
  return { ok: true, favourite: !!on };
}
export const favouriteIds = async (db, user) =>
  (await db.prepare('SELECT restaurant_id FROM eats_favourites WHERE user_id = ? ORDER BY created_at DESC').bind(user.id).all()).results.map((x) => x.restaurant_id);

// ---------------------------------------------------------------- addresses
const addressView = (a) => ({ id: a.id, label: a.label, address: a.address, details: a.details, lat: a.lat, lng: a.lng, selected: !!a.selected });
export const addressList = async (db, user) =>
  (await db.prepare('SELECT * FROM eats_addresses WHERE user_id = ? ORDER BY selected DESC, id DESC').bind(user.id).all()).results.map(addressView);

function addressInput(b) {
  const address = String(b.address ?? '').trim().slice(0, 200);
  if (address.length < 3) fail(400, 'bad_address', 'Manzilni kiriting');
  if (!validPoint({ lat: Number(b.lat), lng: Number(b.lng) })) fail(400, 'bad_point', 'Joylashuv noto‘g‘ri');
  return { address, lat: Number(b.lat), lng: Number(b.lng), label: String(b.label ?? '').trim().slice(0, 40), details: String(b.details ?? '').trim().slice(0, 120) };
}
async function selectOnly(db, userId, id) {
  // two statements in one batch: nobody sees two selected, and the unique index is never broken in between
  await db.batch([
    db.prepare('UPDATE eats_addresses SET selected = 0 WHERE user_id = ? AND selected = 1 AND id <> ?').bind(userId, id),
    db.prepare('UPDATE eats_addresses SET selected = 1 WHERE user_id = ? AND id = ?').bind(userId, id),
  ]);
}
export async function addressCreate(db, user, b) {
  const a = addressInput(b);
  const n = await db.prepare('SELECT COUNT(*) AS n FROM eats_addresses WHERE user_id = ?').bind(user.id).first();
  if (n.n >= 20) fail(400, 'too_many', 'Manzillar juda ko‘p');
  const res = await db.prepare('INSERT INTO eats_addresses (user_id, label, address, details, lat, lng, selected, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)')
    .bind(user.id, a.label, a.address, a.details, a.lat, a.lng, now()).run();
  const id = res.meta.last_row_id;
  if (b.selected || n.n === 0) await selectOnly(db, user.id, id);
  return addressList(db, user);
}
export async function addressUpdate(db, user, id, b) {
  const cur = await db.prepare('SELECT * FROM eats_addresses WHERE id = ? AND user_id = ?').bind(id, user.id).first();
  if (!cur) fail(404, 'not_found', 'Manzil topilmadi');
  const a = addressInput({ ...cur, ...b });
  await db.prepare('UPDATE eats_addresses SET label = ?, address = ?, details = ?, lat = ?, lng = ? WHERE id = ?').bind(a.label, a.address, a.details, a.lat, a.lng, id).run();
  if (b.selected) await selectOnly(db, user.id, id);
  return addressList(db, user);
}
export async function addressDelete(db, user, id) {
  const cur = await db.prepare('SELECT selected FROM eats_addresses WHERE id = ? AND user_id = ?').bind(id, user.id).first();
  if (!cur) fail(404, 'not_found', 'Manzil topilmadi');
  await db.prepare('DELETE FROM eats_addresses WHERE id = ?').bind(id).run();
  if (cur.selected) {
    const next = await db.prepare('SELECT id FROM eats_addresses WHERE user_id = ? ORDER BY id DESC LIMIT 1').bind(user.id).first();
    if (next) await selectOnly(db, user.id, next.id);
  }
  return addressList(db, user);
}

// ---------------------------------------------------------------- pricing
/** Checks the cart against the menu and works out every amount. Throws a 4xx for anything that cannot be ordered. */
export async function priceCart(env, user, b, { forOrder = false } = {}) {
  const db = env.DB;
  const rid = Number(b.restaurant_id);
  const r = await db.prepare('SELECT * FROM eats_restaurants WHERE id = ?').bind(rid).first();
  if (!r || !r.is_active) fail(404, 'not_found', 'Restoran topilmadi');
  if (!(await eatsSubOk(db, r, await loadSettings(db)))) fail(409, 'closed', 'Restoran hozir yopiq');
  if (forOrder && !isOpenNow(r)) fail(409, 'closed', 'Restoran hozir yopiq');
  const lines = Array.isArray(b.items) ? b.items : [];
  if (!lines.length) fail(400, 'empty_cart', 'Savat bo‘sh');
  if (lines.length > MAX_LINES) fail(400, 'too_many_lines', 'Savatda juda ko‘p qator');
  const point = { lat: Number(b.lat), lng: Number(b.lng) };
  if (!validPoint(point)) fail(400, 'bad_point', 'Yetkazish manzili noto‘g‘ri');

  const itemIds = [...new Set(lines.map((l) => Number(l.item_id)))];
  const ph = itemIds.map(() => '?').join(',');
  const items = new Map((await db.prepare(`SELECT id, name, price, is_available FROM eats_items WHERE restaurant_id = ? AND id IN (${ph})`).bind(rid, ...itemIds).all()).results.map((i) => [i.id, i]));
  const opts = new Map((await db.prepare(`SELECT id, item_id, kind, title, price_delta FROM eats_item_options WHERE item_id IN (${ph})`).bind(...itemIds).all()).results.map((o) => [o.id, o]));

  const priced = [];
  let subtotal = 0;
  for (const l of lines) {
    const it = items.get(Number(l.item_id));
    if (!it) fail(400, 'bad_item', 'Taom topilmadi');
    if (!it.is_available) fail(409, 'unavailable', it.name + ' hozir mavjud emas', { item_id: it.id });
    const qty = Number(l.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) fail(400, 'bad_qty', 'Soni noto‘g‘ri');
    const chosen = [...new Set((Array.isArray(l.options) ? l.options : []).map(Number))].map((id) => {
      const o = opts.get(id);
      if (!o || o.item_id !== it.id) fail(400, 'bad_option', 'Tanlov noto‘g‘ri');
      return o;
    });
    if (chosen.filter((o) => o.kind === 'size').length > 1) fail(400, 'bad_option', 'Bitta o‘lcham tanlang');
    const unit = it.price + chosen.reduce((a, o) => a + o.price_delta, 0);
    subtotal += unit * qty;
    // the customer's note on this dish (Milliy's "Special instructions"), up to 120 characters
    const lineNote = String(l.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    priced.push({ item_id: it.id, name: it.name, options: chosen.map((o) => o.title).join(' · '), unit_price: unit, qty, note: lineNote });
  }
  if (subtotal < r.min_order) fail(409, 'below_minimum', 'Eng kam buyurtma ' + r.min_order + ' so‘m', { min_order: r.min_order, subtotal });

  const s = await eatsSettings(db);
  // pickup: the customer comes himself — the restaurant must allow it; no delivery fee and no radius
  const mode = b.mode === 'pickup' ? 'pickup' : 'delivery';
  if (mode === 'pickup' && !r.pickup) fail(409, 'no_pickup', 'Bu restoranda olib ketish yo‘q');
  const straight = haversine(r.lat, r.lng, point.lat, point.lng);
  if (mode === 'delivery' && straight > s.max_km * 1000) fail(409, 'too_far', 'Manzil juda uzoq', { max_km: s.max_km });
  const distance_m = Math.round(straight * s.road_factor);
  const fee = mode === 'pickup' ? 0 : deliveryFee(s, distance_m);
  const service = s.service_fee;
  const tip = b.tip === undefined ? 0 : Number(b.tip);
  if (!Number.isInteger(tip) || tip < 0 || tip > s.tip_max) fail(400, 'bad_tip', 'Choychaqa noto‘g‘ri');

  // one deal per order: the promo code if one was typed, else the best of those that apply by themselves
  const t = now();
  const live = (o) => o.is_active && (o.starts_at === null || o.starts_at <= t) && (o.ends_at === null || o.ends_at >= t);
  const worth = (o) => (o.kind === 'free_delivery' ? fee : o.kind === 'percent' ? Math.floor((subtotal * o.value) / 100) : Math.min(o.value, subtotal));
  let offer = null;
  const code = String(b.code ?? '').trim();
  if (code) {
    const o = await db.prepare('SELECT * FROM eats_offers WHERE lower(code) = lower(?) AND (restaurant_id IS NULL OR restaurant_id = ?) ORDER BY restaurant_id DESC LIMIT 1').bind(code, rid).first();
    if (!o || !live(o)) fail(404, 'bad_code', 'Promo kod topilmadi yoki muddati tugagan');
    if (subtotal < o.min_order) fail(409, 'code_min_order', 'Promo kod ' + o.min_order + ' so‘mdan yuqori buyurtmaga', { min_order: o.min_order });
    offer = o;
  } else {
    const autos = (await db.prepare('SELECT * FROM eats_offers WHERE code IS NULL AND is_active = 1 AND (restaurant_id IS NULL OR restaurant_id = ?)').bind(rid).all()).results
      .filter((o) => live(o) && subtotal >= o.min_order);
    offer = autos.sort((a, c) => worth(c) - worth(a))[0] ?? null;
  }
  const discount = offer ? worth(offer) : 0;
  return {
    restaurant: r, items: priced, offer, distance_m, mode,
    subtotal, delivery_fee: fee, service_fee: service, tip, discount,
    total: subtotal + fee + service + tip - discount,
    point,
  };
}

export async function quote(env, user, b) {
  const c = await priceCart(env, user, b);
  return {
    restaurant_id: c.restaurant.id, open: isOpenNow(c.restaurant), distance_m: c.distance_m, mode: c.mode,
    subtotal: c.subtotal, delivery_fee: c.delivery_fee, service_fee: c.service_fee, tip: c.tip, discount: c.discount, total: c.total,
    offer: c.offer ? { id: c.offer.id, title: c.offer.title, code: c.offer.code } : null,
    items: c.items,
  };
}

// ---------------------------------------------------------------- orders
const orderRow = (o) => ({
  id: o.id, number: o.number, status: o.status, payment: o.payment,
  restaurant: { id: o.restaurant_id, name: o.restaurant_name, image: o.restaurant_image, phone: o.restaurant_phone, address: o.restaurant_address, lat: o.restaurant_lat, lng: o.restaurant_lng },
  subtotal: o.subtotal, delivery_fee: o.delivery_fee, service_fee: o.service_fee, tip: o.tip, discount: o.discount, total: o.total,
  address: o.address, address_details: o.address_details, lat: o.lat, lng: o.lng, note: o.note, utensils: o.utensils,
  booking_id: o.booking_id, created_at: o.created_at, accepted_at: o.accepted_at, ready_at: o.ready_at, picked_at: o.picked_at, delivered_at: o.delivered_at, cancelled_at: o.cancelled_at,
  cancel_reason: o.cancel_reason, mode: o.mode ?? 'delivery',
});
const ORDER_SELECT = `SELECT o.*, r.name AS restaurant_name, r.image AS restaurant_image, r.phone AS restaurant_phone, r.address AS restaurant_address,
  r.lat AS restaurant_lat, r.lng AS restaurant_lng FROM eats_orders o JOIN eats_restaurants r ON r.id = o.restaurant_id`;

export async function orderDetail(env, o0) {
  const db = env.DB;
  const o = o0.restaurant_name ? o0 : await db.prepare(ORDER_SELECT + ' WHERE o.id = ?').bind(o0.id).first();
  const [items, events, review] = await Promise.all([
    // with the dish's size titles: the receipt shows the size and the extras apart (as the restaurant sees them)
    db.prepare("SELECT i.item_id, i.name, i.options, i.unit_price, i.qty, i.note, (SELECT group_concat(x.title, '|') FROM eats_item_options x WHERE x.item_id = i.item_id AND x.kind = 'size') AS sizes FROM eats_order_items i WHERE i.order_id = ? ORDER BY i.id").bind(o.id).all(),
    db.prepare('SELECT status, at FROM eats_order_events WHERE order_id = ? ORDER BY id').bind(o.id).all(),
    db.prepare('SELECT rating, text FROM eats_reviews WHERE order_id = ?').bind(o.id).first(),
  ]);
  const dishes = items.results.map(({ sizes, ...it }) => {
    const sz = new Set(String(sizes ?? '').split('|').filter(Boolean));
    const parts = String(it.options ?? '').split(' · ').map((x) => x.trim()).filter(Boolean);
    return { ...it, size: parts.find((x) => sz.has(x)) ?? null, extras: parts.filter((x) => !sz.has(x)) };
  });
  return { ...orderRow(o), items: dishes, events: events.results, review: review ?? null, courier: await courierOf(db, o) };
}

/** The courier carrying an order: his name, car and place, once a booking has a driver. */
async function courierOf(db, o) {
  if (!o.booking_id || !['ASSIGNED', 'PICKED'].includes(o.status)) return null;
  const d = await db.prepare(`SELECT u.name, u.phone, d.plate, d.color, d.lat, d.lng, d.heading, m.name AS car FROM bookings b
    JOIN users u ON u.id = b.driver_id JOIN drivers d ON d.user_id = b.driver_id LEFT JOIN car_models m ON m.id = d.car_model_id WHERE b.id = ?`).bind(o.booking_id).first();
  return d ? { name: d.name, phone: d.phone, plate: d.plate, color: d.color, car: d.car, lat: d.lat, lng: d.lng, heading: d.heading } : null;
}

export async function ordersOf(env, user, limit = 30) {
  const rows = (await env.DB.prepare(ORDER_SELECT + ' WHERE o.user_id = ? ORDER BY o.id DESC LIMIT ?').bind(user.id, Math.min(100, Math.max(1, limit))).all()).results;
  const ids = rows.map((o) => o.id);
  const names = new Map();
  if (ids.length) {
    const it = (await env.DB.prepare(`SELECT order_id, name, qty FROM eats_order_items WHERE order_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).bind(...ids).all()).results;
    for (const x of it) (names.get(x.order_id) ?? names.set(x.order_id, []).get(x.order_id)).push(x.name + (x.qty > 1 ? ' ×' + x.qty : ''));
  }
  return rows.map((o) => ({ ...orderRow(o), summary: (names.get(o.id) ?? []).join(', ') }));
}

export async function orderGet(env, user, id) {
  const o = await env.DB.prepare(ORDER_SELECT + ' WHERE o.id = ? AND o.user_id = ?').bind(id, user.id).first();
  if (!o) fail(404, 'not_found', 'Buyurtma topilmadi');
  return orderDetail(env, o);
}

/** Places an order. The same client_key from the same customer returns the order already made, not a second one. */
export async function orderCreate(env, user, b) {
  const db = env.DB;
  const key = String(b.client_key ?? '').trim().slice(0, 64) || crypto.randomUUID();
  const same = await db.prepare('SELECT id FROM eats_orders WHERE user_id = ? AND client_key = ?').bind(user.id, key).first();
  if (same) return orderGet(env, user, same.id);

  const open = await db.prepare(`SELECT COUNT(*) AS n FROM eats_orders WHERE user_id = ? AND status IN (${OPEN_STATUSES.map(() => '?').join(',')})`).bind(user.id, ...OPEN_STATUSES).first();
  if (open.n >= MAX_OPEN_ORDERS) fail(409, 'too_many_open', 'Ochiq buyurtmalar juda ko‘p');
  const payment = b.payment === 'WALLET' ? 'WALLET' : 'CASH';
  if (payment === 'WALLET') fail(400, 'wallet_unavailable', 'Hamyon bilan to‘lash hozircha mavjud emas');

  const c = await priceCart(env, user, b, { forOrder: true });
  // the customer pays what the checkout showed: a total that came out different (the address changed after the quote, a price moved)
  // is not placed; the app asks for the price again and shows it
  if (b.expect_total != null && Number(b.expect_total) !== c.total) fail(409, 'price_changed', 'Narx o‘zgardi: endi ' + c.total + ' so‘m. Qayta tekshirib, buyurtma bering', { total: c.total });
  const t = now();
  const note = String(b.note ?? '').trim().slice(0, 300);
  const utensils = Math.min(9, Math.max(0, Math.floor(Number(b.utensils) || 0)));
  try {
    await db.batch([
      db.prepare(`INSERT INTO eats_orders (user_id, restaurant_id, status, payment, subtotal, delivery_fee, service_fee, tip, discount, total, offer_id,
          address, address_details, lat, lng, distance_m, note, utensils, client_key, created_at, mode)
        VALUES (?, ?, 'PLACED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(user.id, c.restaurant.id, payment, c.subtotal, c.delivery_fee, c.service_fee, c.tip, c.discount, c.total, c.offer?.id ?? null,
          c.mode === 'pickup' ? 'Olib ketish: ' + (c.restaurant.address || c.restaurant.name) : String(b.address ?? '').trim().slice(0, 200) || 'Xaritada tanlangan joy',
          String(b.address_details ?? '').trim().slice(0, 120), c.point.lat, c.point.lng, c.distance_m, note, utensils, key, t, c.mode),
      ...c.items.map((i) => db.prepare('INSERT INTO eats_order_items (order_id, item_id, name, options, unit_price, qty, note) VALUES ((SELECT id FROM eats_orders WHERE user_id = ? AND client_key = ?), ?, ?, ?, ?, ?, ?)')
        .bind(user.id, key, i.item_id, i.name, i.options, i.unit_price, i.qty, i.note)),
    ]);
  } catch (e) {
    // the same checkout twice at once: the other request made it
    const again = await db.prepare('SELECT id FROM eats_orders WHERE user_id = ? AND client_key = ?').bind(user.id, key).first();
    if (again) return orderGet(env, user, again.id);
    throw e;
  }
  const made = await db.prepare('SELECT id, number FROM eats_orders WHERE user_id = ? AND client_key = ?').bind(user.id, key).first();
  if (c.restaurant.owner_id) {
    live([c.restaurant.owner_id], { t: 'eats_new', id: made.id, number: made.number });
    push(c.restaurant.owner_id, 'biznes', 'Yangi buyurtma', (made.number ?? '') + ' · ' + c.total + ' so‘m', { type: 'eats_order', order_id: made.id });
  }
  // nobody accepts it: the owner is reminded, then it is cancelled (taxi-live's timer "eo<id>")
  watchTimer('eats', made.id);
  return orderGet(env, user, made.id);
}

/** The customer cancels while the restaurant has not started cooking for long; after that only the restaurant or the admin can. */
export async function orderCancel(env, user, id, reason) {
  const s = await eatsSettings(env.DB);
  const o = await env.DB.prepare('SELECT * FROM eats_orders WHERE id = ? AND user_id = ?').bind(id, user.id).first();
  if (!o) fail(404, 'not_found', 'Buyurtma topilmadi');
  if (!s.cancel_by_customer.includes(o.status)) fail(409, 'cannot_cancel', 'Buyurtmani endi bekor qilib bo‘lmaydi');
  await cancelOrder(env.DB, o, String(reason ?? '').trim().slice(0, 200) || 'Mijoz bekor qildi');
  const owner = await env.DB.prepare('SELECT owner_id FROM eats_restaurants WHERE id = ?').bind(o.restaurant_id).first();
  live([user.id, owner?.owner_id], { t: 'eats', id: o.id, status: 'CANCELLED' });
  return orderGet(env, user, id);
}

const NEXT = {
  PLACED: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['READY', 'CANCELLED'],
  READY: ['ASSIGNED', 'PICKED', 'DELIVERED', 'CANCELLED'],
  ASSIGNED: ['PICKED', 'CANCELLED'],
  PICKED: ['DELIVERED', 'CANCELLED'],
};
const STAMP = { ACCEPTED: 'accepted_at', READY: 'ready_at', PICKED: 'picked_at', DELIVERED: 'delivered_at', CANCELLED: 'cancelled_at' };

/** Moves an order to its next status (the restaurant, the admin or the courier's trip). A step the lifecycle does not allow is refused (409). */
export async function advanceOrder(env, o, status, reason = '') {
  const db = env.DB;
  if (!(NEXT[o.status] ?? []).includes(status)) fail(409, 'bad_transition', o.status + ' dan ' + status + ' ga o‘tib bo‘lmaydi');
  const t = now();
  const col = STAMP[status];
  const res = await db.prepare(`UPDATE eats_orders SET status = ?${col ? ', ' + col + ' = ?' : ''}${status === 'CANCELLED' ? ', cancel_reason = ?' : ''} WHERE id = ? AND status = ?`)
    .bind(status, ...(col ? [t] : []), ...(status === 'CANCELLED' ? [String(reason).slice(0, 200)] : []), o.id, o.status).run();
  if (!res.meta.changes) fail(409, 'changed', 'Buyurtma holati o‘zgargan, qayta urinib ko‘ring');
  // the customer's phone and the restaurant's Milliy Biznes hear it at once (the apps' polling is only the safety net)
  const owner = await db.prepare('SELECT owner_id FROM eats_restaurants WHERE id = ?').bind(o.restaurant_id).first();
  live([o.user_id, owner?.owner_id], { t: 'eats', id: o.id, status });
  // ready: a courier is looked for (not for a pickup order: the customer comes); cancelled: the courier's trip goes too
  if (status === 'READY' && o.mode !== 'pickup') await dispatchCourier(env, o.id);
  if (status === 'CANCELLED' && o.booking_id) await cancelCourierTrip(db, o.booking_id);
}

/**
 * The timer of order `id` while it waits for the restaurant (taxi-live's alarm, POST /internal/timer): after accept_remind_s the owner
 * gets a reminder, after accept_cancel_s the order is cancelled and the customer told (cash only, so no money moves). Returns when to
 * look again, or null once it is accepted or over. `plan`: only the time.
 */
export async function acceptTimer(env, id, plan = false) {
  const db = env.DB;
  const o = await db.prepare("SELECT * FROM eats_orders WHERE id = ? AND status = 'PLACED'").bind(id).first();
  if (!o) return null;
  const s = await eatsSettings(db);
  const remindAt = o.created_at + s.accept_remind_s;
  const cancelAt = o.created_at + Math.max(s.accept_cancel_s, s.accept_remind_s + 60);
  const t = now();
  if (plan) return t < remindAt ? remindAt : cancelAt;
  const r = await db.prepare('SELECT owner_id, name FROM eats_restaurants WHERE id = ?').bind(o.restaurant_id).first();
  if (t >= cancelAt) {
    await advanceOrder(env, o, 'CANCELLED', 'Restoran javob bermadi').catch((e) => {
      if (!(e && e.code === 'changed')) throw e;
    });
    push(o.user_id, 'taxi', 'Buyurtma bekor qilindi', (r?.name ?? 'Restoran') + ' buyurtmani qabul qilmadi. Boshqa restorandan buyurtma bering.', { type: 'eats_order', order_id: o.id });
    if (r?.owner_id) push(r.owner_id, 'biznes', 'Buyurtma bekor bo‘ldi', (o.number ?? '') + ' · vaqtida qabul qilinmadi', { type: 'eats_order', order_id: o.id });
    return null;
  }
  if (t >= remindAt) {
    if (r?.owner_id) {
      live([r.owner_id], { t: 'eats_new', id: o.id, number: o.number });
      push(r.owner_id, 'biznes', 'Buyurtma kutmoqda!', (o.number ?? '') + ' · ' + Math.ceil((cancelAt - t) / 60) + ' daqiqada qabul qilinmasa, bekor bo‘ladi', { type: 'eats_order', order_id: o.id });
    }
    return cancelAt;
  }
  return remindAt;
}

/** CANCELLED with a reason. The guard in the WHERE keeps a delivered or already cancelled order as it is. */
export async function cancelOrder(db, o, reason) {
  const t = now();
  const res = await db.prepare("UPDATE eats_orders SET status = 'CANCELLED', cancelled_at = ?, cancel_reason = ? WHERE id = ? AND status IN ('PLACED', 'ACCEPTED', 'READY', 'ASSIGNED', 'PICKED')")
    .bind(t, reason, o.id).run();
  if (!res.meta.changes) fail(409, 'cannot_cancel', 'Buyurtmani endi bekor qilib bo‘lmaydi');
}

export async function orderReview(env, user, id, b) {
  const o = await env.DB.prepare('SELECT id, status, restaurant_id FROM eats_orders WHERE id = ? AND user_id = ?').bind(id, user.id).first();
  if (!o) fail(404, 'not_found', 'Buyurtma topilmadi');
  if (o.status !== 'DELIVERED') fail(409, 'not_delivered', 'Faqat yetkazilgan buyurtmaga sharh yoziladi');
  const rating = Number(b.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail(400, 'bad_rating', 'Baho 1 dan 5 gacha');
  const had = await env.DB.prepare('SELECT 1 AS x FROM eats_reviews WHERE order_id = ?').bind(id).first();
  if (had) fail(409, 'already_reviewed', 'Bu buyurtmaga sharh yozilgan');
  await env.DB.prepare('INSERT INTO eats_reviews (order_id, rating, text, created_at) VALUES (?, ?, ?, ?)').bind(id, rating, String(b.text ?? '').trim().slice(0, 500), now()).run();
  // the stars on the card change for everybody near
  restChanged(env, o.restaurant_id);
  return orderGet(env, user, id);
}

// ---------------------------------------------------------------- the passenger's routes
/** Returns a Response for a /v1/eats/* path, or null if the path is not Eats's. */
export async function eatsRoute(env, user, p, m, body, url) {
  if (!p.startsWith('/v1/eats/')) return null;
  const db = env.DB;
  const qs = Object.fromEntries(url.searchParams);
  const point = Number.isFinite(parseFloat(qs.lat)) && Number.isFinite(parseFloat(qs.lng)) ? { lat: parseFloat(qs.lat), lng: parseFloat(qs.lng) } : null;
  if (point && !validPoint(point)) fail(400, 'bad_point', 'Joylashuv noto‘g‘ri');

  if (p === '/v1/eats/cuisines' && m === 'GET') return json({ cuisines: await cuisineList(db) });
  if (p === '/v1/eats/restaurants' && m === 'GET') return json({ restaurants: await listRestaurants(env, qs, point), favourites: await favouriteIds(db, user) });
  const rd = p.match(/^\/v1\/eats\/restaurants\/(\d+)$/);
  if (rd && m === 'GET') return json(await restaurantDetail(env, Number(rd[1]), user, point));
  const rf = p.match(/^\/v1\/eats\/restaurants\/(\d+)\/favourite$/);
  if (rf && (m === 'PUT' || m === 'DELETE')) return json(await setFavourite(db, user, Number(rf[1]), m === 'PUT'));

  if (p === '/v1/eats/addresses' && m === 'GET') return json({ addresses: await addressList(db, user) });
  if (p === '/v1/eats/addresses' && m === 'POST') return json({ addresses: await addressCreate(db, user, body) }, 201);
  const ad = p.match(/^\/v1\/eats\/addresses\/(\d+)$/);
  if (ad && m === 'PATCH') return json({ addresses: await addressUpdate(db, user, Number(ad[1]), body) });
  if (ad && m === 'DELETE') return json({ addresses: await addressDelete(db, user, Number(ad[1])) });

  if (p === '/v1/eats/quote' && m === 'POST') return json(await quote(env, user, body));
  if (p === '/v1/eats/orders' && m === 'POST') return json({ order: await orderCreate(env, user, body) }, 201);
  if (p === '/v1/eats/orders' && m === 'GET') return json({ orders: await ordersOf(env, user, Number(qs.limit) || 30) });
  const od = p.match(/^\/v1\/eats\/orders\/(\d+)$/);
  if (od && m === 'GET') return json({ order: await orderGet(env, user, Number(od[1])) });
  const oc = p.match(/^\/v1\/eats\/orders\/(\d+)\/cancel$/);
  if (oc && m === 'POST') return json({ order: await orderCancel(env, user, Number(oc[1]), body.reason) });
  const orv = p.match(/^\/v1\/eats\/orders\/(\d+)\/review$/);
  if (orv && m === 'POST') return json({ order: await orderReview(env, user, Number(orv[1]), body) }, 201);
  fail(404, 'not_found', 'Topilmadi');
}
