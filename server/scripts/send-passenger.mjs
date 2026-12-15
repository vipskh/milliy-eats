// Sends a pretend passenger's booking to a driver who is online: waits until the driver (phone argument) is online with a fresh
// position, then books a ride that starts about 700 m from them. Prints what happens to the booking until it ends.
//   node scripts/send-passenger.mjs [driver_phone] [car_model_id]
const BASE = process.env.BASE || 'http://127.0.0.1:8789';
const ADMIN = process.env.ADMIN || 'dev-admin-password';
const driverPhone = process.argv[2] || '998911000001';
const car = process.argv[3] || 'go';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (m, p, b, t) => {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (t || '') }, body: b === undefined ? undefined : JSON.stringify(b) });
  return { s: r.status, j: await r.json().catch(() => ({})) };
};
const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);

log('waiting for the driver', driverPhone, 'to go online (press "Ishni boshlash" in the app)…');
let d;
for (let i = 0; i < 300; i++) {
  const st = (await call('GET', '/admin/api/state', undefined, ADMIN)).j;
  d = st.drivers?.find((x) => x.phone === driverPhone);
  if (d && d.status === 'online' && d.lat != null && Date.now() / 1000 - d.located_at < 60) break;
  d = null;
  await sleep(2000);
}
if (!d) { log('the driver did not go online in 10 minutes'); process.exit(1); }
log('driver online at', d.lat, d.lng);

const phone = '998909990000';
const s = await call('POST', '/v1/auth/otp/start', { phone });
const v = await call('POST', '/v1/auth/otp/verify', { phone, code: s.j.dev_code });
await call('PATCH', '/v1/me', { name: 'Test Yo‘lovchi' }, v.j.token);
const from = { lat: d.lat + 0.006, lng: d.lng, text: 'Sinov: Amir Temur ko‘chasi 15' };
const to = { lat: d.lat + 0.03, lng: d.lng - 0.02, text: 'Sinov: Chilonzor, Bunyodkor 4' };
// what the passenger asks for: OPTIONS=pets,wheelchair COMMENT='...' OTHER='Ism:998901234567' PROMO=MILLIY10 PAY=WALLET
const extra = {};
if (process.env.OPTIONS) extra.options = process.env.OPTIONS.split(',');
if (process.env.COMMENT) extra.comment = process.env.COMMENT;
if (process.env.OTHER) { const [name, phone] = process.env.OTHER.split(':'); extra.for_other = { name, phone }; }
if (process.env.PROMO) extra.promo_code = process.env.PROMO;
if (process.env.PAY) extra.payment_method = process.env.PAY;
const b = await call('POST', '/v1/bookings', { from, to, car_model_id: car, client_key: 'send' + Date.now(), ...extra }, v.j.token);
if (!b.j.booking) { log('booking failed', JSON.stringify(b.j)); process.exit(1); }
log('booked', b.j.booking.number, 'estimate', JSON.stringify(b.j.booking.estimate));

let last = '';
let greeted = false, lastMsg = 0;
for (let i = 0; i < 400; i++) {
  const r = (await call('GET', '/v1/bookings/' + b.j.booking.id, undefined, v.j.token)).j.booking;
  const line = `${r.status} driver=${r.driver ? r.driver.name : '-'} meter=${r.meter.distance_m}m/${r.meter.wait_s}s fare=${r.fare ?? r.meter.fare_so_far}`;
  if (line !== last) log(line);
  last = line;
  // the passenger writes once the driver is on the way, and shows what the driver writes back
  if (r.status === 'ACCEPTED' && !greeted) {
    greeted = true;
    await call('POST', '/v1/bookings/' + b.j.booking.id + '/messages', { text: 'Salom! Men Amir Temur xiyobonidaman, ko‘k kurtkada.' }, v.j.token);
    log('passenger wrote: Salom! Men Amir Temur xiyobonidaman');
  }
  if (['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(r.status)) {
    const ms = (await call('GET', '/v1/bookings/' + b.j.booking.id + '/messages?after=' + lastMsg, undefined, v.j.token)).j.messages ?? [];
    for (const m of ms) { lastMsg = m.id; if (!m.mine) log('driver wrote:', m.text); }
  }
  if (r.status === 'COMPLETED' || r.status === 'CANCELLED') break;
  await sleep(2000);
}
