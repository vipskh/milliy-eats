// Live updates, so the apps stop asking the server every few seconds.
//
// One Durable Object per person ("u<id>") holds that person's open WebSockets (GET /v1/live?token=...). The server tells it something
// happened and it passes the note on to the phones:
//   {t:'booking', id, status}   a booking of theirs changed (the app then asks for it once, as before)
//   {t:'offer', id}             a driver has an order offered
//   {t:'chat', id}              a new message in a booking's chat
//   {t:'pos', id, lat, lng, heading}  the passenger's driver moved (no request needed: the position is in the note)
//   {t:'me'}                    the driver's application or kinds were answered
// The sockets hibernate between notes (an idle phone costs nothing); "ping" is answered "pong" without waking the object.
//
// A second use of the same class, one object per searching booking ("b<id>"), is its timer: an alarm moves the booking on to the next
// driver when an offer runs out, and cancels it when nobody is found, without waiting for a phone to ask (src/bookings.js tick).
// A third use, one object per city cell ("c<lat>_<lng>", cells of 0.1°, about 11 × 8 km in Tashkent), carries the cars near for the
// passengers' maps (GET /v1/live/cars?token=&lat=&lng=): a free driver's position goes to his cell (and to a neighbour cell when he is
// near its side), and the cell sends it on to the passengers whose pickup is near:
//   {t:'car', id, lat, lng, heading, car}   a car near moved (the same fields as GET /v1/nearby)
//   {t:'gone', id}                          a car is no longer free (took an order, went offline, was blocked)
// The passenger's app sends {"at":{"lat":..,"lng":..}} when its pickup moves inside the cell.
// A fourth use, the same cells for Eats ("e<lat>_<lng>:<k>", each cell in EATS_SHARDS shards so a crowded city cell is spread over a few
// objects), carries the restaurants' changes to the customers' Eats screens (GET /v1/live/eats?token=&lat=&lng=). A change is worked out
// once by the API and the note carries the data, so a hundred thousand screens update without one of them asking the database:
//   {t:'rest', card, fee}            a restaurant's card as GET /v1/eats/restaurants gives it (without the distance; `fee` prices it)
//   {t:'rest_gone', id}              a restaurant is no longer shown (switched off by the admin)
//   {t:'item', rid, item, sections}  a dish added or changed (as GET /v1/eats/restaurants/:id lists it), with the menu's sections
//   {t:'item_gone', rid, id}         a dish deleted
//   {t:'sections', rid, sections}    the menu's sections renamed, moved, added or deleted
// The cells told are every cell within the delivery radius (eats_max_km) of the restaurant (src/eats-live.js).
// The cell also keeps the free drivers' places in memory (stage 2 of the socket plan, setting cells_live): dispatch, the quote, the
// demand coefficient and GET /v1/nearby ask the cell of their point (freeNear) instead of reading every driver's row; a free driver's
// row in D1 is then written only every 30 s (a backup, and the way when the cell has just started and is still filling).
// Without the LIVE binding (an old config) all of this is skipped and the apps' polling does the work, as before.
// The Durable Object itself (class Live) lives in its own Worker, taxi-live (src/live-do.js): deploying the API never drops a phone's
// socket. This file is the API's side: it tells the objects what happened, and answers them (POST /internal/..., src/index.js).
import { env as ENV, waitUntil } from 'cloudflare:workers';
import { carMark } from './nearby.js';

const CELL = 10;       // cells of 1/10 degree
const NEAR_KM = 3.5;   // the passenger sees the cars this near (as GET /v1/nearby)
const EDGE_KM = 1.5;   // a little further, so the app hears a car leave and takes it off
const REACH_M = (NEAR_KM + EDGE_KM) * 1000;
// a cell knows every free driver within REACH_M of it; asked about a point inside it, it answers for up to ASK_KM around (with room for
// a driver who left its reach between two reports); a cell running less than WARM_MS may not have heard of everybody yet
const ASK_KM = 4;
const WARM_MS = 30000;

/** The cell a point is in. */
export const cellOf = (lat, lng) => 'c' + Math.floor(lat * CELL) + '_' + Math.floor(lng * CELL);

