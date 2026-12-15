// taxi-live: the sockets, apart from the API (taxi-server), as Uber keeps its push layer (RAMEN) apart from the business logic, so that
// deploying the API (often) never drops a phone's socket; this Worker changes rarely.
//
// One class, Hub, four uses (see src/live.js, the API's side, for the notes it sends):
//   "u<id>"  a person's sockets (GET /v1/live): notes to the phones; a driver's socket also carries his place ({t:'pos'})
//   "b<id>"  a searching booking's timer (an alarm moves it on to the next driver, or cancels it)
//   "c<y>_<x>" a city cell: the cars near for the passengers' maps, and the free drivers' places in memory (dispatch, quote, demand)
//   "e<y>_<x>:<k>" a city cell's Eats, in a few shards (k): the customers' Eats screens there hear a restaurant or a dish change
//   "gw"     the SMS gateway phone ("Milliy SMS")
//   "s<id>", "eo<id>"  the API's timers: a ride booked ahead is released on time, an Eats order nobody accepts is reminded and cancelled
// It holds no business logic: what a place means for the taximeter, when a search moves on, what to do with a text, the API decides,
// asked over the service binding API (POST /internal/..., with the shared secret INTERNAL_KEY). This file imports nothing of the API.
import { DurableObject } from 'cloudflare:workers';

