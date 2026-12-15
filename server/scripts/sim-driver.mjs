// A pretend driver for trying the passenger app without a driver app: registers itself (admin API), goes online, takes the offered
// booking, drives to the pickup in a straight line, waits, runs the trip with the taximeter fed by GPS pings, and finishes.
//   node scripts/sim-driver.mjs [phone] [car_model_id] [start_lat,start_lng]
// BASE (default http://127.0.0.1:8789) and ADMIN (default dev-admin-password) can be set in the environment.
const BASE = process.env.BASE || 'http://127.0.0.1:8789';
const ADMIN = process.env.ADMIN || 'dev-admin-password';
const phone = process.argv[2] || '998911000001';
const car = process.argv[3] || 'cobalt';
const [lat0, lng0] = (process.argv[4] || '41.3025,69.2745').split(',').map(Number);
const SPEED = Number(process.env.SPEED || 14);   // metres per second

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, body, token) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token || '') }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { s: res.status, j: await res.json().catch(() => ({})) };
}
const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);

await call('POST', '/admin/api/drivers', { phone, name: 'Sim Haydovchi', car_model_id: car, plate: '01 S 777 SS', color: 'Oq', verified: 1 }, ADMIN);
const st = await call('POST', '/v1/auth/otp/start', { phone });
const v = await call('POST', '/v1/auth/otp/verify', { phone, code: st.j.dev_code, role: 'driver' });
if (!v.j.token) { console.log('sign-in failed', st, v); process.exit(1); }
const T = v.j.token;
await call('POST', '/v1/driver/location', { lat: lat0, lng: lng0 }, T);
log('online', (await call('POST', '/v1/driver/status', { online: true }, T)).s, 'at', lat0, lng0, car);

let pos = { lat: lat0, lng: lng0 };
const metersTo = (p) => {
  const k = 111320;
  return Math.hypot((p.lat - pos.lat) * k, (p.lng - pos.lng) * k * Math.cos((pos.lat * Math.PI) / 180));
};
const stepTo = (p) => {
  const d = metersTo(p);
  const f = d <= SPEED ? 1 : SPEED / d;
  pos = { lat: pos.lat + (p.lat - pos.lat) * f, lng: pos.lng + (p.lng - pos.lng) * f };
  return metersTo(p);
};
let arrivedAt = 0, startedAt = 0;
for (;;) {
  await call('POST', '/v1/driver/location', pos, T);
  const act = (await call('GET', '/v1/driver/active', undefined, T)).j.booking;
  if (!act) {
    const offer = (await call('GET', '/v1/driver/offer', undefined, T)).j.offer;
    if (offer) {
      log('offer', offer.number, 'from', offer.from.text, 'to', offer.to?.text ?? '-', offer.estimate.fare, 'accept:', (await call('POST', `/v1/driver/bookings/${offer.id}/accept`, {}, T)).s);
    }
  } else if (act.status === 'ACCEPTED') {
    const left = stepTo(act.from);
    if (left < 30) { log('arrived', (await call('POST', `/v1/driver/bookings/${act.id}/arrived`, {}, T)).s); arrivedAt = Date.now(); }
  } else if (act.status === 'ARRIVED') {
    if (Date.now() - arrivedAt > (Number(process.env.WAIT || 10)) * 1000) { log('start', (await call('POST', `/v1/driver/bookings/${act.id}/start`, {}, T)).s); startedAt = Date.now(); }
  } else if (act.status === 'IN_PROGRESS') {
    const target = act.to ?? { lat: act.from.lat + 0.01, lng: act.from.lng };
    const left = stepTo(target);
    if (left < 30) {
      const r = await call('POST', `/v1/driver/bookings/${act.id}/finish`, {}, T);
      log('finish', r.s, 'fare', r.j.booking?.fare, 'meter', JSON.stringify(r.j.booking?.meter));
    }
  }
  await sleep(1100);
}
