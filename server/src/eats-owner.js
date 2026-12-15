// Eats for the restaurant owner (Milliy Biznes), the part he builds himself: he applies to open a restaurant (the admin approves it,
// src/eats-admin.js), edits it, and keeps its menu: sections, dishes with their sizes and extras, and the pictures.
// The orders and the switches (open, sold out) are in eats-admin.js eatsOwnerRoute, which calls this first.
import { itemChanged, itemGone, restChanged, sectionsChanged } from './eats-live.js';
import { fail, json, now } from './lib.js';

const MAX_RESTAURANTS = 5, MAX_SECTIONS = 40, MAX_ITEMS = 300, MAX_OPTIONS = 30, MAX_PHOTO = 800 * 1024;
const FLAGS = ['v', 'vg', 'gf', 'sp'];
const int = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);
const flag = (v) => (v === false || v === 0 || v === '0' ? 0 : 1);
const text = (v, n) => String(v ?? '').trim().slice(0, n);
const slugOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'restoran';

/** What the owner may set on his restaurant (not the commission, not the admin's switch, not the review). */
function restFields(b) {
  const f = {};
  if (b.name !== undefined) f.name = text(b.name, 80);
  if (b.phone !== undefined) f.phone = text(b.phone, 30);
  if (b.address !== undefined) f.address = text(b.address, 200);
  for (const k of ['lat', 'lng']) {
    if (b[k] === undefined) continue;
    const n = Number(b[k]);
    if (!Number.isFinite(n)) fail(400, 'bad_' + k, 'Joylashuv noto‘g‘ri');
    f[k] = n;
  }
  // work_days: a bit a day from Monday (1) to Sunday (64), at least one day
  for (const [k, lo, hi] of [['time_min', 5, 180], ['time_max', 5, 240], ['min_order', 0, 10000000], ['price_level', 1, 3], ['opens_min', 0, 1439], ['closes_min', 0, 1440], ['work_days', 1, 127]]) {
    if (b[k] === undefined) continue;
    const n = int(b[k], NaN);
    if (!(n >= lo && n <= hi)) fail(400, 'bad_' + k, k + ' noto‘g‘ri');
    f[k] = n;
  }
  if (b.halal !== undefined) f.halal = flag(b.halal);
  if (b.pickup !== undefined) f.pickup = flag(b.pickup);
  if (f.name !== undefined && !f.name) fail(400, 'bad_name', 'Restoran nomi kerak');
  return f;
}

async function setCuisines(db, restaurantId, codes) {
  if (!Array.isArray(codes)) return;
  const list = codes.slice(0, 6).map(String);
  const rows = list.length ? (await db.prepare(`SELECT id FROM eats_cuisines WHERE code IN (${list.map(() => '?').join(',')})`).bind(...list).all()).results : [];
  await db.batch([
    db.prepare('DELETE FROM eats_restaurant_cuisines WHERE restaurant_id = ?').bind(restaurantId),
    ...rows.map((c, i) => db.prepare('INSERT INTO eats_restaurant_cuisines (restaurant_id, cuisine_id, sort) VALUES (?, ?, ?)').bind(restaurantId, c.id, (i + 1) * 10)),
  ]);
}

const mine = async (db, user, id) => {
  const r = await db.prepare('SELECT * FROM eats_restaurants WHERE id = ? AND owner_id = ?').bind(Number(id), user.id).first();
  if (!r) fail(404, 'not_found', 'Restoran topilmadi');
  return r;
};
const myItem = async (db, user, id) => {
  const i = await db.prepare('SELECT i.* FROM eats_items i JOIN eats_restaurants r ON r.id = i.restaurant_id WHERE i.id = ? AND r.owner_id = ?').bind(Number(id), user.id).first();
  if (!i) fail(404, 'not_found', 'Taom topilmadi');
  return i;
};
const mySection = async (db, user, id) => {
  const s = await db.prepare('SELECT s.* FROM eats_sections s JOIN eats_restaurants r ON r.id = s.restaurant_id WHERE s.id = ? AND r.owner_id = ?').bind(Number(id), user.id).first();
  if (!s) fail(404, 'not_found', 'Bo‘lim topilmadi');
  return s;
};

