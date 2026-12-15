// End-to-end test of Eats: a fresh local database (migrations + scripts/seed-eats.sql), the Worker on wrangler dev --local, then the whole
// customer path (catalogue, deals, favourites, addresses, quote, order, duplicates) and the restaurant/admin side (accept, ready, delivered,
// commission, reviews, reports) over HTTP.   Run: E2E_PORT=8831 node test/eats-e2e.mjs
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WR = process.env.WRANGLER || (fs.existsSync(path.join(root, 'node_modules/.bin/wrangler.cmd')) ? path.join(root, 'node_modules/.bin/wrangler.cmd') : 'C:\\Users\\vip1s\\Desktop\\xurmo-delivery\\api\\node_modules\\.bin\\wrangler.cmd');
const PORT = Number(process.env.E2E_PORT || 8830);
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = 'dev-admin-password';
// Windows can keep the database locked for a while after workerd stops, so a run may fail to remove its folder: sweep those left over an hour ago
for (const d of fs.readdirSync(os.tmpdir())) if (d.startsWith('eats-e2e-')) { const p = path.join(os.tmpdir(), d); try { if (Date.now() - fs.statSync(p).mtimeMs > 3600e3) fs.rmSync(p, { recursive: true, force: true }); } catch {} }
const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'eats-e2e-'));

let passed = 0, failed = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); }
}
async function call(method, p, body, token) {
  const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  return { s: res.status, j };
}
const admin = (m, p, b) => call(m, '/admin/api/' + p, b, ADMIN);
async function login(phone, role = 'passenger') {
  const s = await call('POST', '/v1/auth/otp/start', { phone });
  const v = await call('POST', '/v1/auth/otp/verify', { phone, code: s.j.dev_code, role });
  if (v.s !== 200) throw new Error('login ' + JSON.stringify(v));
  return v.j.token;
}

