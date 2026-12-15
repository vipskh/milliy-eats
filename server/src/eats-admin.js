// Eats for the admin (called from admin.js after the password check): restaurants, menus, deals, orders, the restaurants' wallets and the reports.
import { advanceOrder } from './eats.js';
import { dispatchCourier } from './eats-courier.js';
import { allRestsChanged, itemChanged, itemGone, restChanged, sectionsChanged } from './eats-live.js';
import { eatsOwnerBuild, ownerRestaurants } from './eats-owner.js';
import { createEatsSubPayment } from './click.js';
import { eatsSubView, eatsTrial } from './eatssub.js';
import { push } from './push.js';
import { fail, haversine, json, loadSettings, normPhone, now } from './lib.js';

const int = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);
const flag = (v) => (v === false || v === 0 || v === '0' ? 0 : 1);
const text = (v, n) => String(v ?? '').trim().slice(0, n);
const slugOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'restoran';

const RESTAURANT_FIELDS = ['name', 'image', 'logo', 'phone', 'address', 'lat', 'lng', 'time_min', 'time_max', 'min_order', 'price_level', 'opens_min', 'closes_min', 'work_days', 'is_open', 'is_active', 'pickup', 'commission_pct', 'owner_id'];
const NUMERIC = new Set(['lat', 'lng', 'time_min', 'time_max', 'min_order', 'price_level', 'opens_min', 'closes_min', 'work_days', 'commission_pct', 'owner_id']);
const FLAGS = new Set(['is_open', 'is_active', 'pickup']);


/** A dish's chosen titles ("Katta · Avokado · Feta") told apart: its size (one of the dish's size titles, `sizes` joined by |) and the extras. */
function splitOptions(options, sizes) {
  const sz = new Set(String(sizes ?? '').split('|').filter(Boolean));
  const parts = String(options ?? '').split(' · ').map((x) => x.trim()).filter(Boolean);
  return { size: parts.find((x) => sz.has(x)) ?? null, extras: parts.filter((x) => !sz.has(x)) };
}
async function setCuisines(db, restaurantId, codes) {
  if (!Array.isArray(codes)) return;
  const rows = codes.length ? (await db.prepare(`SELECT id FROM eats_cuisines WHERE code IN (${codes.map(() => '?').join(',')})`).bind(...codes.map(String)).all()).results : [];
  await db.batch([
    db.prepare('DELETE FROM eats_restaurant_cuisines WHERE restaurant_id = ?').bind(restaurantId),
    ...rows.map((c, i) => db.prepare('INSERT INTO eats_restaurant_cuisines (restaurant_id, cuisine_id, sort) VALUES (?, ?, ?)').bind(restaurantId, c.id, (i + 1) * 10)),
  ]);
}

/** Only the fields that were sent, converted to what the column holds; a bad value is a 400, not a database error. */
function pick(body, fields) {
  const out = {};
  for (const f of fields) {
    if (body[f] === undefined) continue;
    if (FLAGS.has(f)) out[f] = flag(body[f]);
    else if (NUMERIC.has(f)) {
      const n = Number(body[f]);
      if (!Number.isFinite(n)) fail(400, 'bad_' + f, f + ' noto‘g‘ri');
      out[f] = f === 'owner_id' && body[f] === null ? null : n;
    } else out[f] = text(body[f], f === 'image' || f === 'logo' ? 400 : 200);
  }
  return out;
}

const constraint = (fn) => fn().catch((e) => {
  if (/SQLITE_CONSTRAINT/.test(String(e?.message))) fail(400, 'constraint', 'Qiymat bazaning qoidasiga mos kelmaydi: ' + String(e.message).replace(/^.*?(CHECK|UNIQUE|FOREIGN KEY|NOT NULL)[^:]*:?\s*/i, '$1 ').slice(0, 120));
  throw e;
});