/** A dish's sizes (one is chosen) and extras (any number), replaced as a whole. */
async function setOptions(db, itemId, options) {
  if (!Array.isArray(options)) return;
  const list = options.slice(0, MAX_OPTIONS).map((o, i) => {
    const kind = o.kind === 'size' ? 'size' : 'extra';
    const title = text(o.title, 80);
    if (!title) fail(400, 'bad_option', 'Variant nomi kerak');
    return [kind, title, Math.max(0, int(o.price_delta, 0)), flag(o.is_default ?? 0), (i + 1) * 10];
  });
  if (list.filter((o) => o[0] === 'size').length === 1) fail(400, 'one_size', 'O‘lcham kamida ikkita bo‘lsin (yoki umuman bo‘lmasin)');
  // exactly one default size
  const sizes = list.filter((o) => o[0] === 'size');
  if (sizes.length && sizes.filter((o) => o[3]).length !== 1) sizes.forEach((o, i) => (o[3] = i === 0 ? 1 : 0));
  await db.batch([
    db.prepare('DELETE FROM eats_item_options WHERE item_id = ?').bind(itemId),
    ...list.map((o) => db.prepare('INSERT INTO eats_item_options (item_id, kind, title, price_delta, is_default, sort) VALUES (?, ?, ?, ?, ?, ?)').bind(itemId, ...o)),
  ]);
}

function itemFields(b) {
  const f = {};
  if (b.name !== undefined) f.name = text(b.name, 120);
  if (b.description !== undefined) f.description = text(b.description, 400);
  if (b.tag !== undefined) f.tag = text(b.tag, 30);
  if (b.price !== undefined) {
    const n = int(b.price, NaN);
    if (!(n >= 0 && n <= 100000000)) fail(400, 'bad_price', 'Narx noto‘g‘ri');
    f.price = n;
  }
  if (b.is_available !== undefined) f.is_available = flag(b.is_available);
  if (b.sort !== undefined) f.sort = int(b.sort, 100);
  if (b.kcal !== undefined) {
    const n = int(b.kcal, NaN);
    if (!(n >= 0 && n <= 5000)) fail(400, 'bad_kcal', 'Kaloriya noto‘g‘ri');
    f.kcal = n;
  }
  // diet marks: v vegetarian, vg vegan, gf gluten-free, sp spicy
  if (b.flags !== undefined) f.flags = [...new Set(String(b.flags).split(/\s+/).filter((x) => FLAGS.includes(x)))].join(' ');
  if (f.name !== undefined && !f.name) fail(400, 'bad_name', 'Taom nomi kerak');
  return f;
}

export async function ownerRestaurants(db, user) {
  const [rests, cuisines] = await Promise.all([
    db.prepare(`SELECT r.id, r.name, r.image, r.logo, r.phone, r.address, r.lat, r.lng, r.time_min, r.time_max, r.min_order, r.price_level, r.opens_min, r.closes_min, r.work_days,
        r.is_open, r.is_active, r.review, r.review_note, r.wallet_balance, r.commission_pct, r.halal, r.pickup,
        (SELECT group_concat(c.code) FROM eats_restaurant_cuisines rc JOIN eats_cuisines c ON c.id = rc.cuisine_id WHERE rc.restaurant_id = r.id) AS cuisines
      FROM eats_restaurants r WHERE r.owner_id = ? ORDER BY r.id`).bind(user.id).all(),
    db.prepare('SELECT code, name_uz, name_ru, icon FROM eats_cuisines WHERE is_active = 1 ORDER BY sort, id').all(),
  ]);
  return { restaurants: rests.results.map((r) => ({ ...r, cuisines: r.cuisines ? r.cuisines.split(',') : [] })), cuisines: cuisines.results };
}

