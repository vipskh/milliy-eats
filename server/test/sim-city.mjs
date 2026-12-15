// A city in miniature on a local server (never production): 10 drivers, 20 passengers, production's settings and tariffs (read from
// production into ../<scratch>/prod-settings.json and prod-models.json, passed as SIM_SETTINGS / SIM_MODELS), and the prices people see:
// with a destination (Yandex's road, free roads and a jam) and without one (the minimum, then the road at the finish), when the city is
// quiet and when everybody asks at once. Run: SIM_SETTINGS=... SIM_MODELS=... E2E_PORT=88xx node test/sim-city.mjs
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WR = process.env.WRANGLER || 'C:\\Users\\vip1s\\Desktop\\xurmo-delivery\\api\\node_modules\\.bin\\wrangler.cmd';
const PORT = Number(process.env.E2E_PORT || 8899);
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = 'dev-admin-password';
// Windows can keep the database locked for a while after workerd stops, so a run may fail to remove its folder: sweep those left over an hour ago
for (const d of fs.readdirSync(os.tmpdir())) if (d.startsWith('taxi-sim-')) { const p = path.join(os.tmpdir(), d); try { if (Date.now() - fs.statSync(p).mtimeMs > 3600e3) fs.rmSync(p, { recursive: true, force: true }); } catch {} }
const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'taxi-sim-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, p, body, token) {
  const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { s: res.status, j: await res.json().catch(() => ({})) };
}
const admin = (m, p, b) => call(m, '/admin/api/' + p, b, ADMIN);
async function login(phone, role = 'passenger') {
  const s = await call('POST', '/v1/auth/otp/start', { phone });
  const v = await call('POST', '/v1/auth/otp/verify', { phone, code: s.j.dev_code, role });
  if (v.s !== 200) throw new Error('login ' + phone + ' ' + JSON.stringify(v.j));
  return v.j.token;
}
let server;
const stop = () => {
  if (server) spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  try { fs.rmSync(persist, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); } catch (e) { console.error('could not remove ' + persist + ': ' + e.code); }
};
// Ctrl+C: stop wrangler and remove the temp database too
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { stop(); process.exit(130); });

// Amir Temur square; the destination: Chilonzor, 5.0 km by the road
const C = { lat: 41.3111, lng: 69.2797 };
const TO = { lat: 41.2995, lng: 69.2401, text: 'Chilonzor' };
const ROAD_M = 5000, FREE_S = 12 * 60, JAM_S = 28 * 60;
const near = (i, n, km) => { const a = (i / n) * 2 * Math.PI; return { lat: C.lat + (km / 111.32) * Math.cos(a), lng: C.lng + (km / 83.6) * Math.sin(a), text: 'P' + i }; };
const CLASSES = ['go', 'comfort', 'comfort_plus'];