const now = () => Math.floor(Date.now() / 1000);
function haversine(aLat, aLng, bLat, bLng) {
  const r = Math.PI / 180;
  const dLat = (bLat - aLat) * r;
  const dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
const point = (o) => o && Number.isFinite(o.lat) && Number.isFinite(o.lng) && Math.abs(o.lat) <= 90 && Math.abs(o.lng) <= 180;
const pt = (p) => Number(p.lat).toFixed(5) + ',' + Number(p.lng).toFixed(5);

// the cells: the same numbers as src/live.js (the API's side)
const CELL = 10;        // cells of 1/10 degree
const REACH_M = 5000;   // a cell hears of every free driver within this of it; the cars sent to a passenger within this of his pickup
const WARM_MS = 30000;  // a cell running less than this may not have heard of everybody yet
const NOTES_KEPT = 50;          // a person's last notes kept for a phone that comes back ...
const NOTES_S = 300;            // ... for this long
const METER_SAVE = 10;          // the taximeter is kept every this many points ...
const METER_SAVE_MS = 10000;    // ... or this often, whichever comes first

/** The cells that must hear of a car here (src/live.js cellsNear): its own, and each neighbour whose side is within reach. */
function cellsNear(lat, lng) {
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

// named Hub (not Live): the API's own old class Live is deleted by its migration live-2, and a binding cannot share the name
export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    // a city cell: the free drivers heard of (user id -> place), since when this object runs (a fresh one is still filling)
    this.free = new Map();
    this.since = Date.now();
  }

  /** The API, for what a note means (POST /internal/<what>). */
  async api(what, body) {
    const res = await this.env.API.fetch('https://api/internal/' + what, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal': this.env.INTERNAL_KEY ?? '' },
      body: JSON.stringify(body ?? {}),
    });
    if (!res.ok) throw new Error('internal/' + what + ' ' + res.status);
    return res.json();
  }

  /** A phone opens its socket (the API has already checked who it is). */
  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const path = new URL(req.url).pathname;
    if (path === '/v1/live/cars') return this.watchCars(req);
    if (path === '/v1/live/eats') return this.watchEats(req);
    if (path === '/v1/gateway') return this.gatewayOpen();
    // a person has a few phones at most; an app that reconnects without closing leaves old sockets behind: keep the newest 5
    const old = this.ctx.getWebSockets();
    for (const ws of old.slice(0, Math.max(0, old.length - 4))) {
      try { ws.close(4000, 'replaced'); } catch { /* already gone */ }
    }
    const { 0: client, 1: server } = new WebSocketPair();
    // who it is (the API checked the token): a driver's socket also carries his place
    const me = JSON.parse(req.headers.get('X-Me') || 'null');
    this.ctx.acceptWebSocket(server, ['me']);
    server.serializeAttachment(me ? { u: me.u, r: me.r } : null);
    // the notes are numbered (seq): a phone coming back says the last it had (since) and gets the ones it missed, as Uber's push
    // platform does; a first connection learns where the count is
    const { seq = 0, notes = [] } = await this.ctx.storage.get(['seq', 'notes']).then((m) => Object.fromEntries(m));
    server.send(JSON.stringify({ t: 'hello', at: now(), seq }));
    if (Number.isInteger(me?.since)) {
      for (const n of notes) if (n.note.seq > me.since && n.at >= now() - NOTES_S) server.send(JSON.stringify(n.note));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  /** A note to every open socket of this person: numbered and kept a while (not the driver's place, sent every second: only the last counts). */
  async send(msg) {
    // a driver's order changed (offered, taken, cancelled, finished): his reports go to the API again, which plans anew
    if (msg && (msg.t === 'booking' || msg.t === 'offer' || msg.t === 'me')) this.plan = null;
    let note = msg;
    if (msg.t !== 'pos') {
      const got = Object.fromEntries(await this.ctx.storage.get(['seq', 'notes']));
      const seq = (got.seq ?? 0) + 1;
      note = { ...msg, seq };
      const notes = (got.notes ?? []).filter((n) => n.at >= now() - NOTES_S).slice(-(NOTES_KEPT - 1));
      notes.push({ note, at: now() });
      await this.ctx.storage.put({ seq, notes });
    }
    const text = JSON.stringify(note);
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(text); } catch { /* closing */ }
    }
  }

  // ---- the city cell
  /** A passenger's map opens its socket here: who he is and where his pickup is ride on the socket. */
  watchCars(req) {
    const at = JSON.parse(req.headers.get('X-Cars') || 'null');
    if (!point(at)) return new Response('no point', { status: 400 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, ['cars']);
    server.serializeAttachment({ u: at.u, lat: at.lat, lng: at.lng });
    server.send(JSON.stringify({ t: 'hello', at: now() }));
    return new Response(null, { status: 101, webSocket: client });
  }

  /** A customer's Eats screen opens its socket here (the cell of its delivery point, one of the cell's shards). */
  watchEats(req) {
    const me = JSON.parse(req.headers.get('X-Eats') || 'null');
    if (!me) return new Response('no user', { status: 400 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, ['eats']);
    server.serializeAttachment({ u: me.u });
    server.send(JSON.stringify({ t: 'hello', at: now() }));
    return new Response(null, { status: 101, webSocket: client });
  }

  /** A restaurant or a dish near changed: every Eats screen in this shard hears it, the data in the note (nobody has to ask). */
  eats(note) {
    const text = JSON.stringify(note);
    for (const ws of this.ctx.getWebSockets('eats')) {
      try { ws.send(text); } catch { /* closing */ }
    }
  }

  /** One report of a driver under a plan (see webSocketMessage): to his passengers, his trip's taximeter, the cells near. */
  async carry(plan, uid, p) {
    const hub = (name) => this.env.LIVE.get(this.env.LIVE.idFromName(name));
    const heading = Number.isFinite(p.heading) ? p.heading : null;
    const jobs = plan.trips.map((r) => hub('u' + r.p).send({ t: 'pos', id: r.id, lat: p.lat, lng: p.lng, heading }));
    if (plan.meter) jobs.push(hub('b' + plan.meter).meterPoint({ lat: p.lat, lng: p.lng, at: now() }));
    if (plan.car) {
      const note = { t: 'car', id: plan.car.id, lat: Math.round(p.lat * 1e5) / 1e5, lng: Math.round(p.lng * 1e5) / 1e5, heading: heading === null ? null : Math.round(heading), car: plan.car.car };
      for (const c of cellsNear(p.lat, p.lng)) jobs.push(hub(c).cars(note, uid));
    }
    const out = await Promise.allSettled(jobs);
    // a part that did not take it (the trip's object restarting): the API takes the next one, and plans again
    if (out.some((x) => x.status === 'rejected')) this.plan = null;
  }

  /** A car moved or is gone: the passengers near hear it (a car is never shown to the driver himself). */
  cars(note, uid) {
    if (note.t === 'car') this.free.set(uid, { lat: note.lat, lng: note.lng, heading: note.heading, at: now() });
    else if (note.t === 'gone') this.free.delete(uid);
    const text = JSON.stringify(note);
    for (const ws of this.ctx.getWebSockets('cars')) {
      const a = ws.deserializeAttachment();
      if (!a || a.u === uid) continue;
      if (note.t === 'car' && haversine(a.lat, a.lng, note.lat, note.lng) > REACH_M) continue;
      try { ws.send(text); } catch { /* closing */ }
    }
  }

  /** The free drivers within `radiusM` of a point of this cell, heard of in the last `freshS` seconds; `warm`: running long enough to know them all. */
  freeNear(lat, lng, radiusM, freshS) {
    const t = now();
    const list = [];
    for (const [uid, c] of this.free) {
      if (c.at < t - freshS) {
        this.free.delete(uid);
        continue;
      }
      if (haversine(lat, lng, c.lat, c.lng) <= radiusM) list.push({ uid, lat: c.lat, lng: c.lng, heading: c.heading });
    }
    return { warm: Date.now() - this.since >= WARM_MS, list };
  }

  // ---- the SMS gateway phone, object "gw"
  /** The gateway phone connects: one at a time (a new one replaces the old), and it gets what is waiting at once. */
  async gatewayOpen() {
    for (const old of this.ctx.getWebSockets('gw')) {
      try { old.close(4000, 'replaced'); } catch { /* already gone */ }
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, ['gw']);
    server.serializeAttachment({ gw: true, at: now() });
    server.send(JSON.stringify({ t: 'hello', at: now() }));
    await this.flushSms();
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Hands the phone the texts waiting (and keeps an alarm while some have no answer yet, to hand them again). */
  async flushSms() {
    const ws = this.ctx.getWebSockets('gw').at(-1);
    if (!ws) return;
    const { rows, waiting } = await this.api('sms/take');
    for (const r of rows) {
      try { ws.send(JSON.stringify({ t: 'sms', id: r.id, to: r.to_phone, text: r.text })); } catch { /* closing: handed again later */ }
    }
    if (waiting) await this.ctx.storage.setAlarm(Date.now() + 61000);
  }

  /** For the admin: is the gateway phone on, since when. */
  gatewayState() {
    const ws = this.ctx.getWebSockets('gw').at(-1);
    return ws ? { connected: true, since: ws.deserializeAttachment()?.at ?? null } : { connected: false };
  }

  /** What the gateway phone says: how a text went, or a text it received (kept by the API). */
  async gatewayMessage(msg) {
    let m;
    try { m = JSON.parse(msg); } catch { return; }
    if (m.t === 'sent' && Number.isInteger(m.id)) await this.api('sms/sent', { id: m.id, ok: !!m.ok, error: m.error ?? null });
    else if (m.t === 'in' && m.from && typeof m.text === 'string') await this.api('sms/in', { from: String(m.from), text: m.text });
    await this.flushSms();
  }

  /** A person's sockets: a driver's place ({t:'pos'}); a passenger's map socket: where its pickup moved; the gateway phone talks. */
  async webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg[0] !== '{') return;
    const tags = this.ctx.getTags(ws);
    try {
      if (tags.includes('gw')) return await this.gatewayMessage(msg);
      if (tags.includes('me')) {
        const m = JSON.parse(msg);
        const me = ws.deserializeAttachment();
        // the same as POST /v1/driver/location, without a request each time: the API checks him and answers with a plan for the next
        // seconds, then this object carries his reports itself (the passenger's car, the taximeter, the cells) until the plan runs out
        // or his order changes (`ph`, his app's phase; a booking note) — one call to the API (and the database) every 10-25 s, not every 1 s
        if (m.t === 'pos' && me?.r === 'driver' && point(m)) {
          const p = { lat: m.lat, lng: m.lng, heading: Number.isFinite(m.heading) ? m.heading : null };
          const ph = typeof m.ph === 'string' ? m.ph : null;
          const plan = this.plan;
          if (plan && Date.now() < plan.until && plan.ph === ph && plan.u === me.u) return await this.carry(plan, me.u, p);
          const r = await this.api('pos', { u: me.u, ...p });
          this.plan = r?.plan && r.plan.ttl > 0 ? { ...r.plan, u: me.u, ph, until: Date.now() + r.plan.ttl * 1000 } : null;
        }
        return;
      }
      const a = ws.deserializeAttachment();
      if (!a) return;
      const at = JSON.parse(msg).at;
      if (point(at)) ws.serializeAttachment({ ...a, lat: at.lat, lng: at.lng });
    } catch (e) {
      console.log('live message', (e && e.message) || e);
    }
  }
  webSocketClose(ws, code) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch { /* already closed */ }
  }
  webSocketError() {}

  // ---- the booking timer
  /** Looks after booking `id` while it searches: the API says when it next needs moving on. */
  async watch(id) {
    await this.ctx.storage.put('booking', id);
    await this.planned((await this.api('plan', { id })).at);
  }

  async planned(at) {
    // no longer searching: only the timer's own key goes (the same object keeps the trip's taximeter later)
    if (at == null) {
      await this.ctx.storage.delete('booking');
      await this.ctx.storage.deleteAlarm();
    } else await this.ctx.storage.setAlarm(Math.max(at, now() + 1) * 1000);
  }

  // ---- the taximeter of a trip (object "b<id>"): it measures (km, standing time, the road), the API prices.
  // Every report is taken in memory (every second over the driver's socket); kept in the object's storage every METER_SAVE points or
  // METER_SAVE_MS, so a restart loses at most those few seconds, and the next point counts on from the last kept one. The rules are the
  // same as they were in the bookings row: a gap over a minute or a jump faster than 60 m/s (216 km/h) is not driving; under 1.5 m/s is
  // standing (counted as waiting for gaps up to 30 s); the road is the moving points (60 000 characters at most).
  async meterLoad() {
    if (this.meter === undefined) this.meter = (await this.ctx.storage.get('meter')) ?? null;
    return this.meter;
  }

  async meterSave(m) {
    m.unsaved = 0;
    m.savedAt = Date.now();
    await this.ctx.storage.put('meter', m);
  }

  /** The trip started at `last` (the driver's place then, or null). */
  async meterStart({ last, track }) {
    this.meter = { dist: 0, wait: 0, points: 0, last: last ?? null, track: track ?? '', unsaved: 0, savedAt: 0 };
    await this.meterSave(this.meter);
    return true;
  }

  /** One report {lat, lng, at}: what the taximeter says now (without the road). */
  async meterPoint(p) {
    const m = await this.meterLoad();
    if (!m || !point(p) || !Number.isFinite(p.at)) return null;
    const l = m.last;
    const dt = l ? p.at - l.at : 0;
    const dist = l ? haversine(l.lat, l.lng, p.lat, p.lng) : 0;
    if (l && dt > 0 && dt <= 60 && dist / dt <= 60) {
      const moving = dist / dt >= 1.5;
      if (moving) m.dist += Math.round(dist);
      else if (dt <= 30) m.wait += dt;
      m.points += 1;
      if (moving && m.track.length < 60000) m.track = (m.track ? m.track + ';' : '') + pt(p);
    }
    m.last = { lat: p.lat, lng: p.lng, at: p.at };
    m.unsaved += 1;
    if (m.unsaved >= METER_SAVE || Date.now() - m.savedAt >= METER_SAVE_MS) await this.meterSave(m);
    return { dist: m.dist, wait: m.wait, points: m.points, last: m.last };
  }

  /** What the taximeter says (with the road when `track`), or null when it never started. */
  async meterRead(track = false) {
    const m = await this.meterLoad();
    return m ? { dist: m.dist, wait: m.wait, points: m.points, last: m.last, ...(track ? { track: m.track } : {}) } : null;
  }

  /** The trip is over and priced: the taximeter goes. */
  async meterStop() {
    this.meter = null;
    await this.ctx.storage.delete('meter');
    return true;
  }

  // ---- a timer of the API's (object "s<id>" a ride booked ahead, "eo<id>" an Eats order waiting for the restaurant): at each alarm
  // the API does what is due and says when it needs the next one (null: done)
  async timer(kind, id) {
    await this.ctx.storage.put('timer', { kind, id });
    await this.timerAt((await this.api('timer', { kind, id, plan: true })).at);
  }

  async timerAt(at) {
    if (at == null) {
      await this.ctx.storage.delete('timer');
      await this.ctx.storage.deleteAlarm();
    } else await this.ctx.storage.setAlarm(Math.max(at, now() + 1) * 1000);
  }

  async alarm() {
    // the gateway object: texts handed to the phone with no answer are handed again
    if (this.ctx.getWebSockets('gw').length) return this.flushSms();
    const tm = await this.ctx.storage.get('timer');
    if (tm) return this.timerAt((await this.api('timer', tm)).at);
    const id = await this.ctx.storage.get('booking');
    if (!id) return;
    await this.planned((await this.api('tick', { id })).at);
  }
}

/** taxi-live has no routes of its own: the phones reach it through the API (which checks who they are). */
export default {
  fetch() {
    return new Response('taxi-live', { status: 404 });
  },
};