/** The routes of this file; null when the path is not one of them (eats-admin.js goes on). */
export async function eatsOwnerBuild(env, user, p, m, body) {
  const db = env.DB;

  // ---- the restaurant: apply, edit
  if (p === '/v1/owner/eats/restaurants' && m === 'POST') {
    const n = await db.prepare('SELECT COUNT(*) AS n FROM eats_restaurants WHERE owner_id = ?').bind(user.id).first();
    if (n.n >= MAX_RESTAURANTS) fail(409, 'too_many', `Ko‘pi bilan ${MAX_RESTAURANTS} ta restoran`);
    const f = restFields(body);
    if (!f.name || f.lat === undefined || f.lng === undefined || !f.address) fail(400, 'bad_restaurant', 'Nom, manzil va xaritadagi joy kerak');
    if ((f.time_max ?? 30) < (f.time_min ?? 20)) fail(400, 'bad_time', 'Yetkazish vaqti noto‘g‘ri');
    const t = now();
    const slug = slugOf(f.name) + '-' + t.toString(36);
    // no commission: the owner pays a subscription (eatssub.js)
    const cols = ['owner_id', 'slug', 'is_active', 'is_open', 'review', 'commission_pct', 'created_at', 'updated_at', ...Object.keys(f)];
    const res = await db.prepare(`INSERT INTO eats_restaurants (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
      .bind(user.id, slug, 0, 1, 'pending', 0, t, t, ...Object.values(f)).run();
    await setCuisines(db, res.meta.last_row_id, body.cuisines);
    return json({ id: res.meta.last_row_id }, 201);
  }
  const rp = p.match(/^\/v1\/owner\/eats\/restaurants\/(\d+)$/);
  if (rp && m === 'PUT') {
    const r = await mine(db, user, rp[1]);
    const f = restFields(body);
    if ((f.time_max ?? r.time_max) < (f.time_min ?? r.time_min)) fail(400, 'bad_time', 'Yetkazish vaqti noto‘g‘ri');
    // a rejected application that is corrected goes back to the admin
    if (r.review === 'rejected') Object.assign(f, { review: 'pending', review_note: '' });
    const keys = Object.keys(f);
    if (keys.length) await db.prepare(`UPDATE eats_restaurants SET ${keys.map((k) => k + ' = ?').join(', ')}, updated_at = ? WHERE id = ?`).bind(...Object.values(f), now(), r.id).run();
    await setCuisines(db, r.id, body.cuisines);
    restChanged(env, r.id);
    return json({ ok: true });
  }

  // ---- sections
  const sp = p.match(/^\/v1\/owner\/eats\/restaurants\/(\d+)\/sections$/);
  if (sp && m === 'POST') {
    const r = await mine(db, user, sp[1]);
    const title = text(body.title, 80);
    if (!title) fail(400, 'bad_title', 'Bo‘lim nomi kerak');
    const n = await db.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(sort), 0) AS top FROM eats_sections WHERE restaurant_id = ?').bind(r.id).first();
    if (n.n >= MAX_SECTIONS) fail(409, 'too_many', `Ko‘pi bilan ${MAX_SECTIONS} ta bo‘lim`);
    if (await db.prepare('SELECT 1 AS x FROM eats_sections WHERE restaurant_id = ? AND title = ?').bind(r.id, title).first()) fail(409, 'exists', 'Bunday bo‘lim bor');
    const res = await db.prepare('INSERT INTO eats_sections (restaurant_id, title, sort) VALUES (?, ?, ?)').bind(r.id, title, n.top + 10).run();
    sectionsChanged(env, r.id);
    return json({ id: res.meta.last_row_id }, 201);
  }
  const sx = p.match(/^\/v1\/owner\/eats\/sections\/(\d+)$/);
  if (sx && m === 'PUT') {
    const s = await mySection(db, user, sx[1]);
    const title = body.title === undefined ? s.title : text(body.title, 80);
    if (!title) fail(400, 'bad_title', 'Bo‘lim nomi kerak');
    if (title !== s.title && (await db.prepare('SELECT 1 AS x FROM eats_sections WHERE restaurant_id = ? AND title = ?').bind(s.restaurant_id, title).first())) fail(409, 'exists', 'Bunday bo‘lim bor');
    await db.prepare('UPDATE eats_sections SET title = ?, sort = ? WHERE id = ?').bind(title, int(body.sort, s.sort), s.id).run();
    sectionsChanged(env, s.restaurant_id);
    return json({ ok: true });
  }
  if (sx && m === 'DELETE') {
    const s = await mySection(db, user, sx[1]);
    // its dishes stay, without a section ("Boshqa")
    await db.prepare('DELETE FROM eats_sections WHERE id = ?').bind(s.id).run();
    sectionsChanged(env, s.restaurant_id);
    return json({ ok: true });
  }

  // ---- dishes
  const ip = p.match(/^\/v1\/owner\/eats\/restaurants\/(\d+)\/items$/);
  if (ip && m === 'POST') {
    const r = await mine(db, user, ip[1]);
    const f = itemFields(body);
    if (!f.name || f.price === undefined) fail(400, 'bad_item', 'Taom nomi va narxi kerak');
    const n = await db.prepare('SELECT COUNT(*) AS n FROM eats_items WHERE restaurant_id = ?').bind(r.id).first();
    if (n.n >= MAX_ITEMS) fail(409, 'too_many', `Ko‘pi bilan ${MAX_ITEMS} ta taom`);
    const sectionId = body.section_id ? (await mySection(db, user, body.section_id)).id : null;
    const cols = ['restaurant_id', 'section_id', ...Object.keys(f)];
    const res = await db.prepare(`INSERT INTO eats_items (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).bind(r.id, sectionId, ...Object.values(f)).run();
    await setOptions(db, res.meta.last_row_id, body.options);
    itemChanged(env, res.meta.last_row_id);
    return json({ id: res.meta.last_row_id }, 201);
  }
  const ix = p.match(/^\/v1\/owner\/eats\/items\/(\d+)$/);
  if (ix && m === 'PUT') {
    const it = await myItem(db, user, ix[1]);
    const f = itemFields(body);
    if (body.section_id !== undefined) f.section_id = body.section_id ? (await mySection(db, user, body.section_id)).id : null;
    if (f.section_id && (await db.prepare('SELECT restaurant_id FROM eats_sections WHERE id = ?').bind(f.section_id).first()).restaurant_id !== it.restaurant_id) fail(400, 'bad_section', 'Bo‘lim boshqa restoranniki');
    const keys = Object.keys(f);
    if (keys.length) await db.prepare(`UPDATE eats_items SET ${keys.map((k) => k + ' = ?').join(', ')} WHERE id = ?`).bind(...Object.values(f), it.id).run();
    await setOptions(db, it.id, body.options);
    itemChanged(env, it.id);
    return json({ ok: true });
  }
  if (ix && m === 'DELETE') {
    const it = await myItem(db, user, ix[1]);
    // past orders keep the dish's name and price (eats_order_items), so it can go
    await db.batch([db.prepare('DELETE FROM eats_photos WHERE id = ?').bind(photoIdOf(it.image) ?? 0), db.prepare('DELETE FROM eats_items WHERE id = ?').bind(it.id)]);
    itemGone(env, it.restaurant_id, it.id);
    return json({ ok: true });
  }

  // ---- the menu as the owner edits it
  const mp = p.match(/^\/v1\/owner\/eats\/restaurants\/(\d+)\/menu$/);
  if (mp && m === 'GET') {
    const r = await mine(db, user, mp[1]);
    const [sections, items, options] = await Promise.all([
      db.prepare('SELECT id, title, sort FROM eats_sections WHERE restaurant_id = ? ORDER BY sort, id').bind(r.id).all(),
      db.prepare('SELECT id, section_id, name, description, price, image, tag, is_available, sort, kcal, flags FROM eats_items WHERE restaurant_id = ? ORDER BY sort, id').bind(r.id).all(),
      db.prepare('SELECT o.id, o.item_id, o.kind, o.title, o.price_delta, o.is_default FROM eats_item_options o JOIN eats_items i ON i.id = o.item_id WHERE i.restaurant_id = ? ORDER BY o.sort, o.id').bind(r.id).all(),
    ]);
    return json({ sections: sections.results, items: items.results.map((i) => ({ ...i, options: options.results.filter((o) => o.item_id === i.id) })) });
  }
  // ---- deals (eats_offers of his restaurant): a percent or a sum off, or free delivery; with a code the customer types it, without
  // one it applies by itself and shows on the restaurant's card
  const op = p.match(/^\/v1\/owner\/eats\/restaurants\/(\d+)\/offers$/);
  if (op && m === 'GET') {
    const r = await mine(db, user, op[1]);
    const { results } = await db.prepare(`SELECT o.*, (SELECT COUNT(*) FROM eats_orders x WHERE x.offer_id = o.id) AS used FROM eats_offers o WHERE o.restaurant_id = ? ORDER BY o.id DESC`).bind(r.id).all()
      .catch(() => db.prepare('SELECT o.*, 0 AS used FROM eats_offers o WHERE o.restaurant_id = ? ORDER BY o.id DESC').bind(r.id).all());
    return json({ offers: results });
  }
  if (op && m === 'POST') {
    const r = await mine(db, user, op[1]);
    const kind = ['percent', 'amount', 'free_delivery'].includes(body.kind) ? body.kind : fail(400, 'bad_kind', 'Aksiya turi noto‘g‘ri');
    const value = kind === 'free_delivery' ? 0 : int(body.value, 0);
    if (kind === 'percent' && !(value >= 1 && value <= 90)) fail(400, 'bad_value', 'Foiz 1 dan 90 gacha');
    if (kind === 'amount' && !(value > 0)) fail(400, 'bad_value', 'Chegirma summasi kerak');
    const code = text(body.code, 30).toUpperCase() || null;
    if (code && !/^[A-Z0-9_-]{3,30}$/.test(code)) fail(400, 'bad_code', 'Kod: 3-30 ta lotin harf yoki raqam');
    const n = await db.prepare('SELECT COUNT(*) AS n FROM eats_offers WHERE restaurant_id = ?').bind(r.id).first();
    if (n.n >= 20) fail(409, 'too_many', 'Ko‘pi bilan 20 ta aksiya');
    const title = text(body.title, 80) || (kind === 'percent' ? value + '% chegirma' : kind === 'amount' ? value + ' so‘m chegirma' : 'Bepul yetkazish');
    const starts = body.starts_at ? int(body.starts_at, null) : null, ends = body.ends_at ? int(body.ends_at, null) : null;
    if (starts && ends && starts > ends) fail(400, 'bad_dates', 'Sana noto‘g‘ri');
    const res = await db.prepare('INSERT INTO eats_offers (restaurant_id, code, title, kind, value, min_order, starts_at, ends_at, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)')
      .bind(r.id, code, title, kind, value, Math.max(0, int(body.min_order, 0)), starts, ends).run()
      .catch((e) => (/UNIQUE/.test(String(e?.message)) ? fail(409, 'exists', 'Bu kod band') : Promise.reject(e)));
    restChanged(env, r.id);
    return json({ id: res.meta.last_row_id }, 201);
  }
  const ox = p.match(/^\/v1\/owner\/eats\/offers\/(\d+)$/);
  if (ox) {
    const o = await db.prepare('SELECT o.* FROM eats_offers o JOIN eats_restaurants r ON r.id = o.restaurant_id WHERE o.id = ? AND r.owner_id = ?').bind(Number(ox[1]), user.id).first();
    if (!o) fail(404, 'not_found', 'Aksiya topilmadi');
    if (m === 'PUT') {
      await db.prepare('UPDATE eats_offers SET is_active = ? WHERE id = ?').bind(flag(body.is_active), o.id).run();
      restChanged(env, o.restaurant_id);
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      // an offer used by orders is switched off (the orders point at it), one never used goes
      const used = await db.prepare('SELECT 1 AS x FROM eats_orders WHERE offer_id = ? LIMIT 1').bind(o.id).first().catch(() => ({ x: 1 }));
      if (used) await db.prepare('UPDATE eats_offers SET is_active = 0 WHERE id = ?').bind(o.id).run();
      else await db.prepare('DELETE FROM eats_offers WHERE id = ?').bind(o.id).run();
      restChanged(env, o.restaurant_id);
      return json({ ok: true, hidden: !!used });
    }
  }
  return null;
}

const photoIdOf = (url) => {
  const mt = /\/ephoto\/(\d+)$/.exec(String(url || ''));
  return mt ? Number(mt[1]) : null;
};
const b64 = (buf) => {
  let s = '';
  const a = new Uint8Array(buf);
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(s);
};

/**
 * POST /v1/owner/eats/photo?restaurant=<id>&for=cover|logo  or  ?item=<id>: the picture as the body (jpeg, png or webp, < 800 KB).
 * The restaurant's image / logo or the dish's image becomes its address (/ephoto/<id>); the old one is deleted.
 */
export async function eatsOwnerPhoto(env, user, url, req) {
  const db = env.DB;
  const mime = (req.headers.get('Content-Type') || '').split(';')[0].trim();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) fail(400, 'bad_type', 'Rasm jpeg, png yoki webp bo‘lsin');
  const itemId = url.searchParams.get('item');
  const target = itemId ? await myItem(db, user, itemId) : await mine(db, user, url.searchParams.get('restaurant'));
  const col = itemId ? 'image' : url.searchParams.get('for') === 'logo' ? 'logo' : 'image';
  const buf = await req.arrayBuffer();
  if (buf.byteLength < 100) fail(400, 'empty', 'Rasm bo‘sh');
  if (buf.byteLength > MAX_PHOTO) fail(413, 'too_big', 'Rasm 800 KB dan kichik bo‘lsin');
  const restaurantId = itemId ? target.restaurant_id : target.id;
  const res = await db.prepare('INSERT INTO eats_photos (restaurant_id, mime, data, created_at) VALUES (?, ?, ?, ?)').bind(restaurantId, mime, b64(buf), now()).run();
  const address = url.origin + '/ephoto/' + res.meta.last_row_id;
  const old = photoIdOf(target[col]);
  await db.batch([
    db.prepare(`UPDATE ${itemId ? 'eats_items' : 'eats_restaurants'} SET ${col} = ? WHERE id = ?`).bind(address, target.id),
    db.prepare('DELETE FROM eats_photos WHERE id = ? AND restaurant_id = ?').bind(old ?? 0, restaurantId),
  ]);
  if (itemId) itemChanged(env, target.id);
  else restChanged(env, restaurantId);
  return { url: address };
}

export async function ephotoGet(env, id) {
  const r = await env.DB.prepare('SELECT mime, data FROM eats_photos WHERE id = ?').bind(id).first();
  if (!r) fail(404, 'not_found', 'Rasm yo‘q');
  const bin = atob(r.data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return new Response(out, { headers: { 'Content-Type': r.mime, 'Cache-Control': 'public, max-age=604800, immutable' } });
}
