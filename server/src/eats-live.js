// Eats in real time: a restaurant or a dish changed (the owner in Milliy Biznes, the admin, a review) -> the customers' Eats screens near
// it hear the new data at once over the live hub's Eats cells (src/live.js eatsTell). The data is worked out here once and rides in the
// note, so the screens update without asking: a hundred thousand of them cost the database one read, not a hundred thousand.
// Everything runs after the answer has gone (waitUntil) and never throws into the request that made the change.
import { waitUntil } from 'cloudflare:workers';
import { eatsSettings, listRestaurants } from './eats.js';
import { eatsTell } from './live.js';

const later = (fn) => {
  const q = Promise.resolve().then(fn).catch((e) => console.log('eats-live', (e && e.message) || e));
  try { waitUntil(q); } catch { /* outside a request the promise simply runs */ }
};

/** What the app needs to price a card for its own point: the same numbers as src/eats.js deliveryFee. */
const feeOf = (s) => ({
  base: s.delivery_base, included_km: s.delivery_included_km, per_km: s.delivery_per_km, max: s.delivery_max,
  road_factor: s.road_factor, round_to: s.round_to, max_km: s.max_km,
});

async function where(db, rid) {
  return db.prepare('SELECT id, lat, lng, is_active FROM eats_restaurants WHERE id = ?').bind(rid).first();
}

/** The restaurant's card again (its details, open or not, deals, rating, diet), or "gone" when it is no longer shown. */
export function restChanged(env, rid) {
  later(async () => {
    const r = await where(env.DB, rid);
    if (!r) return;
    const s = await eatsSettings(env.DB);
    const card = r.is_active ? (await listRestaurants(env, { id: rid }, null))[0] : null;
    eatsTell(r.lat, r.lng, s.max_km, card ? { t: 'rest', card, fee: feeOf(s) } : { t: 'rest_gone', id: rid });
  });
}

const sectionsOf = async (db, rid) =>
  (await db.prepare('SELECT id, title FROM eats_sections WHERE restaurant_id = ? ORDER BY sort, id').bind(rid).all()).results;

/** A dish added or changed (price, sold out, picture, its sizes and extras, its place): the dish as the menu lists it, with the sections. */
export function itemChanged(env, itemId) {
  later(async () => {
    const db = env.DB;
    const i = await db.prepare('SELECT id, restaurant_id, section_id, name, description, price, image, tag, is_available, kcal, flags, sort FROM eats_items WHERE id = ?').bind(itemId).first();
    if (!i) return;
    const r = await where(db, i.restaurant_id);
    if (!r?.is_active) return;
    const [opts, sections, s] = await Promise.all([
      db.prepare('SELECT id, kind, title, price_delta, is_default FROM eats_item_options WHERE item_id = ? ORDER BY sort, id').bind(i.id).all(),
      sectionsOf(db, i.restaurant_id),
      eatsSettings(db),
    ]);
    const { restaurant_id: rid, ...rest } = i;
    const item = { ...rest, is_available: !!i.is_available, options: opts.results.map((o) => ({ ...o, is_default: !!o.is_default })) };
    eatsTell(r.lat, r.lng, s.max_km, { t: 'item', rid, item, sections });
  });
  // the card's diet marks come from the dishes
  later(async () => {
    const i = await env.DB.prepare('SELECT restaurant_id FROM eats_items WHERE id = ?').bind(itemId).first();
    if (i) restChanged(env, i.restaurant_id);
  });
}

/** A deal for every restaurant (the admin's, restaurant_id NULL): each shown restaurant's card again. */
export function allRestsChanged(env) {
  later(async () => {
    const { results } = await env.DB.prepare('SELECT id FROM eats_restaurants WHERE is_active = 1').all();
    for (const r of results) restChanged(env, r.id);
  });
}

/** A dish deleted (`rid` and the place are read before it goes). */
export function itemGone(env, rid, itemId) {
  later(async () => {
    const r = await where(env.DB, rid);
    if (!r?.is_active) return;
    const s = await eatsSettings(env.DB);
    eatsTell(r.lat, r.lng, s.max_km, { t: 'item_gone', rid, id: Number(itemId) });
  });
  restChanged(env, rid);
}

/** The menu's sections renamed, moved, added or deleted (a deleted section's dishes go to "other"). */
export function sectionsChanged(env, rid) {
  later(async () => {
    const r = await where(env.DB, rid);
    if (!r?.is_active) return;
    const [sections, s] = await Promise.all([sectionsOf(env.DB, rid), eatsSettings(env.DB)]);
    eatsTell(r.lat, r.lng, s.max_km, { t: 'sections', rid, sections });
  });
}