/** The cells that must hear of a car here: its own, and each neighbour whose side is within reach. */
export function cellsNear(lat, lng) {
  const y = Math.floor(lat * CELL), x = Math.floor(lng * CELL);
  const fy = lat * CELL - y, fx = lng * CELL - x;
  const kmLat = 111.32 / CELL, kmLng = (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))) / CELL;
  const reach = REACH_M / 1000;
  const dy = [0], dx = [0];
  if (fy * kmLat <= reach) dy.push(-1);
  if ((1 - fy) * kmLat <= reach) dy.push(1);
  if (fx * kmLng <= reach) dx.push(-1);
  if ((1 - fx) * kmLng <= reach) dx.push(1);
  const out = [];
  for (const a of dy) for (const b of dx) out.push('c' + (y + a) + '_' + (x + b));
  return out;
}

const on = () => !!ENV.LIVE;
const stub = (name) => ENV.LIVE.get(ENV.LIVE.idFromName(name));
const later = (p) => {
  const q = p.catch((e) => console.log('live', (e && e.message) || e));
  try { waitUntil(q); } catch { /* outside a request the promise simply runs */ }
};

/** Tells these people's phones `msg` (after the answer has gone). */
export function live(userIds, msg) {
  if (!on()) return;
  const ids = [...new Set(userIds.filter((x) => Number.isInteger(x) && x > 0))];
  for (const id of ids) later(stub('u' + id).send(msg));
}

/** Starts (or re-plans) the timer of a searching booking. */
export function watchBooking(id) {
  if (!on()) return;
  later(stub('b' + id).watch(id));
}

/** Starts a timer of the API's in taxi-live ('sch': a ride booked ahead, 'eats': an order waiting for the restaurant); POST /internal/timer runs it. */
export function watchTimer(kind, id) {
  if (!on()) return;
  later(stub((kind === 'sch' ? 's' : 'eo') + id).timer(kind, id));
}

/** GET /v1/live: the socket goes to the person's own object. */
export function openSocket(req, userId, role) {
  if (!on()) return new Response(JSON.stringify({ error: { code: 'no_live', message: 'Live updates are off' } }), { status: 501, headers: { 'Content-Type': 'application/json' } });
  const h = new Headers(req.headers);
  // since: the last note the phone had (a phone coming back gets the ones it missed)
  const since = Number(new URL(req.url).searchParams.get('since'));
  h.set('X-Me', JSON.stringify({ u: userId, r: role, ...(Number.isInteger(since) && since >= 0 && new URL(req.url).searchParams.has('since') ? { since } : {}) }));
  return stub('u' + userId).fetch(new Request(req.url, { headers: h }));
}

/** GET /v1/live/cars: the passenger's map socket goes to the cell of his pickup. */
export function openCars(req, userId, lat, lng) {
  if (!on()) return new Response(JSON.stringify({ error: { code: 'no_live', message: 'Live updates are off' } }), { status: 501, headers: { 'Content-Type': 'application/json' } });
  const h = new Headers(req.headers);
  h.set('X-Cars', JSON.stringify({ u: userId, lat, lng }));
  return stub(cellOf(lat, lng)).fetch(new Request(req.url, { headers: h }));
}

const EATS_SHARDS = 4;

/** GET /v1/live/eats: a customer's Eats screen goes to the cell of its delivery point, the shard of its user id. */
export function openEats(req, userId, lat, lng) {
  if (!on()) return new Response(JSON.stringify({ error: { code: 'no_live', message: 'Live updates are off' } }), { status: 501, headers: { 'Content-Type': 'application/json' } });
  const h = new Headers(req.headers);
  h.set('X-Eats', JSON.stringify({ u: userId }));
  return stub('e' + Math.floor(lat * CELL) + '_' + Math.floor(lng * CELL) + ':' + (userId % EATS_SHARDS)).fetch(new Request(req.url, { headers: h }));
}

/** Every Eats cell within `km` of a point hears `note` (all their shards), after the answer has gone. */
export function eatsTell(lat, lng, km, note) {
  if (!on()) return;
  const dLat = km / 111.32, dLng = km / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  for (let y = Math.floor((lat - dLat) * CELL); y <= Math.floor((lat + dLat) * CELL); y++)
    for (let x = Math.floor((lng - dLng) * CELL); x <= Math.floor((lng + dLng) * CELL); x++)
      for (let k = 0; k < EATS_SHARDS; k++) later(stub('e' + y + '_' + x + ':' + k).eats(note));
}

/** GET /v1/gateway: the SMS gateway phone's socket (the Worker has checked its token). */
export function openGateway(req) {
  if (!on()) return new Response(JSON.stringify({ error: { code: 'no_live', message: 'Live updates are off' } }), { status: 501, headers: { 'Content-Type': 'application/json' } });
  return stub('gw').fetch(req);
}

