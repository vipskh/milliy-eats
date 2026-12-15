// Passengers who only look (a pin every 60 s, no order) around Beruniy's centre, on PRODUCTION: the demand that raises the price.
// Run: SIM_LOOK=40 SIM_MIN=10 node test/sim-beruniy-look.mjs
const BASE = 'https://taxi-server.xurmo-web.workers.dev';
const N = Number(process.env.SIM_LOOK || 40), END = Date.now() + Number(process.env.SIM_MIN || 10) * 60_000;
const C = { lat: 41.6913, lng: 60.7525 };
const post = (p, b, t) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: JSON.stringify(b) }).then((r) => r.json()).catch(() => ({}));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function look(i) {
  const phone = '998907001' + String(100 + i);
  const s = await post('/v1/auth/otp/start', { phone });
  const t = (await post('/v1/auth/otp/verify', { phone, code: s.dev_code, role: 'passenger' })).token;
  const a = Math.random() * 2 * Math.PI, r = Math.sqrt(Math.random()) * Number(process.env.SIM_R || 1.2);
  const at = { lat: C.lat + (r / 111.32) * Math.cos(a), lng: C.lng + (r / 83.2) * Math.sin(a) };
  while (Date.now() < END) { const p = await post('/v1/pin', at, t); if (i === 0) console.log(new Date().toLocaleTimeString(), 'surge', p.surge); await sleep(60_000); }
}
await Promise.all(Array.from({ length: N }, (_, i) => sleep(i * 300).then(() => look(i))));