export async function eatsAdminRoute(env, req, url) {
  const db = env.DB;
  const m = req.method;
  const parts = url.pathname.slice('/admin/api/eats/'.length).split('/').filter(Boolean).map(decodeURIComponent);
  const body = m === 'POST' || m === 'PUT' || m === 'PATCH' ? await req.json().catch(() => fail(400, 'bad_json', 'JSON noto‘g‘ri')) : {};
  const [what, id, sub] = parts;
  const num = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : fail(404, 'not_found', 'Topilmadi'); };

  // ---- restaurants
  if (what === 'restaurants' && !id && m === 'GET') {
    const { results } = await db.prepare(`SELECT r.*, COALESCE(g.review_count, 0) AS review_count, g.rating_avg, (SELECT phone FROM users WHERE id = r.owner_id) AS owner_phone,
        (SELECT eats_sub_until FROM users WHERE id = r.owner_id) AS owner_sub_until,
        (SELECT COUNT(*) FROM eats_orders o WHERE o.restaurant_id = r.id) AS orders,
        (SELECT group_concat(c.code) FROM eats_restaurant_cuisines rc JOIN eats_cuisines c ON c.id = rc.cuisine_id WHERE rc.restaurant_id = r.id) AS cuisines
      FROM eats_restaurants r LEFT JOIN eats_ratings g ON g.restaurant_id = r.id ORDER BY r.id`).all();
    // sub_expired: its owner's subscription ran out while subscriptions are on, so the customers do not see it (eatssub.js)
    const subsOn = !!(await loadSettings(db)).eats_subs, t = now();
    for (const r of results) r.sub_expired = subsOn && r.owner_id != null && (r.owner_sub_until ?? 0) <= t;
    return json({ restaurants: results, cuisines: (await db.prepare('SELECT * FROM eats_cuisines ORDER BY sort, id').all()).results });
  }
  if (what === 'restaurants' && !id && m === 'POST') {
    const f = pick(body, RESTAURANT_FIELDS);
    if (!f.name || f.lat === undefined || f.lng === undefined) fail(400, 'bad_restaurant', 'Nom va joylashuv kerak');
    // no commission: restaurants pay a subscription (eatssub.js)
    if (f.commission_pct === undefined) f.commission_pct = 0;
    const t = now();
    const slug = text(body.slug, 60) ? slugOf(body.slug) : slugOf(f.name);
    const taken = await db.prepare('SELECT 1 AS x FROM eats_restaurants WHERE slug = ?').bind(slug).first();
    const cols = ['slug', 'created_at', 'updated_at', ...Object.keys(f)];
    const res = await constraint(() => db.prepare(`INSERT INTO eats_restaurants (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
      .bind(taken ? slug + '-' + t : slug, t, t, ...Object.values(f)).run());
    await setCuisines(db, res.meta.last_row_id, body.cuisines);
    restChanged(env, res.meta.last_row_id);
    return json({ id: res.meta.last_row_id }, 201);
  }
  if (what === 'restaurants' && id && !sub && m === 'PUT') {
    const rid = num(id);
    const f = pick(body, RESTAURANT_FIELDS);
    // the owner by his phone (Milliy Admin in the passenger app): he signs in to Milliy Biznes with it; '' takes the restaurant from him
    if (body.owner_phone !== undefined) {
      if (String(body.owner_phone).trim() === '') f.owner_id = null;
      else {
        const phone = normPhone(body.owner_phone);
        if (!phone) fail(400, 'bad_phone', 'Telefon raqami noto‘g‘ri');
        await db.prepare('INSERT INTO users (phone, name, created_at) VALUES (?, ?, ?) ON CONFLICT(phone) DO NOTHING').bind(phone, '', now()).run();
        f.owner_id = (await db.prepare('SELECT id FROM users WHERE phone = ?').bind(phone).first()).id;
      }
    }
    // the owner's application (Milliy Biznes): approved = it is shown to customers; rejected = he is told why and can correct it
    let told = null;
    if (body.review !== undefined) {
      if (!['approved', 'rejected', 'pending'].includes(body.review)) fail(400, 'bad_review', 'review: approved, rejected yoki pending');
      f.review = body.review;
      f.review_note = text(body.review_note, 200);
      if (body.review === 'approved' && body.is_active === undefined) f.is_active = 1;
      if (body.review !== 'approved') f.is_active = 0;
      told = body.review;
    }
    const keys = Object.keys(f);
    if (keys.length) {
      const res = await constraint(() => db.prepare(`UPDATE eats_restaurants SET ${keys.map((k) => k + ' = ?').join(', ')}, updated_at = ? WHERE id = ?`).bind(...Object.values(f), now(), rid).run());
      if (!res.meta.changes) fail(404, 'not_found', 'Restoran topilmadi');
    }
    await setCuisines(db, rid, body.cuisines);
    if (told && told !== 'pending') {
      const r = await db.prepare('SELECT owner_id, name FROM eats_restaurants WHERE id = ?').bind(rid).first();
      if (r?.owner_id) push(r.owner_id, 'biznes', told === 'approved' ? 'Restoran tasdiqlandi' : 'Ariza qaytarildi', told === 'approved' ? r.name + ' endi Milliy Eats’da' : f.review_note || r.name, { type: 'eats_review', restaurant_id: rid });
    }
    // a restaurant given to an owner, or his first approved one: the subscription's free days start now (once)
    if (f.owner_id) await eatsTrial(db, f.owner_id);
    if (told === 'approved') {
      const ow = await db.prepare('SELECT owner_id FROM eats_restaurants WHERE id = ?').bind(rid).first();
      if (ow?.owner_id) await eatsTrial(db, ow.owner_id);
    }
    // approved, switched off or edited: the customers near see it at once (a new one appears, a switched-off one goes)
    restChanged(env, rid);
    return json({ ok: true });
  }
  if (what === 'restaurants' && id && sub === 'menu' && m === 'GET') {
    const rid = num(id);
    const [sections, items, options] = await Promise.all([
      db.prepare('SELECT * FROM eats_sections WHERE restaurant_id = ? ORDER BY sort, id').bind(rid).all(),
      db.prepare('SELECT * FROM eats_items WHERE restaurant_id = ? ORDER BY sort, id').bind(rid).all(),
      db.prepare('SELECT o.* FROM eats_item_options o JOIN eats_items i ON i.id = o.item_id WHERE i.restaurant_id = ? ORDER BY o.sort, o.id').bind(rid).all(),
    ]);
    return json({ sections: sections.results, items: items.results, options: options.results });
  }
  if (what === 'restaurants' && id && sub === 'sections' && m === 'POST') {
    const title = text(body.title, 80);
    if (!title) fail(400, 'bad_title', 'Bo‘lim nomi kerak');
    const res = await constraint(() => db.prepare('INSERT INTO eats_sections (restaurant_id, title, sort) VALUES (?, ?, ?)').bind(num(id), title, int(body.sort, 100)).run());
    sectionsChanged(env, num(id));
    return json({ id: res.meta.last_row_id }, 201);
  }
  if (what === 'restaurants' && id && sub === 'wallet' && m === 'POST') {
    const amount = int(body.amount, 0);
    const kind = ['topup', 'adjustment'].includes(body.kind) ? body.kind : 'topup';
    if (!amount || (kind === 'topup' && amount < 0)) fail(400, 'bad_amount', 'Summa noto‘g‘ri');
    await constraint(() => db.prepare('INSERT INTO eats_wallet_entries (restaurant_id, kind, amount, note, created_at) VALUES (?, ?, ?, ?, ?)').bind(num(id), kind, amount, text(body.note, 200), now()).run());
    return json({ balance: (await db.prepare('SELECT wallet_balance FROM eats_restaurants WHERE id = ?').bind(num(id)).first())?.wallet_balance });
  }

  // ---- menu items
  if (what === 'restaurants' && id && sub === 'items' && m === 'POST') {
    const rid = num(id);
    const name = text(body.name, 120);
    if (!name || !Number.isInteger(Number(body.price))) fail(400, 'bad_item', 'Nom va narx kerak');
    const res = await constraint(() => db.prepare('INSERT INTO eats_items (restaurant_id, section_id, name, description, price, image, tag, is_available, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(rid, body.section_id ? int(body.section_id, null) : null, name, text(body.description, 400), Number(body.price), text(body.image, 400), text(body.tag, 30), flag(body.is_available ?? 1), int(body.sort, 100)).run());
    const itemId = res.meta.last_row_id;
    for (const o of Array.isArray(body.options) ? body.options : []) {
      await constraint(() => db.prepare('INSERT INTO eats_item_options (item_id, kind, title, price_delta, is_default, sort) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(itemId, text(o.kind, 10), text(o.title, 80), int(o.price_delta, 0), flag(o.is_default ?? 0), int(o.sort, 100)).run());
    }
    itemChanged(env, itemId);
    return json({ id: itemId }, 201);
  }
  if (what === 'items' && id && m === 'PUT') {
    const f = {};
    if (body.name !== undefined) f.name = text(body.name, 120);
    if (body.description !== undefined) f.description = text(body.description, 400);
    if (body.price !== undefined) f.price = Number(body.price);
    if (body.image !== undefined) f.image = text(body.image, 400);
    if (body.tag !== undefined) f.tag = text(body.tag, 30);
    if (body.is_available !== undefined) f.is_available = flag(body.is_available);
    if (body.section_id !== undefined) f.section_id = body.section_id === null ? null : int(body.section_id, null);
    if (body.sort !== undefined) f.sort = int(body.sort, 100);
    const keys = Object.keys(f);
    if (!keys.length) fail(400, 'nothing', 'O‘zgartirish yo‘q');
    const res = await constraint(() => db.prepare(`UPDATE eats_items SET ${keys.map((k) => k + ' = ?').join(', ')} WHERE id = ?`).bind(...Object.values(f), num(id)).run());
    if (!res.meta.changes) fail(404, 'not_found', 'Taom topilmadi');
    itemChanged(env, num(id));
    return json({ ok: true });
  }
  if (what === 'items' && id && m === 'DELETE') {
    // the receipts of past orders keep the name and the price (eats_order_items.item_id becomes NULL)
    const it = await db.prepare('SELECT restaurant_id FROM eats_items WHERE id = ?').bind(num(id)).first();
    await db.prepare('DELETE FROM eats_items WHERE id = ?').bind(num(id)).run();
    if (it) itemGone(env, it.restaurant_id, num(id));
    return json({ ok: true });
  }

  // ---- deals and promo codes
  if (what === 'offers' && !id && m === 'GET') return json({ offers: (await db.prepare('SELECT * FROM eats_offers ORDER BY id').all()).results });
  if (what === 'offers' && !id && m === 'POST') {
    const code = text(body.code, 30) || null;
    const res = await constraint(() => db.prepare('INSERT INTO eats_offers (restaurant_id, code, title, kind, value, min_order, starts_at, ends_at, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(body.restaurant_id ? int(body.restaurant_id, null) : null, code, text(body.title, 80) || 'Chegirma', text(body.kind, 20), int(body.value, 0), int(body.min_order, 0),
        body.starts_at ? int(body.starts_at, null) : null, body.ends_at ? int(body.ends_at, null) : null, flag(body.is_active ?? 1)).run());
    if (body.restaurant_id) restChanged(env, int(body.restaurant_id, 0));
    else allRestsChanged(env);
    return json({ id: res.meta.last_row_id }, 201);
  }
  if (what === 'offers' && id && m === 'PUT') {
    if (body.is_active === undefined) fail(400, 'nothing', 'Faqat is_active o‘zgaradi');
    await db.prepare('UPDATE eats_offers SET is_active = ? WHERE id = ?').bind(flag(body.is_active), num(id)).run();
    const of = await db.prepare('SELECT restaurant_id FROM eats_offers WHERE id = ?').bind(num(id)).first();
    if (of?.restaurant_id) restChanged(env, of.restaurant_id);
    else if (of) allRestsChanged(env);
    return json({ ok: true });
  }

  // ---- orders: the restaurant's side (accept, ready) and cancelling
  if (what === 'orders' && !id && m === 'GET') {
    const status = url.searchParams.get('status');
    const rid = int(url.searchParams.get('restaurant_id'), 0);
    const where = [];
    const args = [];
    if (status) { where.push('o.status = ?'); args.push(status); }
    if (rid) { where.push('o.restaurant_id = ?'); args.push(rid); }
    const { results } = await db.prepare(`SELECT o.id, o.number, o.status, o.total, o.subtotal, o.created_at, o.booking_id, r.name AS restaurant, u.phone,
        (SELECT group_concat(i.name || CASE WHEN i.qty > 1 THEN ' ×' || i.qty ELSE '' END, ', ') FROM eats_order_items i WHERE i.order_id = o.id) AS items
      FROM eats_orders o JOIN eats_restaurants r ON r.id = o.restaurant_id JOIN users u ON u.id = o.user_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY o.id DESC LIMIT 100`).bind(...args).all();
    return json({ orders: results });
  }
  if (what === 'orders' && id && !sub && m === 'GET') {
    const o = await db.prepare(`SELECT o.id, o.number, o.status, o.subtotal, o.delivery_fee, o.service_fee, o.tip, o.discount, o.total, o.note, o.utensils, o.address, o.address_details, o.created_at, r.name AS restaurant, u.phone
      FROM eats_orders o JOIN eats_restaurants r ON r.id = o.restaurant_id JOIN users u ON u.id = o.user_id WHERE o.id = ?`).bind(num(id)).first();
    if (!o) fail(404, 'not_found', 'Buyurtma topilmadi');
    const items = (await db.prepare('SELECT name, options, unit_price, qty, note FROM eats_order_items WHERE order_id = ? ORDER BY id').bind(o.id).all()).results;
    return json({ order: o, items });
  }
  if (what === 'orders' && id && sub === 'status' && m === 'POST') {
    const o = await db.prepare('SELECT * FROM eats_orders WHERE id = ?').bind(num(id)).first();
    if (!o) fail(404, 'not_found', 'Buyurtma topilmadi');
    await advanceOrder(env, o, String(body.status ?? ''), body.reason);
    return json({ order: await db.prepare('SELECT id, number, status FROM eats_orders WHERE id = ?').bind(o.id).first() });
  }

  // a courier is looked for once more (after the tries ran out)
  if (what === 'orders' && id && sub === 'dispatch' && m === 'POST') {
    const bid = await dispatchCourier(env, num(id), true);
    if (!bid) fail(409, 'not_waiting', 'Buyurtma kuryer kutmayapti (READY va kuryersiz bo‘lishi kerak)');
    return json({ booking_id: bid });
  }

  // the five nearest free couriers within km (15 by default) of a point: who could take an order from there
  if (what === 'couriers-near' && m === 'GET') {
    const lat = Number(url.searchParams.get('lat')), lng = Number(url.searchParams.get('lng'));
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) fail(400, 'bad_point', 'Joylashuv noto‘g‘ri');
    const km = Math.min(50, Math.max(1, Number(url.searchParams.get('km')) || 15));
    const dLat = km / 111, dLng = km / (111 * Math.cos((lat * Math.PI) / 180));
    const { results } = await db.prepare(`SELECT d.user_id, u.name, u.phone, d.plate, d.lat, d.lng, d.located_at FROM drivers d JOIN users u ON u.id = d.user_id
      JOIN driver_classes k ON k.user_id = d.user_id AND k.kind = 'delivery' AND k.status = 'approved' AND k.off = 0
      WHERE d.status = 'online' AND d.verified = 1 AND d.blocked = 0 AND u.blocked = 0 AND d.lat BETWEEN ? AND ? AND d.lng BETWEEN ? AND ?`)
      .bind(lat - dLat, lat + dLat, lng - dLng, lng + dLng).all();
    const near = results.map((c) => ({ ...c, distance_m: Math.round(haversine(lat, lng, c.lat, c.lng)) })).filter((c) => c.distance_m <= km * 1000).sort((a, b) => a.distance_m - b.distance_m).slice(0, 5);
    return json({ couriers: near });
  }

  // ---- reports: the views of migration 0041
  if (what === 'reports' && m === 'GET') {
    const [ratings, revenue, open, stages] = await Promise.all([
      db.prepare('SELECT g.*, r.name FROM eats_ratings g JOIN eats_restaurants r ON r.id = g.restaurant_id ORDER BY g.rating_avg DESC, g.review_count DESC').all(),
      db.prepare('SELECT * FROM eats_daily_revenue ORDER BY day DESC, revenue DESC LIMIT 100').all(),
      db.prepare('SELECT * FROM eats_open_orders ORDER BY created_at DESC').all(),
      db.prepare('SELECT * FROM eats_stage_minutes ORDER BY order_id DESC LIMIT 100').all(),
    ]);
    return json({ ratings: ratings.results, daily_revenue: revenue.results, open_orders: open.results, stage_minutes: stages.results });
  }
  fail(404, 'not_found', 'Topilmadi');
}

// ---------------------------------------------------------------- the restaurant owner's phone (Milliy Biznes): his orders and switches
/** Statuses an owner may set: he accepts, says it is ready, or declines; the courier moves it from there. A pickup order (no courier)
 * the owner closes himself: DELIVERED, "the customer took it". */
const OWNER_STATUSES = ['ACCEPTED', 'READY', 'CANCELLED'];

export async function eatsOwnerRoute(env, user, p, m, body, url) {
  const db = env.DB;
  if (p === '/v1/owner/eats/restaurants' && m === 'GET') return json(await ownerRestaurants(db, user));
  // the subscription (instead of a commission): what it is now, and paying a week or a month on Click's page
  if (p === '/v1/owner/eats/sub' && m === 'GET') return json(await eatsSubView(db, user.id));
  if (p === '/v1/owner/eats/sub/pay' && m === 'POST') return json(await createEatsSubPayment(env, user, url.origin, body.plan), 201);
  // applying, editing, the sections, the dishes and the menu (src/eats-owner.js)
  const built = await eatsOwnerBuild(env, user, p, m, body);
  if (built) return built;
  // the history: delivered and cancelled orders, 30 at a time, older than ?before=<id>
  if (p === '/v1/owner/eats/orders' && m === 'GET' && url?.searchParams.get('history')) {
    const before = int(url.searchParams.get('before'), 0);
    const { results } = await db.prepare(`SELECT o.id, o.number, o.status, o.subtotal, o.total, o.created_at, o.delivered_at, o.cancelled_at, o.restaurant_id, o.mode,
        (SELECT group_concat(i.name || CASE WHEN i.qty > 1 THEN ' ×' || i.qty ELSE '' END, ', ') FROM eats_order_items i WHERE i.order_id = o.id) AS items
      FROM eats_orders o JOIN eats_restaurants r ON r.id = o.restaurant_id
      WHERE r.owner_id = ? AND o.status IN ('DELIVERED', 'CANCELLED') ${before ? 'AND o.id < ?' : ''} ORDER BY o.id DESC LIMIT 30`).bind(...(before ? [user.id, before] : [user.id])).all();
    return json({ orders: results, more: results.length === 30 });
  }
  // one order: what was ordered with its prices, the fees, the steps and the review; the customer's phone only while it is in progress
  const od = p.match(/^\/v1\/owner\/eats\/orders\/(\d+)$/);
  if (od && m === 'GET') {
    const o = await db.prepare(`SELECT o.id, o.number, o.status, o.payment, o.subtotal, o.delivery_fee, o.service_fee, o.tip, o.discount, o.total, o.note, o.utensils,
        o.cancel_reason, o.created_at, o.accepted_at, o.ready_at, o.picked_at, o.delivered_at, o.cancelled_at, o.restaurant_id, o.mode, r.name AS restaurant, r.commission_pct, u.phone, u.name AS customer
      FROM eats_orders o JOIN eats_restaurants r ON r.id = o.restaurant_id JOIN users u ON u.id = o.user_id WHERE o.id = ? AND r.owner_id = ?`).bind(Number(od[1]), user.id).first();
    if (!o) fail(404, 'not_found', 'Buyurtma topilmadi');
    const [items, events, review] = await Promise.all([
      // the dish's size titles, so the kitchen sees which chosen line is the size and which are the extras
      db.prepare("SELECT i.name, i.options, i.unit_price, i.qty, i.note, (SELECT group_concat(x.title, '|') FROM eats_item_options x WHERE x.item_id = i.item_id AND x.kind = 'size') AS sizes FROM eats_order_items i WHERE i.order_id = ? ORDER BY i.id").bind(o.id).all(),
      db.prepare('SELECT status, at FROM eats_order_events WHERE order_id = ? ORDER BY id').bind(o.id).all(),
      db.prepare('SELECT rating, text, created_at FROM eats_reviews WHERE order_id = ?').bind(o.id).first(),
    ]);
    const open = !['DELIVERED', 'CANCELLED'].includes(o.status);
    const dishes = items.results.map(({ sizes, ...it }) => ({ ...it, ...splitOptions(it.options, sizes) }));
    return json({ order: { ...o, phone: open ? o.phone : null, customer: String(o.customer || '').split(' ')[0] }, items: dishes, events: events.results, review: review ?? null });
  }
  // the restaurant's wallet: the balance, the commission and the last 60 lines of the ledger
  const ow = p.match(/^\/v1\/owner\/eats\/restaurants\/(\d+)\/wallet$/);
  if (ow && m === 'GET') {
    const r = await db.prepare('SELECT id, wallet_balance, commission_pct FROM eats_restaurants WHERE id = ? AND owner_id = ?').bind(Number(ow[1]), user.id).first();
    if (!r) fail(404, 'not_found', 'Restoran topilmadi');
    const { results } = await db.prepare(`SELECT e.id, e.kind, e.amount, e.note, e.created_at, o.number FROM eats_wallet_entries e LEFT JOIN eats_orders o ON o.id = e.order_id
      WHERE e.restaurant_id = ? ORDER BY e.id DESC LIMIT 60`).bind(r.id).all();
    return json({ balance: r.wallet_balance, commission_pct: r.commission_pct, entries: results });
  }
  // the restaurant's numbers: today, the last 14 days of sales (Tashkent time), the stars and the last reviews, and how long the steps take
  const st = p.match(/^\/v1\/owner\/eats\/restaurants\/(\d+)\/stats$/);
  if (st && m === 'GET') {
    const r = await db.prepare('SELECT id FROM eats_restaurants WHERE id = ? AND owner_id = ?').bind(Number(st[1]), user.id).first();
    if (!r) fail(404, 'not_found', 'Restoran topilmadi');
    const dayStart = Math.floor((now() + 18000) / 86400) * 86400 - 18000;
    const [today, days, rating, reviews, stages] = await Promise.all([
      db.prepare(`SELECT COUNT(*) AS orders, SUM(status = 'DELIVERED') AS delivered, SUM(status = 'CANCELLED') AS cancelled,
          COALESCE(SUM(CASE WHEN status = 'DELIVERED' THEN subtotal END), 0) AS revenue FROM eats_orders WHERE restaurant_id = ? AND created_at >= ?`).bind(r.id, dayStart).first(),
      db.prepare(`SELECT day, orders, revenue, avg_order FROM eats_daily_revenue WHERE restaurant_id = ? AND day >= date(?, 'unixepoch') ORDER BY day`).bind(r.id, dayStart + 18000 - 13 * 86400).all(),
      db.prepare('SELECT review_count, rating_avg FROM eats_ratings WHERE restaurant_id = ?').bind(r.id).first(),
      db.prepare(`SELECT v.rating, v.text, v.created_at, o.number FROM eats_reviews v JOIN eats_orders o ON o.id = v.order_id WHERE o.restaurant_id = ? ORDER BY v.id DESC LIMIT 5`).bind(r.id).all(),
      db.prepare(`SELECT ROUND(AVG(wait_for_restaurant), 1) AS wait, ROUND(AVG(cooking), 1) AS cooking, ROUND(AVG(courier), 1) AS courier
        FROM (SELECT * FROM eats_stage_minutes WHERE restaurant_id = ? ORDER BY order_id DESC LIMIT 50)`).bind(r.id).first(),
    ]);
    return json({ today, days: days.results, rating: rating ?? { review_count: 0, rating_avg: null }, reviews: reviews.results, stages });
  }
  if (p === '/v1/owner/eats/orders' && m === 'GET') {
    const { results } = await db.prepare(`SELECT o.id, o.number, o.status, o.subtotal, o.total, o.note, o.utensils, o.created_at, o.restaurant_id, o.booking_id, o.mode
      FROM eats_orders o JOIN eats_restaurants r ON r.id = o.restaurant_id WHERE r.owner_id = ? ORDER BY (o.status IN ('PLACED', 'ACCEPTED', 'READY')) DESC, o.id DESC LIMIT 60`).bind(user.id).all();
    const ids = results.map((o) => o.id);
    const items = ids.length ? (await db.prepare(`SELECT i.order_id, i.name, i.options, i.qty, i.note, (SELECT group_concat(x.title, '|') FROM eats_item_options x WHERE x.item_id = i.item_id AND x.kind = 'size') AS sizes FROM eats_order_items i WHERE i.order_id IN (${ids.map(() => '?').join(',')}) ORDER BY i.id`).bind(...ids).all()).results : [];
    return json({ orders: results.map((o) => ({ ...o, items: items.filter((i) => i.order_id === o.id).map(({ name, options, qty, note, sizes }) => ({ name, options, qty, note, ...splitOptions(options, sizes) })) })) });
  }
  const os = p.match(/^\/v1\/owner\/eats\/orders\/(\d+)\/status$/);
  if (os && m === 'POST') {
    const o = await db.prepare('SELECT o.* FROM eats_orders o JOIN eats_restaurants r ON r.id = o.restaurant_id WHERE o.id = ? AND r.owner_id = ?').bind(Number(os[1]), user.id).first();
    if (!o) fail(404, 'not_found', 'Buyurtma topilmadi');
    if (!(OWNER_STATUSES.includes(body.status) || (body.status === 'DELIVERED' && o.mode === 'pickup'))) fail(400, 'bad_status', 'Qabul qilish, tayyor yoki rad etish');
    // he may decline a new order and cancel an accepted or ready one, not one a courier already has (ASSIGNED, PICKED)
    if (body.status === 'CANCELLED' && !['PLACED', 'ACCEPTED', 'READY'].includes(o.status)) fail(409, 'courier_has_it', 'Kuryer buyurtmani olgan: bekor qilib bo‘lmaydi');
    // the reason he chose (the customer sees it); without one, the old words
    const reason = String(body.reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    await advanceOrder(env, o, body.status, reason || 'Restoran rad etdi');
    return json({ order: await db.prepare('SELECT id, number, status FROM eats_orders WHERE id = ?').bind(o.id).first() });
  }
  const op = p.match(/^\/v1\/owner\/eats\/restaurants\/(\d+)\/open$/);
  if (op && m === 'POST') {
    const res = await db.prepare('UPDATE eats_restaurants SET is_open = ?, updated_at = ? WHERE id = ? AND owner_id = ?').bind(flag(body.is_open), now(), Number(op[1]), user.id).run();
    if (!res.meta.changes) fail(404, 'not_found', 'Restoran topilmadi');
    restChanged(env, Number(op[1]));
    return json({ ok: true });
  }
  const oi = p.match(/^\/v1\/owner\/eats\/items\/(\d+)$/);
  if (oi && m === 'PUT') {
    const res = await db.prepare('UPDATE eats_items SET is_available = ? WHERE id = ? AND restaurant_id IN (SELECT id FROM eats_restaurants WHERE owner_id = ?)').bind(flag(body.is_available), Number(oi[1]), user.id).run();
    if (!res.meta.changes) fail(404, 'not_found', 'Taom topilmadi');
    itemChanged(env, Number(oi[1]));
    return json({ ok: true });
  }
  fail(404, 'not_found', 'Topilmadi');
}