/** A free driver moved: the cells near hear it, with the same anonymous mark GET /v1/nearby gives. */
export async function carMoved(env, d, lat, lng, heading) {
  if (!on()) return;
  // awaited by the report: the next quote or offer must already find him where he is
  try {
    const note = {
      t: 'car', id: await carMark(env, d.user_id), lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5,
      heading: Number.isFinite(heading) ? Math.round(heading) : null, car: d.car_model_id || null,
    };
    await Promise.all(cellsNear(lat, lng).map((c) => stub(c).cars(note, d.user_id)));
  } catch (e) {
    console.log('cells', (e && e.message) || e);
  }
}

/**
 * The free drivers near a point from its city cell ({warm, list: [{uid, lat, lng, heading}]}), or null: cells off (setting cells_live
 * 0, no LIVE binding), too wide a circle, or the cell did not answer. null means: read the drivers' rows, as before.
 */
/** Do the cells answer every question asked of the drivers' places (dispatch, the demand)? Else the rows must stay fresh. */
export const cellsCover = (s) => !!s.cells_live && on() && s.dispatch_radius_km <= ASK_KM && s.surge_radius_km <= ASK_KM;

export async function freeNear(lat, lng, km, s) {
  if (!on() || !s.cells_live || !(km <= ASK_KM)) return null;
  try {
    return await stub(cellOf(lat, lng)).freeNear(lat, lng, km * 1000, s.driver_fresh_s);
  } catch (e) {
    console.log('cells', (e && e.message) || e);
    return null;
  }
}

/**
 * The part of a drivers query that says "near and heard of lately": the drivers the cell knows (their user ids), or, when the cell is
 * new or off, the rows' own place and time as before (box: {minLat, maxLat, minLng, maxLng}). `at(row)` is a row's place: the cell's
 * when it has one (fresher than the row, written every 30 s). `a`: the drivers table's alias with its dot ('d.') or ''.
 */
export function nearFilter(cells, a, fresh, box) {
  const by = new Map((cells?.list ?? []).map((c) => [c.uid, c]));
  const old = !cells || !cells.warm ? 1 : 0;
  return {
    sql: `(${a}user_id IN (SELECT value FROM json_each(?)) OR (? = 1 AND ${a}located_at >= ? AND ${a}lat BETWEEN ? AND ? AND ${a}lng BETWEEN ? AND ?))`,
    binds: [JSON.stringify([...by.keys()]), old, fresh, box.minLat, box.maxLat, box.minLng, box.maxLng],
    at: (row) => {
      const c = by.get(row.user_id);
      return c ? { lat: c.lat, lng: c.lng, heading: c.heading } : { lat: row.lat, lng: row.lng, heading: row.heading ?? null };
    },
  };
}

/** Does the trip's object in taxi-live keep its taximeter (setting meter_live)? Else the bookings row does, as before. */
export const meterOn = (s) => !!s.meter_live && on();

/** A call on a trip's taximeter (taxi-live, object "b<id>": meterStart, meterPoint, meterRead, meterStop); undefined when it failed. */
export async function meterCall(id, method, arg) {
  try {
    return await stub('b' + id)[method](arg);
  } catch (e) {
    console.log('meter', method, (e && e.message) || e);
    return undefined;
  }
}

/** A driver is no longer free (an order, offline, blocked): the cells near his last place take his car off. */
export function carGone(env, d) {
  if (!on() || !d || !Number.isFinite(d.lat) || !Number.isFinite(d.lng)) return;
  later((async () => {
    const note = { t: 'gone', id: await carMark(env, d.user_id) };
    await Promise.all(cellsNear(d.lat, d.lng).map((c) => stub(c).cars(note, d.user_id)));
  })());
}

/**
 * A booking changed (every booking_events row comes through here): its passenger, its driver, the driver it is offered to and a driver
 * who just gave it up hear about it; a booking that is searching gets its timer.
 */
export function bookingChanged(db, id, status, note) {
  if (!on()) return;
  later((async () => {
    const b = await db.prepare('SELECT passenger_id, driver_id, offered_to, status FROM bookings WHERE id = ?').bind(id).first();
    if (!b) return;
    const was = /^\d+$/.test(String(note ?? '')) ? Number(note) : null;
    live([b.passenger_id, b.driver_id, was], { t: 'booking', id, status: b.status });
    if (b.offered_to) live([b.offered_to], { t: 'offer', id });
    if (b.status === 'SEARCHING') watchBooking(id);
  })());
}