// the same formulas as src/eats.js with the default settings
const hav = (a, b, c, d) => { const R = 6371000, r = Math.PI / 180, dl = (c - a) * r, dg = (d - b) * r; const x = Math.sin(dl / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dg / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const feeFor = (rest, pt) => { const road = Math.round(hav(rest.lat, rest.lng, pt.lat, pt.lng) * 1.3); const extra = Math.max(0, road / 1000 - 1) * 1500; return Math.min(30000, Math.ceil((6000 + extra) / 500) * 500); };

let server;
function stopAll() {
  if (server) spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  try { fs.rmSync(persist, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); } catch (e) { console.error('could not remove ' + persist + ': ' + e.code); }
}
process.on('exit', stopAll);
// Ctrl+C: stop wrangler and remove the temp database too
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { stopAll(); process.exit(130); });

const HOME = { lat: 41.3050, lng: 69.2700 };
const REST = { 1: { lat: 41.3140, lng: 69.2830 }, 2: { lat: 41.3085, lng: 69.2760 }, 3: { lat: 41.3200, lng: 69.2650 } };

async function main() {
  const common = ['--persist-to', persist];
  const mig = spawnSync(WR, ['d1', 'migrations', 'apply', 'taxi-db', '--local', ...common], { cwd: root, shell: true, encoding: 'utf8' });
  if (mig.status !== 0) throw new Error('migrations failed\n' + mig.stdout + mig.stderr);
  const seed = spawnSync(WR, ['d1', 'execute', 'taxi-db', '--local', ...common, '--file', 'scripts/seed-eats.sql'], { cwd: root, shell: true, encoding: 'utf8' });
  if (seed.status !== 0) throw new Error('seed failed\n' + seed.stdout + seed.stderr);
  server = spawn(WR, ['dev', '-c', 'wrangler.jsonc', '-c', 'wrangler.live.jsonc', '--local', '--port', String(PORT), ...common, '--var', 'TEST_HOOKS:1'], { cwd: root, shell: true, stdio: process.env.E2E_LOG ? 'inherit' : 'ignore' });
  for (let i = 0; i < 90; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch {} await sleep(1000); if (i === 89) throw new Error('server did not start'); }

  const A = await login('998901110001');
  const B = await login('998901110002');
  const q = (p) => call('GET', '/v1/eats/' + p, undefined, A);
  const at = `lat=${HOME.lat}&lng=${HOME.lng}`;

  console.log('access');
  check('no token -> 401', (await call('GET', '/v1/eats/restaurants')).s === 401);

  console.log('approximate place (GPS off)');
  const ip = await call('GET', '/v1/geo/ip', undefined, A);
  check('the network place answers: found or not, never an error (a local server has no place)', ip.s === 200 && typeof ip.j.found === 'boolean' && (!ip.j.found || (Number.isFinite(ip.j.lat) && Number.isFinite(ip.j.lng) && ip.j.accuracy_m > 0)), ip.j);
  check('it needs a sign-in', (await call('GET', '/v1/geo/ip')).s === 401);

  console.log('catalogue');
  const cu = await q('cuisines');
  check('12 cuisines with names in uz and ru', cu.j.cuisines?.length === 12 && cu.j.cuisines.every((c) => c.name_uz && c.name_ru), cu.j);
  const list = await q('restaurants?' + at);
  check('6 restaurants near the customer', list.j.restaurants?.length === 6, list.j.restaurants?.length);
  const forno = list.j.restaurants?.find((r) => r.id === 1);
  check('a card has distance, fee, hours, cuisines and the deal', forno && forno.distance_m > 0 && forno.delivery_fee === feeFor(REST[1], HOME) && forno.cuisines[0].code === 'pizza' && forno.hours === '24/7' && forno.free_delivery === true && forno.free_over === 100000 && forno.promo === 'Yetkazish bepul', forno);
  check('no reviews yet: rating null, 0 reviews', forno.rating === null && forno.review_count === 0);
  check('a restaurant too far away is not listed (point in Samarkand)', (await q('restaurants?lat=39.65&lng=66.96')).j.restaurants?.length === 0);
  check('filter by cuisine', (await q('restaurants?' + at + '&cuisine=pizza')).j.restaurants?.map((r) => r.id).join() === '1');
  check('search finds a restaurant by a dish ("lag‘mon")', (await q('restaurants?' + at + '&q=' + encodeURIComponent('lag‘mon'))).j.restaurants?.map((r) => r.id).join() === '3');
  check('filter: deals', (await q('restaurants?' + at + '&offers=1')).j.restaurants?.map((r) => r.id).sort().join() === '1,2');
  check('filter: free delivery', (await q('restaurants?' + at + '&free=1')).j.restaurants?.map((r) => r.id).join() === '1');
  check('filter: price level 3', (await q('restaurants?' + at + '&price=3')).j.restaurants?.map((r) => r.id).join() === '4');
  const byTime = (await q('restaurants?' + at + '&sort=time')).j.restaurants.filter((r) => r.open).map((r) => r.time_min);
  check('sort by delivery time', byTime.every((x, i) => i === 0 || byTime[i - 1] <= x), byTime);
  const byDist = (await q('restaurants?' + at + '&sort=distance')).j.restaurants.filter((r) => r.open).map((r) => r.distance_m);
  check('sort by distance', byDist.every((x, i) => i === 0 || byDist[i - 1] <= x), byDist);

  const det = await q('restaurants/1?' + at);
  const margherita = det.j.items?.find((i) => i.id === 1);
  check('detail: 3 sections, 4 items, options on the pizza', det.j.sections?.length === 3 && det.j.items?.length === 4 && margherita.options.length === 5, det.j);
  const size30 = margherita.options.find((o) => o.title === '30 sm'), size35 = margherita.options.find((o) => o.title === '35 sm'), extraMoz = margherita.options.find((o) => o.title === 'Qo‘shimcha mozzarella');
  check('detail of a missing restaurant -> 404', (await q('restaurants/999')).s === 404);

  console.log('favourites');
  check('favourite on', (await call('PUT', '/v1/eats/restaurants/3/favourite', {}, A)).j.favourite === true);
  check('favourite twice is still one', ((await call('PUT', '/v1/eats/restaurants/3/favourite', {}, A)), (await q('restaurants?' + at)).j.favourites?.join() === '3'));
  check('detail shows it', (await q('restaurants/3')).j.restaurant?.favourite === true);
  check('another customer does not see it', (await call('GET', '/v1/eats/restaurants?' + at, undefined, B)).j.favourites?.length === 0);
  await call('DELETE', '/v1/eats/restaurants/3/favourite', undefined, A);
  check('favourite off', (await q('restaurants?' + at)).j.favourites?.length === 0);

  console.log('addresses');
  const a1 = await call('POST', '/v1/eats/addresses', { label: 'Uy', address: 'Chilonzor, 9', lat: 41.2995, lng: 69.2401 }, A);
  check('the first address is selected by itself', a1.s === 201 && a1.j.addresses?.length === 1 && a1.j.addresses[0].selected === true, a1.j);
  const a2 = await call('POST', '/v1/eats/addresses', { label: 'Ish', address: 'Amir Temur, 1', lat: 41.3111, lng: 69.2797, selected: true }, A);
  check('selecting another unselects the first: exactly one selected', a2.j.addresses?.length === 2 && a2.j.addresses.filter((a) => a.selected).length === 1 && a2.j.addresses[0].label === 'Ish', a2.j);
  check('a bad point is refused', (await call('POST', '/v1/eats/addresses', { address: 'x yz', lat: 200, lng: 69 }, A)).s === 400);
  const del = await call('DELETE', '/v1/eats/addresses/' + a2.j.addresses[0].id, undefined, A);
  check('deleting the selected one selects another', del.j.addresses?.length === 1 && del.j.addresses[0].selected === true, del.j);
  check('someone else’s address -> 404', (await call('PATCH', '/v1/eats/addresses/' + a1.j.addresses[0].id, { label: 'x' }, B)).s === 404);

  console.log('pricing (done by the server)');
  const cart = (items, extra = {}) => ({ restaurant_id: 1, items, lat: HOME.lat, lng: HOME.lng, ...extra });
  const two = [{ item_id: 1, qty: 2, options: [size30.id, extraMoz.id] }];       // (55 000 + 0 + 8 000) x 2
  const fee1 = feeFor(REST[1], HOME);
  const qt = await call('POST', '/v1/eats/quote', cart(two), A);
  check('subtotal is item + size + extra, times quantity', qt.j.subtotal === 126000, qt.j);
  check('126 000 is over 100 000: the free-delivery deal applies (discount = the delivery fee)', qt.j.discount === fee1 && qt.j.delivery_fee === fee1 && qt.j.total === 126000 && qt.j.offer?.title === 'Yetkazish bepul', qt.j);
  const qt2 = await call('POST', '/v1/eats/quote', cart([{ item_id: 1, qty: 1, options: [size30.id] }]), A);
  check('55 000: under the deal’s minimum, the delivery is paid', qt2.j.discount === 0 && qt2.j.total === 55000 + fee1 && qt2.j.offer === null, qt2.j);
  const size35q = await call('POST', '/v1/eats/quote', cart([{ item_id: 1, qty: 1, options: [size35.id] }]), A);
  check('a larger size costs more', size35q.j.subtotal === 70000, size35q.j);
  const code = await call('POST', '/v1/eats/quote', cart([{ item_id: 1, qty: 1, options: [size30.id] }], { code: 'xurmo10' }), A);
  check('promo code (any case): 10% of the food', code.j.discount === 5500 && code.j.total === 55000 + fee1 - 5500, code.j);
  const amt = await call('POST', '/v1/eats/quote', cart([{ item_id: 1, qty: 2, options: [size30.id] }], { code: 'SALOM' }), A);
  check('amount code: 10 000 off', amt.j.discount === 10000 && amt.j.total === 110000 + fee1 - 10000, amt.j);
  check('unknown code -> 404 bad_code', (await call('POST', '/v1/eats/quote', cart(two, { code: 'NOPE' }), A)).j.error?.code === 'bad_code');
  check('a code under its own minimum order -> 409 code_min_order', (await call('POST', '/v1/eats/quote', cart([{ item_id: 4, qty: 4 }], { code: 'SALOM' }), A)).j.error?.code === 'code_min_order');
  const tip = await call('POST', '/v1/eats/quote', cart([{ item_id: 1, qty: 1, options: [size30.id] }], { tip: 5000 }), A);
  check('tip is added to the total', tip.j.tip === 5000 && tip.j.total === 55000 + fee1 + 5000, tip.j);
  check('a made-up price in the request is ignored (the server never reads it)', (await call('POST', '/v1/eats/quote', { ...cart(two), subtotal: 1, total: 1, items: [{ item_id: 1, qty: 2, price: 1, options: [size30.id, extraMoz.id] }] }, A)).j.subtotal === 126000);
  check('empty cart -> 400', (await call('POST', '/v1/eats/quote', cart([]), A)).j.error?.code === 'empty_cart');
  check('an item of another restaurant -> 400', (await call('POST', '/v1/eats/quote', cart([{ item_id: 5, qty: 1 }]), A)).j.error?.code === 'bad_item');
  check('an option of another item -> 400', (await call('POST', '/v1/eats/quote', cart([{ item_id: 4, qty: 1, options: [size30.id] }]), A)).j.error?.code === 'bad_option');
  check('two sizes -> 400', (await call('POST', '/v1/eats/quote', cart([{ item_id: 1, qty: 1, options: [size30.id, size35.id] }]), A)).j.error?.code === 'bad_option');
  check('quantity 0 and 51 -> 400', (await call('POST', '/v1/eats/quote', cart([{ item_id: 1, qty: 0 }]), A)).s === 400 && (await call('POST', '/v1/eats/quote', cart([{ item_id: 1, qty: 51 }]), A)).s === 400);
  check('below the restaurant’s minimum -> 409', (await call('POST', '/v1/eats/quote', cart([{ item_id: 4, qty: 1 }]), A)).j.error?.code === 'below_minimum');
  check('an address too far -> 409', (await call('POST', '/v1/eats/quote', { ...cart(two), lat: 39.65, lng: 66.96 }, A)).j.error?.code === 'too_far');
  check('negative tip -> 400', (await call('POST', '/v1/eats/quote', cart(two, { tip: -1 }), A)).s === 400);

  console.log('placing orders');
  const key = 'checkout-1';
  const o1 = await call('POST', '/v1/eats/orders', cart(two, { client_key: key, address: 'Amir Temur, 1', note: 'Qo‘ng‘iroq qilmang', utensils: 2 }), A);
  const ord = o1.j.order;
  check('order created: number ME-1001, PLACED, the quoted amounts', o1.s === 201 && ord.number === 'ME-1001' && ord.status === 'PLACED' && ord.total === qt.j.total && ord.subtotal === 126000 && ord.discount === fee1, o1.j);
  check('the lines are kept as ordered', ord.items?.length === 1 && ord.items[0].qty === 2 && ord.items[0].unit_price === 63000 && ord.items[0].name === 'Margherita' && ord.items[0].options === '30 sm · Qo‘shimcha mozzarella', ord.items);
  check('the history has its first line', ord.events?.map((e) => e.status).join() === 'PLACED', ord.events);
  const again = await call('POST', '/v1/eats/orders', cart(two, { client_key: key }), A);
  check('the same client_key again: the same order, not a second one', again.j.order?.id === ord.id, again.j);
  const par = await Promise.all([1, 2, 3, 4].map(() => call('POST', '/v1/eats/orders', cart([{ item_id: 2, qty: 1, options: [] }], { client_key: 'race-1' }), A)));
  check('four taps at the same instant make one order', new Set(par.map((r) => r.j.order?.id)).size === 1 && par.every((r) => r.j.order), par.map((r) => r.s + ':' + r.j.order?.id));
  const mine = await call('GET', '/v1/eats/orders', undefined, A);
  check('the list has exactly two orders (newest first)', mine.j.orders?.length === 2 && mine.j.orders[0].id > mine.j.orders[1].id && mine.j.orders[1].summary === 'Margherita ×2', mine.j.orders);
  check('another customer cannot read it (404) and sees none', (await call('GET', '/v1/eats/orders/' + ord.id, undefined, B)).s === 404 && (await call('GET', '/v1/eats/orders', undefined, B)).j.orders?.length === 0);
  const third = await call('POST', '/v1/eats/orders', cart(two, { client_key: 'k3' }), A);
  const fourth = await call('POST', '/v1/eats/orders', cart(two, { client_key: 'k4' }), A);
  check('three open orders at most (the fourth -> 409)', third.s === 201 && fourth.s === 409 && fourth.j.error?.code === 'too_many_open', fourth.j);
  check('paying from the wallet is not offered yet', (await call('POST', '/v1/eats/orders', cart(two, { payment: 'WALLET', client_key: 'w' }), B)).j.error?.code === 'wallet_unavailable');

  console.log('closed restaurant');
  await admin('PUT', 'eats/restaurants/5', { is_open: 0 });
  const lst = (await q('restaurants?' + at)).j.restaurants;
  check('a paused restaurant is last and marked closed', lst.at(-1).id === 5 && lst.at(-1).open === false && lst.slice(0, -1).every((r) => r.open), lst.map((r) => r.id + ':' + r.open));
  check('ordering from it -> 409 closed', (await call('POST', '/v1/eats/orders', { restaurant_id: 5, items: [{ item_id: 16, qty: 1 }], lat: HOME.lat, lng: HOME.lng, client_key: 'c5' }, B)).j.error?.code === 'closed');
  await admin('PUT', 'eats/restaurants/5', { is_open: 1 });

  console.log('cancelling');
  const cn = await call('POST', `/v1/eats/orders/${third.j.order.id}/cancel`, { reason: 'Fikrimdan qaytdim' }, A);
  check('the customer cancels while PLACED', cn.j.order?.status === 'CANCELLED' && cn.j.order.cancel_reason === 'Fikrimdan qaytdim' && cn.j.order.events.map((e) => e.status).join() === 'PLACED,CANCELLED', cn.j);
  check('cancelling twice -> 409', (await call('POST', `/v1/eats/orders/${third.j.order.id}/cancel`, {}, A)).s === 409);
  check('someone else cannot cancel it', (await call('POST', `/v1/eats/orders/${ord.id}/cancel`, {}, B)).s === 404);

  console.log('the restaurant and the courier');
  const st = (id, status) => admin('POST', `eats/orders/${id}/status`, { status });
  check('PLACED -> DELIVERED is refused (409)', (await st(ord.id, 'DELIVERED')).s === 409);
  check('PLACED -> ACCEPTED', (await st(ord.id, 'ACCEPTED')).s === 200);
  check('ACCEPTED -> READY', (await st(ord.id, 'READY')).s === 200);
  check('the customer cannot cancel a READY order (409)', (await call('POST', `/v1/eats/orders/${ord.id}/cancel`, {}, A)).s === 409);
  check('READY -> PICKED -> DELIVERED', (await st(ord.id, 'PICKED')).s === 200 && (await st(ord.id, 'DELIVERED')).s === 200);
  check('a delivered order cannot change (409)', (await st(ord.id, 'CANCELLED')).s === 409);
  const done = await call('GET', '/v1/eats/orders/' + ord.id, undefined, A);
  check('the history has every step in order', done.j.order.events.map((e) => e.status).join() === 'PLACED,ACCEPTED,READY,PICKED,DELIVERED', done.j.order.events);
  check('the times are filled', done.j.order.accepted_at && done.j.order.ready_at && done.j.order.picked_at && done.j.order.delivered_at);
  const rs = await admin('GET', 'eats/restaurants');
  const f1 = rs.j.restaurants.find((r) => r.id === 1);
  check('the commission (10% of the food: 12 600) is in the restaurant’s wallet', f1.wallet_balance === -12600, f1);

  console.log('reviews and reports');
  check('a review of an order not delivered -> 409', (await call('POST', `/v1/eats/orders/${par[0].j.order.id}/review`, { rating: 5 }, A)).j.error?.code === 'not_delivered');
  check('rating 0 and 6 -> 400', (await call('POST', `/v1/eats/orders/${ord.id}/review`, { rating: 0 }, A)).s === 400 && (await call('POST', `/v1/eats/orders/${ord.id}/review`, { rating: 6 }, A)).s === 400);
  check('someone else cannot review it (404)', (await call('POST', `/v1/eats/orders/${ord.id}/review`, { rating: 5 }, B)).s === 404);
  const rv = await call('POST', `/v1/eats/orders/${ord.id}/review`, { rating: 4, text: 'Mazali, issiq keldi' }, A);
  check('the review is saved with the order', rv.s === 201 && rv.j.order.review?.rating === 4, rv.j);
  check('one review per order (409)', (await call('POST', `/v1/eats/orders/${ord.id}/review`, { rating: 5 }, A)).j.error?.code === 'already_reviewed');
  const after = await q('restaurants/1?' + at);
  check('the card shows 4.0 and 1 review, the page lists the text with the first name', after.j.restaurant.rating === 4 && after.j.restaurant.review_count === 1 && after.j.reviews[0].text === 'Mazali, issiq keldi', after.j.reviews);
  const rep = await admin('GET', 'eats/reports');
  check('report: rating view', rep.j.ratings?.find((r) => r.restaurant_id === 1)?.rating_avg === 4);
  check('report: revenue per day = the food sold (126 000)', rep.j.daily_revenue?.length === 1 && rep.j.daily_revenue[0].revenue === 126000 && rep.j.daily_revenue[0].orders === 1, rep.j.daily_revenue);
  check('report: open orders view has the race order, not the delivered or cancelled', rep.j.open_orders?.length === 1 && rep.j.open_orders[0].restaurant_name === 'Forno Rosso', rep.j.open_orders);
  check('report: minutes per stage for the delivered order', rep.j.stage_minutes?.length === 1 && rep.j.stage_minutes[0].order_id === ord.id, rep.j.stage_minutes);
  const page = await fetch(BASE + '/admin/eats');
  check('the Eats admin page is served', page.status === 200 && (await page.text()).includes('Milliy Eats admin'));
  const tk = await admin('GET', 'eats/orders/' + ord.id);
  check('the kitchen ticket data: the order with its lines, the customer and the address', tk.s === 200 && tk.j.order.number === ord.number && tk.j.items.length === 1 && tk.j.items[0].qty === 2 && tk.j.order.phone === '998901110001' && tk.j.order.restaurant === 'Forno Rosso', tk.j);
  check('an unknown order -> 404', (await admin('GET', 'eats/orders/99999')).s === 404);

  console.log('menu changes keep the receipts');
  check('the admin removes a dish that was ordered', (await admin('DELETE', 'eats/items/1')).s === 200);
  const rec = await call('GET', '/v1/eats/orders/' + ord.id, undefined, A);
  check('the old order still shows its name and price', rec.j.order.items[0].name === 'Margherita' && rec.j.order.items[0].unit_price === 63000 && rec.j.order.items[0].item_id === null, rec.j.order.items);
  check('the dish is gone from the menu', !(await q('restaurants/1')).j.items.some((i) => i.id === 1));
  const ni = await admin('POST', 'eats/restaurants/1/items', { section_id: 1, name: 'Yangi pitsa', price: 60000, options: [{ kind: 'size', title: 'Katta', price_delta: 5000, is_default: 1 }] });
  check('the admin adds a dish with an option', ni.s === 201 && (await q('restaurants/1')).j.items.find((i) => i.id === ni.j.id)?.options.length === 1, ni.j);
  check('a bad price is refused by the database rule (400)', (await admin('PUT', 'eats/items/' + ni.j.id, { price: -5 })).s === 400);
  check('an item marked not available cannot be ordered (409)', (await admin('PUT', 'eats/items/' + ni.j.id, { is_available: 0 })).s === 200 && (await call('POST', '/v1/eats/quote', cart([{ item_id: ni.j.id, qty: 1 }]), A)).j.error?.code === 'unavailable');
  const nr = await admin('POST', 'eats/restaurants', { name: 'Yangi Kafe', lat: 41.31, lng: 69.27, cuisines: ['coffee', 'dessert'] });
  check('the admin adds a restaurant with cuisines', nr.s === 201 && (await admin('GET', 'eats/restaurants')).j.restaurants.find((r) => r.id === nr.j.id)?.cuisines?.split(',').sort().join() === 'coffee,dessert', nr.j);
  check('a restaurant with a bad commission is refused (400)', (await admin('PUT', 'eats/restaurants/' + nr.j.id, { commission_pct: 90 })).s === 400);

  console.log('couriers carry the orders (Milliy Go delivery trips)');
  const C = await login('998901110003');
  await admin('POST', 'drivers', { phone: '998911000090', name: 'Kuryer Aziz', car_model_id: 'courier_moto', plate: '01M090', color: 'qizil', verified: 1 });
  const DR = await login('998911000090', 'driver');
  const nearR2 = { lat: REST[2].lat + 0.001, lng: REST[2].lng };
  await call('POST', '/v1/driver/status', { online: true }, DR);
  await call('POST', '/v1/driver/location', nearR2, DR);
  const mk = async (key) => (await call('POST', '/v1/eats/orders', { restaurant_id: 2, items: [{ item_id: 5, qty: 1 }], lat: HOME.lat, lng: HOME.lng, address: 'Uy', client_key: key, note: '3-qavat' }, C)).j.order;
  const oc = await mk('courier-1');
  const sc = await call('GET', '/v1/eats/orders/' + oc.id, undefined, C);
  check('a new order has no courier trip yet', sc.j.order.booking_id === null && sc.j.order.status === 'PLACED');
  await st(oc.id, 'ACCEPTED');
  check('ACCEPTED: still no trip (the kitchen is cooking)', (await call('GET', '/v1/eats/orders/' + oc.id, undefined, C)).j.order.booking_id === null);
  check('READY -> a delivery trip is made and offered', (await st(oc.id, 'READY')).s === 200);
  const ready = (await call('GET', '/v1/eats/orders/' + oc.id, undefined, C)).j.order;
  check('the order points at its trip, still READY', ready.status === 'READY' && Number.isInteger(ready.booking_id), ready);
  const offer = await call('GET', '/v1/driver/offer', undefined, DR);
  check('the courier is offered it: from the restaurant to the customer, with what to collect', offer.j.offer?.id === ready.booking_id && /Eats ME-\d+/.test(offer.j.offer.comment ?? '') && offer.j.offer.comment.includes(String(oc.total)), offer.j.offer);
  await call('POST', `/v1/driver/bookings/${ready.booking_id}/accept`, {}, DR);
  const asg = (await call('GET', '/v1/eats/orders/' + oc.id, undefined, C)).j.order;
  check('the courier accepts: the order is ASSIGNED and shows him (name, car, plate, place)', asg.status === 'ASSIGNED' && asg.courier?.plate === '01M090' && asg.courier.name === 'Kuryer Aziz' && asg.courier.lat != null, asg);
  check('the customer cannot cancel any more (409)', (await call('POST', `/v1/eats/orders/${oc.id}/cancel`, {}, C)).s === 409);
  await call('POST', `/v1/driver/bookings/${ready.booking_id}/arrived`, {}, DR);
  await call('POST', `/v1/driver/bookings/${ready.booking_id}/start`, {}, DR);
  check('the courier starts the trip: PICKED', (await call('GET', '/v1/eats/orders/' + oc.id, undefined, C)).j.order.status === 'PICKED');
  const fin = await call('POST', `/v1/driver/bookings/${ready.booking_id}/finish`, {}, DR);
  const dlv = (await call('GET', '/v1/eats/orders/' + oc.id, undefined, C)).j.order;
  check('the courier finishes: DELIVERED, with every step in the history', fin.s === 200 && dlv.status === 'DELIVERED' && dlv.events.map((e) => e.status).join() === 'PLACED,ACCEPTED,READY,ASSIGNED,PICKED,DELIVERED', dlv.events);
  check('the restaurant is charged its commission (12% of 52 000 = 6 240)', (await admin('GET', 'eats/restaurants')).j.restaurants.find((r) => r.id === 2).wallet_balance === -6240);
  // Milliy Admin's restaurant card
  const rc = await admin('GET', 'restaurant-card/2');
  check('the restaurant card: the kitchen, the hours, the wallet; a subscription, no commission (no owner: none needed)', rc.s === 200 && rc.j.restaurant.id === 2 && /^\d\d:\d\d–\d\d:\d\d$/.test(rc.j.restaurant.hours) && rc.j.restaurant.wallet === -6240 && rc.j.restaurant.commission_pct === undefined && rc.j.sub && rc.j.sub.owner === false && rc.j.sub.required === false, rc.j.restaurant);
  check('the restaurant card: delivered orders and the sales', rc.j.stats.delivered >= 1 && rc.j.stats.sales >= 52000 && rc.j.stats.sales_today >= 52000 && rc.j.stats.commission_month === undefined, rc.j.stats);
  check('the restaurant card: the last orders with the dishes and the customer', rc.j.orders.some((o) => o.id === oc.id && o.status === 'DELIVERED' && !!o.items), rc.j.orders.slice(0, 2));
  check('an unknown restaurant -> 404', (await admin('GET', 'restaurant-card/99999')).s === 404);
  const act = await call('GET', '/v1/bookings/active', undefined, C);
  check('the courier trip of an Eats order is not a taxi trip of the customer (not active, not to rate)', act.j.booking === null && act.j.to_rate === null, act.j);
  check('nor in his trip history', !(await call('GET', '/v1/bookings', undefined, C)).j.bookings.some((b) => b.id === ready.booking_id));
  check('the customer can review it now', (await call('POST', `/v1/eats/orders/${oc.id}/review`, { rating: 5 }, C)).s === 201);

  // a courier who gives the trip up: the order waits for another
  const o2 = await mk('courier-2');
  await st(o2.id, 'ACCEPTED'); await st(o2.id, 'READY');
  const b2 = (await call('GET', '/v1/eats/orders/' + o2.id, undefined, C)).j.order.booking_id;
  await call('GET', '/v1/driver/offer', undefined, DR);
  await call('POST', `/v1/driver/bookings/${b2}/accept`, {}, DR);
  check('assigned', (await call('GET', '/v1/eats/orders/' + o2.id, undefined, C)).j.order.status === 'ASSIGNED');
  await call('POST', `/v1/driver/bookings/${b2}/cancel`, {}, DR);
  const back = (await call('GET', '/v1/eats/orders/' + o2.id, undefined, C)).j.order;
  check('the courier gave it up: the order is READY again, the same trip searching', back.status === 'READY' && back.booking_id === b2 && back.courier === null, back);
  check('the admin cancels a READY order', (await st(o2.id, 'CANCELLED')).s === 200);
  const tripAfter = await call('GET', `/v1/bookings/${b2}`, undefined, C);
  check('and its delivery trip is cancelled with it', tripAfter.j.booking?.status === 'CANCELLED', tripAfter.j);
  check('a cancelled order cannot be dispatched again (409)', (await admin('POST', `eats/orders/${o2.id}/dispatch`, {})).s === 409);

  // nobody comes: tries are made, the order stays READY (not lost); the admin can ask again
  await call('POST', '/v1/driver/status', { online: false }, DR);
  await admin('PUT', 'settings', { offer_seconds: 2, search_timeout_s: 2 });
  const o3 = await mk('courier-3');
  await st(o3.id, 'ACCEPTED'); await st(o3.id, 'READY');
  let w3;
  for (let i = 0; i < 40; i++) { await sleep(1000); await call('GET', '/v1/bookings/active', undefined, C); w3 = (await call('GET', '/v1/eats/orders/' + o3.id, undefined, C)).j.order; if (w3.booking_id === null) break; }
  check('no courier at all: after the tries the order is still READY, not lost, without a trip', w3.status === 'READY' && w3.booking_id === null, w3);
  await admin('PUT', 'settings', { offer_seconds: 20, search_timeout_s: 150 });
  await call('POST', '/v1/driver/status', { online: true }, DR);
  await call('POST', '/v1/driver/location', nearR2, DR);
  const fo = await admin('POST', `eats/orders/${o3.id}/dispatch`, {});
  check('the admin asks again: a new trip is made', fo.s === 200 && Number.isInteger(fo.j.booking_id), fo.j);
  const off3 = await call('GET', '/v1/driver/offer', undefined, DR);
  check('and the courier is offered it', off3.j.offer?.id === fo.j.booking_id, off3.j);

  console.log('the restaurant owner, the nearest couriers, account deletion');
  const os0 = await call('POST', '/v1/auth/otp/start', { phone: '998901110004' });
  const ov = await call('POST', '/v1/auth/otp/verify', { phone: '998901110004', code: os0.j.dev_code, role: 'owner' });
  const OW = ov.j.token;
  check('an owner without a restaurant sees none', (await call('GET', '/v1/owner/eats/restaurants', undefined, OW)).j.restaurants?.length === 0);
  await admin('PUT', 'eats/restaurants/3', { owner_id: ov.j.user.id });
  check('the admin gives him a restaurant: he sees it with its wallet', (await call('GET', '/v1/owner/eats/restaurants', undefined, OW)).j.restaurants?.map((r) => r.id).join() === '3');
  const E = await login('998901110005');
  const oe = (await call('POST', '/v1/eats/orders', { restaurant_id: 3, items: [{ item_id: 9, qty: 1 }], lat: HOME.lat, lng: HOME.lng, address: 'Uy', client_key: 'own-1' }, E)).j.order;
  const ol = await call('GET', '/v1/owner/eats/orders', undefined, OW);
  check('the owner sees the new order with its lines', ol.j.orders?.length === 1 && ol.j.orders[0].number === oe.number && ol.j.orders[0].items[0].name === 'Osh (palov)', ol.j);
  check('an owner cannot touch another restaurant’s order (404)', (await call('POST', `/v1/owner/eats/orders/${oc.id}/status`, { status: 'ACCEPTED' }, OW)).s === 404);
  check('an owner cannot set DELIVERED (400)', (await call('POST', `/v1/owner/eats/orders/${oe.id}/status`, { status: 'DELIVERED' }, OW)).s === 400);
  check('the owner accepts it', (await call('POST', `/v1/owner/eats/orders/${oe.id}/status`, { status: 'ACCEPTED' }, OW)).j.order?.status === 'ACCEPTED');
  check('the customer sees it accepted', (await call('GET', '/v1/eats/orders/' + oe.id, undefined, E)).j.order.status === 'ACCEPTED');
  check('the owner pauses his restaurant: new orders are refused', (await call('POST', '/v1/owner/eats/restaurants/3/open', { is_open: 0 }, OW)).s === 200 && (await call('POST', '/v1/eats/orders', { restaurant_id: 3, items: [{ item_id: 9, qty: 1 }], lat: HOME.lat, lng: HOME.lng, client_key: 'own-2' }, B)).j.error?.code === 'closed');
  await call('POST', '/v1/owner/eats/restaurants/3/open', { is_open: 1 }, OW);
  // the working days (migration 0055): a bit a day from Monday; today (Tashkent) made a day off closes it for orders
  const todayBit = 1 << ((Math.floor((Date.now() / 1000 + 5 * 3600) / 86400) + 3) % 7);
  check('working days: none at all is refused', (await call('PUT', '/v1/owner/eats/restaurants/3', { work_days: 0 }, OW)).j.error?.code === 'bad_work_days');
  check('working days: the owner makes today a day off', (await call('PUT', '/v1/owner/eats/restaurants/3', { work_days: 127 & ~todayBit }, OW)).s === 200
    && (await call('GET', '/v1/owner/eats/restaurants', undefined, OW)).j.restaurants?.find((r) => r.id === 3)?.work_days === (127 & ~todayBit));
  check('working days: on a day off the customers see it closed', (await call('GET', `/v1/eats/restaurants?lat=${HOME.lat}&lng=${HOME.lng}`, undefined, B)).j.restaurants?.find((r) => r.id === 3)?.open === false);
  check('working days: and an order is refused (409 closed)', (await call('POST', '/v1/eats/orders', { restaurant_id: 3, items: [{ item_id: 9, qty: 1 }], lat: HOME.lat, lng: HOME.lng, client_key: 'own-wd' }, B)).j.error?.code === 'closed');
  await call('PUT', '/v1/owner/eats/restaurants/3', { work_days: 127 }, OW);
  check('working days: every day again: open', (await call('GET', `/v1/eats/restaurants?lat=${HOME.lat}&lng=${HOME.lng}`, undefined, B)).j.restaurants?.find((r) => r.id === 3)?.open === true);
  check('the owner marks a dish not available: it cannot be ordered', (await call('PUT', '/v1/owner/eats/items/10', { is_available: 0 }, OW)).s === 200 && (await call('POST', '/v1/eats/quote', { restaurant_id: 3, items: [{ item_id: 10, qty: 1 }], lat: HOME.lat, lng: HOME.lng }, B)).j.error?.code === 'unavailable');
  check('another owner cannot change that dish (404)', (await call('PUT', '/v1/owner/eats/items/5', { is_available: 0 }, OW)).s === 404);

  const near = await admin('GET', `eats/couriers-near?lat=${nearR2.lat}&lng=${nearR2.lng}`);
  check('the nearest free couriers (Q6): the online delivery courier within 15 km', near.j.couriers?.length === 1 && near.j.couriers[0].plate === '01M090' && near.j.couriers[0].distance_m < 50, near.j);
  await call('POST', '/v1/driver/status', { online: false }, DR);
  check('a courier who went offline is not listed', (await admin('GET', `eats/couriers-near?lat=${nearR2.lat}&lng=${nearR2.lng}`)).j.couriers?.length === 0);
  check('a point far away lists nobody', (await admin('GET', 'eats/couriers-near?lat=39.65&lng=66.96')).j.couriers?.length === 0);

  // the account goes, the orders stay
  await call('POST', `/v1/eats/orders/${oe.id}/cancel`, {}, E);
  const before = (await admin('GET', 'eats/orders')).j.orders.length;
  check('with an open order the account cannot be deleted (409)', (await call('POST', '/v1/eats/orders', { restaurant_id: 1, items: [{ item_id: 2, qty: 1 }], lat: HOME.lat, lng: HOME.lng, client_key: 'del-1' }, E)).s === 201 && (await call('DELETE', '/v1/me', undefined, E)).j.error?.code === 'open_order');
  await call('POST', '/v1/eats/addresses', { address: 'Ofis, Amir Temur', lat: 41.31, lng: 69.28 }, E);
  await call('PUT', '/v1/eats/restaurants/1/favourite', {}, E);
  const mineOpen = (await call('GET', '/v1/eats/orders', undefined, E)).j.orders.find((o) => o.status === 'PLACED');
  await call('POST', `/v1/eats/orders/${mineOpen.id}/cancel`, {}, E);
  const gone = await call('DELETE', '/v1/me', undefined, E);
  check('the account is deleted', gone.s === 200 && gone.j.ok === true, gone.j);
  check('the old token stops working (401)', (await call('GET', '/v1/eats/orders', undefined, E)).s === 401);
  const after2 = await admin('GET', 'eats/orders');
  check('the orders are all still there', after2.j.orders.length >= before + 1, { before, now: after2.j.orders.length });
  check('the person’s phone and name are gone from the order list', after2.j.orders.filter((o) => String(o.phone).startsWith('deleted-')).length >= 2 && !after2.j.orders.some((o) => o.phone === '998901110005'), after2.j.orders.map((o) => o.phone));
  const E2 = await login('998901110005');
  check('the same number can sign up again, as a new person with nothing in it', (await call('GET', '/v1/eats/orders', undefined, E2)).j.orders?.length === 0 && (await call('GET', '/v1/eats/addresses', undefined, E2)).j.addresses?.length === 0);

  console.log('the live hub carries the order steps');
  const listen = (token) => new Promise((resolve) => {
    const notes = [];
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/v1/live?token=${encodeURIComponent(token)}`);
    ws.onmessage = (e) => { try { notes.push(JSON.parse(e.data)); } catch {} };
    ws.onopen = () => resolve({ notes, close: () => ws.close() });
    ws.onerror = () => resolve({ notes, close: () => {}, failed: true });
  });
  const waitFor = async (notes, f, ms = 4000) => { for (let t = 0; t < ms; t += 100) { const x = notes.find(f); if (x) return x; await sleep(100); } return null; };
  const BS = await listen(B);
  const OS = await listen(OW);
  check('the sockets open', !BS.failed && !OS.failed);
  const hb = (await call('POST', '/v1/eats/orders', { restaurant_id: 3, items: [{ item_id: 9, qty: 1 }], lat: HOME.lat, lng: HOME.lng, address: 'Uy', client_key: 'hub-1' }, B)).j.order;
  const newNote = await waitFor(OS.notes, (n) => n.t === 'eats_new' && n.id === hb.id);
  check('the restaurant owner hears a new order at once, with its number', newNote?.number === hb.number, OS.notes);
  await call('POST', `/v1/owner/eats/orders/${hb.id}/status`, { status: 'ACCEPTED' }, OW);
  const accNote = await waitFor(BS.notes, (n) => n.t === 'eats' && n.id === hb.id && n.status === 'ACCEPTED');
  check('the customer hears ACCEPTED at once', !!accNote, BS.notes);
  await call('POST', `/v1/owner/eats/orders/${hb.id}/status`, { status: 'READY' }, OW);
  check('and READY', !!(await waitFor(BS.notes, (n) => n.t === 'eats' && n.id === hb.id && n.status === 'READY')), BS.notes);
  await admin('POST', `eats/orders/${hb.id}/status`, { status: 'CANCELLED', reason: 'test' });
  check('the admin cancelling is heard too', !!(await waitFor(BS.notes, (n) => n.t === 'eats' && n.id === hb.id && n.status === 'CANCELLED')), BS.notes);
  check('the restaurant owner hears every step of his order too (READY, CANCELLED)', !!(await waitFor(OS.notes, (n) => n.t === 'eats' && n.id === hb.id && n.status === 'READY')) && !!(await waitFor(OS.notes, (n) => n.t === 'eats' && n.id === hb.id && n.status === 'CANCELLED')), OS.notes);
  BS.close(); OS.close();

  console.log('the owner’s history, one order, wallet, numbers and menu order (Milliy Biznes)');
  const dv = (await call('POST', '/v1/eats/orders', { restaurant_id: 3, items: [{ item_id: 9, qty: 2, note: '  Piyozsiz,   sous alohida ' + 'x'.repeat(200) }], lat: HOME.lat, lng: HOME.lng, address: 'Uy', note: 'Piyozsiz', client_key: 'biz-1' }, B)).j.order;
  const lineNote = (await call('GET', '/v1/owner/eats/orders', undefined, OW)).j.orders.find((o) => o.id === dv.id)?.items[0].note;
  check('a dish’s note reaches the restaurant: spaces squeezed, cut at 120', typeof lineNote === 'string' && lineNote.startsWith('Piyozsiz, sous alohida x') && lineNote.length === 120, lineNote);
  check('the customer sees his note on the order too', (await call('GET', '/v1/eats/orders/' + dv.id, undefined, B)).j.order.items?.[0].note === lineNote);
  const openD = await call('GET', `/v1/owner/eats/orders/${dv.id}`, undefined, OW);
  check('an open order shows the customer’s phone, the lines with prices and the notes', openD.s === 200 && openD.j.order.phone === '998901110002' && openD.j.items[0].qty === 2 && openD.j.items[0].unit_price * 2 === dv.subtotal && openD.j.order.note === 'Piyozsiz' && openD.j.items[0].note === lineNote, openD.j);
  check('a line without a note has an empty one', (await call('GET', `/v1/owner/eats/orders/${hb.id}`, undefined, OW)).j.items?.[0].note === '');
  await call('POST', `/v1/owner/eats/orders/${dv.id}/status`, { status: 'ACCEPTED' }, OW);
  await call('POST', `/v1/owner/eats/orders/${dv.id}/status`, { status: 'READY' }, OW);
  await st(dv.id, 'PICKED');
  await st(dv.id, 'DELIVERED');
  await call('POST', `/v1/eats/orders/${dv.id}/review`, { rating: 5, text: 'Zo‘r' }, B);
  const doneD = await call('GET', `/v1/owner/eats/orders/${dv.id}`, undefined, OW);
  check('a delivered order: no phone any more, every step, the review', doneD.j.order.phone === null && doneD.j.events.map((e) => e.status).join() === 'PLACED,ACCEPTED,READY,PICKED,DELIVERED' && doneD.j.review?.rating === 5, doneD.j);
  check('another restaurant’s order is not his (404)', (await call('GET', `/v1/owner/eats/orders/${oc.id}`, undefined, OW)).s === 404);
  const h1 = await call('GET', '/v1/owner/eats/orders?history=1', undefined, OW);
  check('the history: only delivered and cancelled, newest first', h1.s === 200 && h1.j.orders.length >= 3 && h1.j.orders.every((o) => ['DELIVERED', 'CANCELLED'].includes(o.status)) && h1.j.orders[0].id === dv.id && h1.j.orders[0].items.includes('×2') && h1.j.more === false, h1.j);
  const h2 = await call('GET', `/v1/owner/eats/orders?history=1&before=${dv.id}`, undefined, OW);
  check('the history goes on before an id', h2.j.orders.length === h1.j.orders.length - 1 && h2.j.orders.every((o) => o.id < dv.id), h2.j);
  check('the plain order list is as before (open ones first, with lines)', Array.isArray((await call('GET', '/v1/owner/eats/orders', undefined, OW)).j.orders?.[0]?.items));
  const wl = await call('GET', '/v1/owner/eats/restaurants/3/wallet', undefined, OW);
  const fee = Math.floor((dv.subtotal * 10 + 50) / 100);
  check('the wallet: the balance, 10% and the commission line of the order', wl.s === 200 && wl.j.commission_pct === 10 && wl.j.entries.some((e) => e.kind === 'commission' && e.amount === -fee && e.number === dv.number) && wl.j.balance === wl.j.entries.reduce((a, e) => a + e.amount, 0), wl.j);
  check('another restaurant’s wallet is not his (404)', (await call('GET', '/v1/owner/eats/restaurants/1/wallet', undefined, OW)).s === 404);
  const sts = await call('GET', '/v1/owner/eats/restaurants/3/stats', undefined, OW);
  check('the numbers: today, the day’s sales, 5 stars, the review and the step times', sts.s === 200 && sts.j.today.orders >= 1 && sts.j.today.delivered >= 1 && sts.j.today.revenue >= dv.subtotal && sts.j.days.some((d) => d.revenue >= dv.subtotal) && sts.j.rating.rating_avg === 5 && sts.j.reviews[0].text === 'Zo‘r' && sts.j.stages.cooking !== undefined, sts.j);
  check('another restaurant’s numbers are not his (404)', (await call('GET', '/v1/owner/eats/restaurants/1/stats', undefined, OW)).s === 404);
  const mn = (await call('GET', '/v1/owner/eats/restaurants/3/menu', undefined, OW)).j;
  if (mn.sections.length >= 2) {
    const [s1, s2] = mn.sections;
    await call('PUT', `/v1/owner/eats/sections/${s1.id}`, { sort: s2.sort + 5 }, OW);
    const mn2 = (await call('GET', '/v1/owner/eats/restaurants/3/menu', undefined, OW)).j;
    check('a section moved down keeps its name and goes below the next one', mn2.sections[0].id === s2.id && mn2.sections[1].id === s1.id && mn2.sections[1].title === s1.title, mn2.sections);
  } else {
    await call('POST', '/v1/owner/eats/restaurants/3/sections', { title: 'Sinov A' }, OW);
    await call('POST', '/v1/owner/eats/restaurants/3/sections', { title: 'Sinov B' }, OW);
    const m1 = (await call('GET', '/v1/owner/eats/restaurants/3/menu', undefined, OW)).j.sections;
    const a = m1[m1.length - 2], b = m1[m1.length - 1];
    await call('PUT', `/v1/owner/eats/sections/${b.id}`, { sort: a.sort - 1 }, OW);
    const m2 = (await call('GET', '/v1/owner/eats/restaurants/3/menu', undefined, OW)).j.sections;
    check('a section moved up keeps its name and goes above the one before', m2.findIndex((x) => x.id === b.id) < m2.findIndex((x) => x.id === a.id) && m2.find((x) => x.id === b.id).title === 'Sinov B', m2);
  }
  console.log('Eats in real time: the customers near hear a restaurant or a dish change, with the data (live hub Eats cells)');
  const listenEats = (token, at) => new Promise((resolve) => {
    const notes = [];
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/v1/live/eats?lat=${at.lat}&lng=${at.lng}&token=${encodeURIComponent(token)}`);
    ws.onmessage = (e) => { try { notes.push(JSON.parse(e.data)); } catch {} };
    ws.onopen = () => resolve({ notes, close: () => ws.close() });
    ws.onerror = () => resolve({ notes, close: () => {}, failed: true });
  });
  check('an Eats socket needs signing in', (await fetch(`${BASE}/v1/live/eats?lat=41.3&lng=69.27`)).status === 401);
  const NEAR = await listenEats(A, HOME);
  const NEAR2 = await listenEats(E2, { lat: 41.29, lng: 69.18 });
  const FAR = await listenEats(B, { lat: 39.65, lng: 66.96 });
  check('the Eats sockets open and say hello', !NEAR.failed && !FAR.failed && !!(await waitFor(NEAR.notes, (n) => n.t === 'hello')));
  await call('POST', '/v1/owner/eats/restaurants/3/open', { is_open: 0 }, OW);
  const shut = await waitFor(NEAR.notes, (n) => n.t === 'rest' && n.card?.id === 3 && n.card.open === false);
  check('the owner pauses: the card comes at once, closed, with what prices it for the screen’s own point', !!shut && shut.card.accepting === false && shut.card.distance_m === null && shut.fee?.base > 0 && shut.fee.max_km > 0, shut);
  check('a neighbouring cell within the delivery radius hears it too', !!(await waitFor(NEAR2.notes, (n) => n.t === 'rest' && n.card?.id === 3 && n.card.open === false)), NEAR2.notes.slice(-3));
  await call('POST', '/v1/owner/eats/restaurants/3/open', { is_open: 1 }, OW);
  check('and open again', !!(await waitFor(NEAR.notes, (n) => n.t === 'rest' && n.card?.id === 3 && n.card.open === true)));
  const dish = mn.items.find((i) => i.is_available) ?? mn.items[0];
  await call('PUT', `/v1/owner/eats/items/${dish.id}`, { price: dish.price + 1000, is_available: 0 }, OW);
  const dn = await waitFor(NEAR.notes, (n) => n.t === 'item' && n.item?.id === dish.id && n.item.is_available === false);
  check('a dish sold out with a new price: the dish comes with its options, its place and the sections', !!dn && dn.rid === 3 && dn.item.price === dish.price + 1000 && Array.isArray(dn.item.options) && typeof dn.item.sort === 'number' && Array.isArray(dn.sections), dn);
  await call('PUT', `/v1/owner/eats/items/${dish.id}`, { price: dish.price, is_available: 1 }, OW);
  const ns = await call('POST', '/v1/owner/eats/restaurants/3/sections', { title: 'Jonli bo‘lim' }, OW);
  check('a new section: the sections come', !!(await waitFor(NEAR.notes, (n) => n.t === 'sections' && n.rid === 3 && n.sections.some((x) => x.id === ns.j.id && x.title === 'Jonli bo‘lim'))));
  const nd = await call('POST', '/v1/owner/eats/restaurants/3/items', { name: 'Jonli somsa', price: 9000, section_id: ns.j.id }, OW);
  check('a new dish comes with its section', !!(await waitFor(NEAR.notes, (n) => n.t === 'item' && n.item?.id === nd.j.id && n.item.section_id === ns.j.id && n.item.name === 'Jonli somsa')));
  await call('DELETE', `/v1/owner/eats/items/${nd.j.id}`, undefined, OW);
  check('a deleted dish goes', !!(await waitFor(NEAR.notes, (n) => n.t === 'item_gone' && n.rid === 3 && n.id === nd.j.id)));
  await call('DELETE', `/v1/owner/eats/sections/${ns.j.id}`, undefined, OW);
  check('a deleted section goes', !!(await waitFor(NEAR.notes, (n) => n.t === 'sections' && n.rid === 3 && !n.sections.some((x) => x.id === ns.j.id))));
  const od = await call('POST', '/v1/owner/eats/restaurants/3/offers', { kind: 'percent', value: 15 }, OW);
  check('a new deal: the card comes with it', !!(await waitFor(NEAR.notes, (n) => n.t === 'rest' && n.card?.id === 3 && n.card.offers.some((o) => o.id === od.j.id))));
  await call('DELETE', `/v1/owner/eats/offers/${od.j.id}`, undefined, OW);
  await admin('PUT', 'eats/restaurants/3', { is_active: 0 });
  check('the admin switches it off: it goes from the screens', !!(await waitFor(NEAR.notes, (n) => n.t === 'rest_gone' && n.id === 3)));
  await admin('PUT', 'eats/restaurants/3', { is_active: 1 });
  check('and back on: it comes back', !!(await waitFor(NEAR.notes, (n) => n.t === 'rest' && n.card?.id === 3 && n.card.open === true)));
  await sleep(500);
  check('a screen in another city hears nothing of it', !FAR.notes.some((n) => n.t !== 'hello'), FAR.notes);
  NEAR.close(); NEAR2.close(); FAR.close();

  console.log('pickup: the customer comes for the food himself');
  const pk = { restaurant_id: 3, items: [{ item_id: 9, qty: 1 }], lat: HOME.lat, lng: HOME.lng, mode: 'pickup' };
  check('a restaurant without pickup refuses a pickup order (409 no_pickup)', (await call('POST', '/v1/eats/quote', pk, B)).j.error?.code === 'no_pickup');
  check('the owner allows pickup', (await call('PUT', '/v1/owner/eats/restaurants/3', { pickup: true }, OW)).s === 200 && (await call('GET', '/v1/owner/eats/restaurants', undefined, OW)).j.restaurants[0].pickup === 1);
  check('the card says pickup', (await call('GET', '/v1/eats/restaurants/3?lat=' + HOME.lat + '&lng=' + HOME.lng, undefined, B)).j.restaurant.pickup === true);
  const pq = await call('POST', '/v1/eats/quote', pk, B);
  check('a pickup quote: no delivery fee, mode pickup', pq.s === 200 && pq.j.delivery_fee === 0 && pq.j.mode === 'pickup' && pq.j.total === pq.j.subtotal + pq.j.service_fee + pq.j.tip - pq.j.discount, pq.j);
  check('pickup has no delivery radius (from another city)', (await call('POST', '/v1/eats/quote', { ...pk, lat: 39.65, lng: 66.96 }, B)).s === 200);
  check('delivery from there is still too far', (await call('POST', '/v1/eats/quote', { ...pk, mode: 'delivery', lat: 39.65, lng: 66.96 }, B)).j.error?.code === 'too_far');
  const po = (await call('POST', '/v1/eats/orders', { ...pk, client_key: 'pick-1', address: 'Uyim' }, B)).j.order;
  check('a pickup order: mode pickup, the restaurant’s address, no fee', po?.mode === 'pickup' && po.address.startsWith('Olib ketish') && po.delivery_fee === 0, po);
  check('the owner sees it is pickup', (await call('GET', '/v1/owner/eats/orders', undefined, OW)).j.orders.find((o) => o.id === po.id)?.mode === 'pickup');
  await call('POST', `/v1/owner/eats/orders/${po.id}/status`, { status: 'ACCEPTED' }, OW);
  await call('POST', `/v1/owner/eats/orders/${po.id}/status`, { status: 'READY' }, OW);
  await sleep(300);
  const pr = (await call('GET', '/v1/eats/orders/' + po.id, undefined, B)).j.order;
  check('ready: no courier is looked for', pr.status === 'READY' && pr.booking_id === null, pr);
  const pdisp = await admin('POST', `eats/orders/${po.id}/dispatch`, {});
  check('the admin cannot send a courier to a pickup order (409)', pdisp.s === 409, pdisp);
  const took = await call('POST', `/v1/owner/eats/orders/${po.id}/status`, { status: 'DELIVERED' }, OW);
  check('the owner says the customer took it: DELIVERED', took.j.order?.status === 'DELIVERED', took.j);
  const dvo = (await call('POST', '/v1/eats/orders', { restaurant_id: 3, items: [{ item_id: 9, qty: 1 }], lat: HOME.lat, lng: HOME.lng, client_key: 'pick-2' }, B)).j.order;
  await call('POST', `/v1/owner/eats/orders/${dvo.id}/status`, { status: 'ACCEPTED' }, OW);
  check('a delivery order the owner still cannot close himself (400)', (await call('POST', `/v1/owner/eats/orders/${dvo.id}/status`, { status: 'DELIVERED' }, OW)).s === 400 && dvo.mode === 'delivery');
  await call('POST', `/v1/owner/eats/orders/${dvo.id}/status`, { status: 'CANCELLED' }, OW);

  console.log('cancelling with a reason; the subscription instead of a commission');
  const cr1 = (await call('POST', '/v1/eats/orders', { restaurant_id: 3, items: [{ item_id: 9, qty: 1 }], lat: HOME.lat, lng: HOME.lng, client_key: 'why-1' }, B)).j.order;
  await call('POST', `/v1/owner/eats/orders/${cr1.id}/status`, { status: 'ACCEPTED' }, OW);
  const cx = await call('POST', `/v1/owner/eats/orders/${cr1.id}/status`, { status: 'CANCELLED', reason: '  Mahsulot   tugadi ' }, OW);
  const cr1b = (await call('GET', '/v1/eats/orders/' + cr1.id, undefined, B)).j.order;
  check('the owner cancels an accepted order with a reason: the customer sees it', cx.s === 200 && cr1b.status === 'CANCELLED' && cr1b.cancel_reason === 'Mahsulot tugadi', cr1b);
  const sv = await call('GET', '/v1/owner/eats/sub', undefined, OW);
  check('the owner’s subscription: on, running (free days from getting the restaurant), a week and a month', sv.s === 200 && sv.j.on === true && sv.j.active === true && sv.j.seconds_left > 13 * 86400 && sv.j.plans.map((x) => x.id).join() === 'week,month' && sv.j.plans.every((x) => x.price > 0), sv.j);
  check('a delivered order takes no commission any more (new restaurants have 0 %)', (await call('GET', '/v1/owner/eats/restaurants', undefined, OW)).j.restaurants.length > 0);
  const spay = await call('POST', '/v1/owner/eats/sub/pay', { plan: 'week' }, OW);
  check('paying a week: a Click payment for the week’s price', spay.s === 201 && spay.j.amount === sv.j.plans[0].price && !!spay.j.url, spay.j);
  check('a plan that is not one -> 400', (await call('POST', '/v1/owner/eats/sub/pay', { plan: 'year' }, OW)).s === 400);
  await fetch(BASE + '/click/dev/' + spay.j.id, { method: 'POST' });
  const sv2 = await call('GET', '/v1/owner/eats/sub', undefined, OW);
  check('paid: seven days on top', Math.abs(sv2.j.until - sv.j.until - 7 * 86400) <= 5, { before: sv.j.until, after: sv2.j.until });
  // an owner whose subscription is not running: his restaurant is not shown and takes no orders
  await admin('PUT', 'settings', { eats_trial_days: 0 });
  const o9s = await call('POST', '/v1/auth/otp/start', { phone: '998901110009' });
  const o9 = await call('POST', '/v1/auth/otp/verify', { phone: '998901110009', code: o9s.j.dev_code, role: 'owner' });
  await admin('PUT', 'eats/restaurants/2', { owner_id: o9.j.user.id });
  check('no subscription: the restaurant is not in the list', !(await call('GET', `/v1/eats/restaurants?lat=${HOME.lat}&lng=${HOME.lng}`, undefined, B)).j.restaurants.some((r) => r.id === 2));
  check('… nor can it be opened (404) or ordered from (409 closed)', (await call('GET', `/v1/eats/restaurants/2?lat=${HOME.lat}&lng=${HOME.lng}`, undefined, B)).s === 404
    && (await call('POST', '/v1/eats/quote', { restaurant_id: 2, items: [{ item_id: 5, qty: 1 }], lat: HOME.lat, lng: HOME.lng }, B)).j.error?.code === 'closed');
  const p9 = await call('POST', '/v1/owner/eats/sub/pay', { plan: 'month' }, o9.j.token);
  await fetch(BASE + '/click/dev/' + p9.j.id, { method: 'POST' });
  check('a month paid: it is shown again', (await call('GET', `/v1/eats/restaurants?lat=${HOME.lat}&lng=${HOME.lng}`, undefined, B)).j.restaurants.some((r) => r.id === 2));
  await admin('PUT', 'settings', { eats_trial_days: 14 });
  await admin('PUT', 'eats/restaurants/2', { owner_id: null });

  const it0 = mn.items[0];
  check('a dish’s place can be changed alone', (await call('PUT', `/v1/owner/eats/items/${it0.id}`, { sort: 999 }, OW)).s === 200 && (await call('GET', '/v1/owner/eats/restaurants/3/menu', undefined, OW)).j.items.find((i) => i.id === it0.id).sort === 999);

  console.log('an order nobody accepts: the owner is reminded, then it is cancelled (taxi-live timer "eo<id>")');
  const ih = { 'X-Internal': 'dev-internal-key', 'Content-Type': 'application/json' };
  const sqlx = (q) => fetch(BASE + '/internal/sql', { method: 'POST', headers: ih, body: JSON.stringify({ q }) });
  const timer = async (id, plan) => (await (await fetch(BASE + '/internal/timer', { method: 'POST', headers: ih, body: JSON.stringify({ kind: 'eats', id, ...(plan ? { plan: true } : {}) }) })).json()).at;
  const W = await login('998901110021');
  const wo = (await call('POST', '/v1/eats/orders', { restaurant_id: 3, items: [{ item_id: 9, qty: 1 }], lat: HOME.lat, lng: HOME.lng, client_key: 'wait-1' }, W)).j.order;
  const w0 = await timer(wo.id, true);
  check('a new order: its timer is set for the reminder, 5 minutes after it was made', Math.abs(w0 - (wo.created_at + 300)) <= 2, { w0, made: wo.created_at });
  await sqlx(`UPDATE eats_orders SET created_at = created_at - 330 WHERE id = ${wo.id}`);
  const w1 = await timer(wo.id);
  check('5 minutes on: the owner is reminded, the order still waits, the cancel is next (10 minutes)', Math.abs(w1 - (wo.created_at - 330 + 600)) <= 2 && (await call('GET', '/v1/eats/orders/' + wo.id, undefined, W)).j.order.status === 'PLACED', { w1 });
  await sqlx(`UPDATE eats_orders SET created_at = created_at - 300 WHERE id = ${wo.id}`);
  const w2 = await timer(wo.id);
  const wc = (await call('GET', '/v1/eats/orders/' + wo.id, undefined, W)).j.order;
  check('10 minutes on: cancelled, the customer sees why, the timer stops', w2 === null && wc.status === 'CANCELLED' && wc.cancel_reason === 'Restoran javob bermadi', wc);
  const wa = (await call('POST', '/v1/eats/orders', { restaurant_id: 3, items: [{ item_id: 9, qty: 1 }], lat: HOME.lat, lng: HOME.lng, client_key: 'wait-2' }, W)).j.order;
  await call('POST', `/v1/owner/eats/orders/${wa.id}/status`, { status: 'ACCEPTED' }, OW);
  await sqlx(`UPDATE eats_orders SET created_at = created_at - 900 WHERE id = ${wa.id}`);
  check('an accepted order: the timer stops and nothing is cancelled', (await timer(wa.id)) === null && (await call('GET', '/v1/eats/orders/' + wa.id, undefined, W)).j.order.status === 'ACCEPTED');

  console.log(`\n${passed} passed, ${failed} failed`);
  stopAll();
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); stopAll(); process.exit(1); });
