// Beruniy on PRODUCTION, to watch on a phone: 20 SIM drivers drive around the centre, take what they are offered, drive to the pickup,
// carry the passenger and finish; SIM passengers order at random times over the run. Drivers must be seeded first (sim-beruniy.sql).
// Run: SIM_PAX=40 SIM_MIN=15 node test/sim-beruniy.mjs      (cleanup: sim-beruniy-clean.sql)
const BASE = process.env.SIM_BASE || 'https://taxi-server.xurmo-web.workers.dev';
const N_DRV = Number(process.env.SIM_DRV || 20);
const N_PAX = Number(process.env.SIM_PAX || 40);
const MINUTES = Number(process.env.SIM_MIN || 15);
const C = { lat: 41.6913, lng: 60.7525 }; // Beruniy centre
const KM_LAT = 111.32, KM_LNG = 83.2;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const stats = { req: 0, err: 0, ordered: 0, accepted: 0, finished: 0, cancelled: 0, waitS: [] };

async function call(method, p, body, token) {
  stats.req++;
  try {
    const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (res.status >= 500) stats.err++;
    return { s: res.status, j };
  } catch {
    stats.err++;
    return { s: 0, j: {} };
  }
}
async function login(phone, role) {
  const s = await call('POST', '/v1/auth/otp/start', { phone });
  const v = await call('POST', '/v1/auth/otp/verify', { phone, code: s.j.dev_code, role });
  if (v.s !== 200) throw new Error('login ' + phone + ' ' + JSON.stringify(v.j));
  return v.j.token;
}
const around = (kmMax) => { const a = rnd(0, 2 * Math.PI), r = Math.sqrt(Math.random()) * kmMax; return { lat: C.lat + (r / KM_LAT) * Math.cos(a), lng: C.lng + (r / KM_LNG) * Math.sin(a) }; };
const km = (a, b) => Math.hypot((a.lat - b.lat) * KM_LAT, (a.lng - b.lng) * KM_LNG);
/** One step of `m` metres from a towards b. */
const step = (a, b, m) => { const d = km(a, b) * 1000; if (d <= m) return { ...b }; const f = m / d; return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f }; };
const end = Date.now() + MINUTES * 60_000;

async function driver(i) {
  const phone = '998912000' + (500 + i);
  const t = await login(phone, 'driver');
  let at = around(2.5), goal = around(2.5);
  await call('POST', '/v1/driver/status', { online: true }, t);
  const go = async (to, mps, every) => { // drive to a place, reporting the position
    while (km(at, to) > 0.02) {
      at = step(at, to, mps * every);
      await call('POST', '/v1/driver/location', { ...at, speed: mps, heading: 0 }, t);
      await sleep(every * 1000);
    }
  };
  while (Date.now() < end) {
    // idle: cruise slowly, ask for an offer every 3 s, report every 5 s
    for (let k = 0; k < 2; k++) {
      const o = (await call('GET', '/v1/driver/offer', undefined, t)).j.offer;
      if (o) {
        const a = await call('POST', `/v1/driver/bookings/${o.id}/accept`, {}, t);
        if (a.s === 200) {
          stats.accepted++;
          const b = a.j.booking || o;
          const from = { lat: b.from?.lat ?? b.from_lat, lng: b.from?.lng ?? b.from_lng };
          const to = b.to?.lat ? { lat: b.to.lat, lng: b.to.lng } : b.to_lat ? { lat: b.to_lat, lng: b.to_lng } : around(3);
          await go(from, 9, 2);
          await call('POST', `/v1/driver/bookings/${o.id}/arrived`, {}, t);
          await sleep(20_000);
          await call('POST', `/v1/driver/bookings/${o.id}/start`, {}, t);
          await go(to, 10, 2);
          const f = await call('POST', `/v1/driver/bookings/${o.id}/finish`, {}, t);
          if (f.s === 200) stats.finished++;
          goal = around(2.5);
        }
      }
      await sleep(2500);
    }
    if (km(at, goal) < 0.05) goal = around(2.5);
    at = step(at, goal, 5 * 5);
    await call('POST', '/v1/driver/location', { ...at, speed: 5, heading: 0 }, t);
  }
  await call('POST', '/v1/driver/status', { online: false }, t);
}

async function passenger(i) {
  await sleep(rnd(0, Number(process.env.SIM_SPREAD || MINUTES - 4) * 60_000));
  if (Date.now() > end) return;
  const t = await login('998907000' + (500 + i), 'passenger');
  const from = around(2), to = around(3);
  const roadM = Math.round(km(from, to) * 1300);
  await call('POST', '/v1/pin', from, t);
  const body = Math.random() < 0.7 ? { from, to: { ...to, text: 'SIM manzil' }, car_model_id: 'go', route: { distance_m: roadM, duration_s: Math.round(roadM / 8) } } : { from, car_model_id: 'go' };
  const r = await call('POST', '/v1/bookings', body, t);
  const id = r.j.booking?.id;
  if (!id) return;
  stats.ordered++;
  const t0 = Date.now();
  while (Date.now() - t0 < 4 * 60_000) { // nobody in 4 minutes: the passenger gives up
    await sleep(5000);
    const st = (await call('GET', `/v1/bookings/${id}`, undefined, t)).j.booking?.status;
    if (st && st !== 'SEARCHING' && st !== 'PENDING') { stats.waitS.push(Math.round((Date.now() - t0) / 1000)); return; }
  }
  await call('POST', `/v1/bookings/${id}/cancel`, {}, t);
  stats.cancelled++;
}

const report = () => {
  const w = stats.waitS, avg = w.length ? Math.round(w.reduce((a, b) => a + b, 0) / w.length) : '-';
  console.log(new Date().toLocaleTimeString(), `orders ${stats.ordered}, accepted ${stats.accepted}, finished ${stats.finished}, gave up ${stats.cancelled}, wait avg ${avg}s, requests ${stats.req}, 5xx/net ${stats.err}`);
};
const tick = setInterval(report, 30_000);
console.log(`Beruniy: ${N_DRV} drivers, ${N_PAX} passengers, ${MINUTES} min on ${BASE}`);
await Promise.all([...Array.from({ length: N_DRV }, (_, i) => driver(i).catch((e) => console.error('driver', i, e.message))), ...Array.from({ length: N_PAX }, (_, i) => passenger(i).catch((e) => console.error('pax', i, e.message)))]);
clearInterval(tick);
report();