async function main() {
  const mig = spawnSync(WR, ['d1', 'migrations', 'apply', 'taxi-db', '--local', '--persist-to', persist], { cwd: root, shell: true, encoding: 'utf8' });
  if (mig.status !== 0) throw new Error('migrations failed\n' + mig.stdout + mig.stderr);
  server = spawn(WR, ['dev', '-c', 'wrangler.jsonc', '-c', 'wrangler.live.jsonc', '--local', '--port', String(PORT), '--persist-to', persist], { cwd: root, shell: true, stdio: 'ignore' });
  for (let i = 0; i < 90; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch {} await sleep(1000); }

  // production's settings and tariffs (one key at a time: a key the admin cannot set is skipped)
  const ps = JSON.parse(fs.readFileSync(process.env.SIM_SETTINGS, 'utf8'));
  ps.driver_subs = '0';   // the drivers here have no subscriptions; prices do not depend on it
  for (const [k, v] of Object.entries(ps)) await admin('PUT', 'settings', { [k]: Number.isFinite(Number(v)) ? Number(v) : v });
  for (const m of JSON.parse(fs.readFileSync(process.env.SIM_MODELS, 'utf8'))) {
    if (!CLASSES.includes(m.id)) continue;
    await admin('PUT', 'car-models/' + m.id, { name: m.name, seats: m.seats, start_fee: m.start_fee, per_km: m.per_km, per_min_drive: m.per_min_drive, per_min_wait: m.per_min_wait, min_fare: m.min_fare, commission_pct: m.commission_pct, sort: m.sort, enabled: 1 });
  }
  const st = (await admin('GET', 'state')).j;
  console.log('settings: surge', st.settings.surge_on, 'max', st.settings.surge_max, 'min', st.settings.surge_min, 'k', st.settings.surge_k, 'round_to', st.settings.round_to);
  for (const id of CLASSES) { const m = st.car_models.find((x) => x.id === id); console.log(`tariff ${id}: start ${m.start_fee}, km ${m.per_km}, min ${m.per_min_drive}, minimum ${m.min_fare}`); }

  // 10 drivers: 6 Go, 3 Komfort, 1 Komfort+, 0.4-1.8 km from the square
  const drivers = [];
  for (let i = 0; i < 10; i++) {
    const car = i < 6 ? 'go' : i < 9 ? 'comfort' : 'comfort_plus';
    const phone = '998912000' + String(1000 + i).slice(1);
    const r = await admin('POST', 'drivers', { phone, name: 'Sim ' + i, car_model_id: car, plate: '01S' + (100 + i) + 'AA', color: 'oq', verified: 1 });
    if (r.s !== 201) throw new Error('driver ' + JSON.stringify(r.j));
    const t = await login(phone, 'driver');
    await call('POST', '/v1/driver/status', { online: true }, t);
    await call('POST', '/v1/driver/location', near(i, 10, 0.4 + (i % 4) * 0.45), t);
    drivers.push({ t, car });
  }
  // 20 passengers within 1 km
  const pax = [];
  for (let i = 0; i < 20; i++) pax.push({ t: await login('998907000' + String(1000 + i).slice(1)), at: near(i, 20, 0.2 + (i % 5) * 0.2) });

  const quote = async (p, duration_s) => (await call('POST', '/v1/quote', { from: p.at, to: TO, route: { distance_m: ROAD_M, duration_s } }, p.t)).j;
  const row = (title, q, qJam, surgeNoDest) => {
    const f = (qq, id) => qq.options.find((o) => o.car.id === id).fare;
    const mins = Object.fromEntries(CLASSES.map((id) => [id, st.car_models.find((x) => x.id === id).min_fare]));
    const rt = Number(st.settings.round_to) || 100;
    const noDest = (id) => Math.max(rt, Math.round((mins[id] * surgeNoDest) / rt) * rt);
    console.log(`\n${title}  (surge ${q.surge})`);
    console.log('  class         5 km, 12 min (free)   5 km, 28 min (jam)   no destination: shown "Minimal"');
    for (const id of CLASSES) console.log(`  ${id.padEnd(13)} ${String(f(q, id)).padStart(10)}            ${String(f(qJam, id)).padStart(10)}            ${String(noDest(id)).padStart(10)}`);
    const n = Object.fromEntries(q.options.filter((o) => CLASSES.includes(o.car.id)).map((o) => [o.car.id, o.drivers_nearby]));
    console.log('  drivers near (2 km):', JSON.stringify(n));
  };

  // 1. quiet: one passenger looks; nobody else in the city
  const a = pax[0];
  const pinA = (await call('POST', '/v1/pin', a.at, a.t)).j;
  row('1. QUIET: 1 passenger, 10 drivers', await quote(a, FREE_S), await quote(a, JAM_S), pinA.surge ?? 1);

  // 2. rush: all 20 open the app (their pins), then one more asks (a new person: his own surge, not locked)
  for (const p of pax) await call('POST', '/v1/pin', p.at, p.t);
  const late = { t: await login('998907009999'), at: near(3, 20, 0.5) };
  const pinL = (await call('POST', '/v1/pin', late.at, late.t)).j;
  row('2. RUSH: 20 passengers looking, 10 drivers', await quote(late, FREE_S), await quote(late, JAM_S), pinL.surge ?? 1);

  // 3. everybody orders Go (10 with a destination, 10 without): the drivers take what they are offered
  const booked = [];
  for (let i = 0; i < 20; i++) {
    const p = pax[i];
    const body = i % 2 === 0 ? { from: p.at, to: TO, car_model_id: 'go', route: { distance_m: ROAD_M, duration_s: FREE_S } } : { from: p.at, car_model_id: 'go' };
    const b = (await call('POST', '/v1/bookings', body, p.t)).j.booking;
    booked.push({ i, b, dest: i % 2 === 0 });
  }
  let accepted = 0;
  for (let round = 0; round < 4; round++) {
    for (const d of drivers) {
      const o = (await call('GET', '/v1/driver/offer', undefined, d.t)).j.offer;
      if (o && (await call('POST', `/v1/driver/bookings/${o.id}/accept`, {}, d.t)).s === 200) accepted++;
    }
    await sleep(500);
  }
  const states = {};
  const shown = [];
  for (const x of booked) {
    const b = (await call('GET', `/v1/bookings/${x.b.id}`, undefined, pax[x.i].t)).j.booking;
    states[b.status] = (states[b.status] ?? 0) + 1;
    shown.push({ dest: x.dest, status: b.status, price: b.estimate?.fare ?? null, surge: b.surge ?? null, min: b.estimate?.min ?? null });
  }
  console.log('\n3. ORDERS: 20 Go orders (10 with a destination, 10 without), 10 drivers (6 of them Go, Komfort may take Go: see dispatch)');
  console.log('  accepted by a driver:', accepted, ' statuses:', JSON.stringify(states));
  const firstDest = shown.find((s) => s.dest), lastDest = [...shown].reverse().find((s) => s.dest);
  const firstNo = shown.find((s) => !s.dest), lastNo = [...shown].reverse().find((s) => !s.dest);
  console.log('  with a destination, first order:', JSON.stringify(firstDest), ' last order:', JSON.stringify(lastDest));
  console.log('  without a destination, first order:', JSON.stringify(firstNo), ' last order:', JSON.stringify(lastNo));

  // 4. a passenger asking now, while 10+ orders are still searching and the drivers are busy
  const after = { t: await login('998907009998'), at: near(7, 20, 0.6) };
  const pinAfter = (await call('POST', '/v1/pin', after.at, after.t)).j;
  row('4. AFTER: drivers busy, orders still searching', await quote(after, FREE_S), await quote(after, JAM_S), pinAfter.surge ?? 1);
}

main()
  .catch((e) => { console.error('ERROR', e); process.exitCode = 1; })
  .finally(stop);
