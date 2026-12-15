// End-to-end test: starts a mock route server and the Worker (wrangler dev --local on a fresh database), then walks through
// sign-in, driver registration, the quote, the dispatcher (offer, decline, expiry, timeout), cancel flows and the taximeter.
// Run: npm test   (WRANGLER=<path to wrangler> if it is not in node_modules/.bin)
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import nodeCrypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WR = process.env.WRANGLER || (fs.existsSync(path.join(root, 'node_modules/.bin/wrangler.cmd')) ? path.join(root, 'node_modules/.bin/wrangler.cmd') : 'C:\\Users\\vip1s\\Desktop\\xurmo-delivery\\api\\node_modules\\.bin\\wrangler.cmd');
const PORT = Number(process.env.E2E_PORT || 8795), OSRM_PORT = 8790;
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = 'dev-admin-password';
// Windows can keep the database locked for a while after workerd stops, so a run may fail to remove its folder: sweep those left over an hour ago
for (const d of fs.readdirSync(os.tmpdir())) if (d.startsWith('taxi-e2e-')) { const p = path.join(os.tmpdir(), d); try { if (Date.now() - fs.statSync(p).mtimeMs > 3600e3) fs.rmSync(p, { recursive: true, force: true }); } catch {} }
const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'taxi-e2e-'));

let passed = 0, failed = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); }
}
async function call(method, p, body, token) {
  const go = () => fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  // sql() below blocks node for seconds and the server closes the idle keep-alive socket meanwhile: a reset is tried once more
  const res = await go().catch((e) => (e?.cause?.code === 'ECONNRESET' ? go() : Promise.reject(e)));
  const j = await res.json().catch(() => ({}));
  return { s: res.status, j };
}
const admin = (m, p, b) => call(m, '/admin/api/' + p, b, ADMIN);
/** A statement on the local database (to move a trip's clock for RideCheck). */
// through the running server (TEST_HOOKS): a second wrangler on the same files broke taxi-live's storage
const sql = async (q) => { const r = await fetch(BASE + '/internal/sql', { method: 'POST', headers: { 'X-Internal': 'dev-internal-key', 'Content-Type': 'application/json' }, body: JSON.stringify({ q }) }); if (!r.ok) throw new Error('sql failed: ' + q + ' ' + r.status); };
/** taxi-live's alarm asking the API to look at a booking (as it does every minute during a trip). */
const tick = (id) => fetch(BASE + '/internal/tick', { method: 'POST', headers: { 'X-Internal': 'dev-internal-key', 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).then((r) => r.json());

// a mock OSRM: the distance is the straight line x 1.3, at 10 m/s
const hav = (a, b, c, d) => { const R = 6371000, r = Math.PI / 180, dl = (c - a) * r, dg = (d - b) * r; const x = Math.sin(dl / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dg / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const osrm = http.createServer((req, res) => {
  const m = req.url.match(/driving\/([^?]+)/);
  res.setHeader('Content-Type', 'application/json');
  if (!m) return res.end(JSON.stringify({ code: 'InvalidUrl' }));
  // the road is the sum of the legs between all the points (pickup, a stop, the destination)
  const pts = m[1].split(';').map((s) => s.split(',').map(Number));
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += hav(pts[i - 1][1], pts[i - 1][0], pts[i][1], pts[i][0]) * 1.3;
  res.end(JSON.stringify({ code: 'Ok', routes: [{ distance: d, duration: d / 10 }] }));
});

// a mock Eskiz: /auth/login hands out a token, /message/sms/send takes the form and keeps it
const eskiz = { logins: 0, sent: [], failFor: '998900000500' };
const eskizServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    const field = (n) => (body.match(new RegExp('name="' + n + '"\r\n\r\n([^\r]*)')) || [])[1];
    if (req.url === '/auth/login') {
      eskiz.logins++;
      return res.end(JSON.stringify({ message: 'token_generated', data: { token: 'tok' + eskiz.logins }, token_type: 'bearer' }));
    }
    if (req.url === '/message/sms/send') {
      if (req.headers.authorization !== 'Bearer tok' + eskiz.logins || eskiz.expireNext) { eskiz.expireNext = false; res.statusCode = 401; return res.end('{}'); }
      if (field('mobile_phone') === eskiz.failFor) { res.statusCode = 500; return res.end('{}'); }
      eskiz.sent.push({ to: field('mobile_phone'), text: field('message'), from: field('from') });
      return res.end(JSON.stringify({ id: 'x', status: 'waiting' }));
    }
    res.statusCode = 404; res.end('{}');
  });
});

// a mock Telegram Bot API: it keeps what the bot sends
const tgSent = [];
// a fake Gemini (src/assistant.js, src/aikey.js): the key "good-gemini-key-0000001234" works; a question about the wallet calls get_wallet,
// one about a refund calls handoff_to_operator; after a tool's answer it says what the tool gave
const gem = { calls: 0, tools: [], system: '' };
const gemServer = http.createServer((req, res) => {
  let b = '';
  req.on('data', (d) => (b += d));
  req.on('end', () => {
    const ok = req.headers['x-goog-api-key'] === 'good-gemini-key-0000001234';
    if (!ok) { res.writeHead(403, { 'Content-Type': 'application/json' }); return res.end('{"error":{"code":403}}'); }
    if (req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"name":"models/x"}'); }
    gem.calls++;
    const j = JSON.parse(b);
    gem.tools = (j.tools?.[0]?.functionDeclarations ?? []).map((t) => t.name);
    gem.system = j.systemInstruction?.parts?.[0]?.text ?? '';
    const last = j.contents[j.contents.length - 1];
    const fr = last.parts.find((p) => p.functionResponse);
    const text = last.parts.map((p) => p.text ?? '').join(' ').toLowerCase();
    let parts;
    // 'tool:<name> <json args>' calls that tool (src/aitools.js); its answer comes back as RESULT=<json>
    const tm = /tool:(\w+)\s*(\{.*\})?/.exec(last.parts.map((p) => p.text ?? '').join(' '));
    if (fr) parts = [{ text: fr.functionResponse.name === 'get_wallet' ? 'WALLET=' + fr.functionResponse.response.wallet : fr.functionResponse.name === 'handoff_to_operator' ? 'Operatorga yubordim.' : 'RESULT=' + JSON.stringify(fr.functionResponse.response) }];
    else if (tm) parts = [{ functionCall: { name: tm[1], args: tm[2] ? JSON.parse(tm[2]) : {} } }];
    else if (text.includes('wallet')) parts = [{ functionCall: { name: 'get_wallet', args: {} } }];
    else if (text.includes('refund')) parts = [{ functionCall: { name: 'handoff_to_operator', args: { summary: 'refund for the last ride' } } }];
    else parts = [{ text: 'Salom! Qanday yordam beray?' }];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ candidates: [{ content: { role: 'model', parts } }] }));
  });
});
const tgServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/bott0k/sendMessage') {
      tgSent.push(JSON.parse(body));
      return res.end(JSON.stringify({ ok: true }));
    }
    res.statusCode = 404;
    res.end('{}');
  });
});

// a mock Nominatim: /search answers with two places, /reverse with an address; it counts the questions
const geoMock = { search: 0, reverse: 0 };
const geoServer = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/search') {
    geoMock.search++;
    const q = u.searchParams.get('q');
    return res.end(JSON.stringify([
      { place_id: 11, lat: '41.3101', lon: '69.2801', name: q + ' metro', display_name: q + ' metro, Mirzo Ulug‘bek tumani, Toshkent, 100000, O‘zbekiston', address: { road: 'Amir Temur ko‘chasi' } },
      { place_id: 12, lat: '41.2995', lon: '69.2401', name: '', display_name: 'Chilonzor, Toshkent, O‘zbekiston', address: { road: 'Bunyodkor ko‘chasi', house_number: '4' } },
    ]));
  }
  if (u.pathname === '/reverse') {
    geoMock.reverse++;
    return res.end(JSON.stringify({ place_id: 21, lat: u.searchParams.get('lat'), lon: u.searchParams.get('lon'), name: '', display_name: '15, Amir Temur ko‘chasi, Mirzo Ulug‘bek tumani, Toshkent, 100000, O‘zbekiston', address: { road: 'Amir Temur ko‘chasi', house_number: '15' } }));
  }
  res.statusCode = 404; res.end('{}');
});

let server;
function stopAll() {
  try { osrm.close(); eskizServer.close(); geoServer.close(); tgServer.close(); gemServer.close(); } catch {}
  if (server) spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  try { fs.rmSync(persist, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); } catch (e) { console.error('could not remove ' + persist + ': ' + e.code); }
}
// Ctrl+C: stop wrangler and remove the temp database too
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { stopAll(); process.exit(130); });

async function login(phone, role = 'passenger') {
  const s = await call('POST', '/v1/auth/otp/start', { phone });
  if (s.s !== 200) throw new Error('otp start ' + JSON.stringify(s));
  const v = await call('POST', '/v1/auth/otp/verify', { phone, code: s.j.dev_code, role });
  if (v.s !== 200) throw new Error('otp verify ' + JSON.stringify(v));
  return v.j.token;
}

const FROM = { lat: 41.3111, lng: 69.2797, text: 'Amir Temur' };
const TO = { lat: 41.2995, lng: 69.2401, text: 'Chilonzor' };

async function main() {
  await new Promise((r) => osrm.listen(OSRM_PORT, '127.0.0.1', r));
  await new Promise((r) => eskizServer.listen(8791, '127.0.0.1', r));
  await new Promise((r) => tgServer.listen(8794, '127.0.0.1', r));
  await new Promise((r) => gemServer.listen(8796, '127.0.0.1', r));
  await new Promise((r) => geoServer.listen(8792, '127.0.0.1', r));
  const common = ['--persist-to', persist];
  const mig = spawnSync(WR, ['d1', 'migrations', 'apply', 'taxi-db', '--local', ...common], { cwd: root, shell: true, encoding: 'utf8' });
  if (mig.status !== 0) throw new Error('migrations failed\n' + mig.stdout + mig.stderr);
  server = spawn(WR, ['dev', '-c', 'wrangler.jsonc', '-c', 'wrangler.live.jsonc', '--local', '--port', String(PORT), ...common, '--var', `OSRM_URL:http://127.0.0.1:${OSRM_PORT}`, '--var', 'SMS_PROVIDER:eskiz', '--var', 'ESKIZ_URL:http://127.0.0.1:8791', '--var', 'ESKIZ_EMAIL:test@example.com', '--var', 'ESKIZ_PASSWORD:secret', '--var', 'GEOCODER_URL:http://127.0.0.1:8792', '--var', 'CLICK_SERVICE_ID:111', '--var', 'CLICK_MERCHANT_ID:222', '--var', 'CLICK_SECRET_KEY:ck-secret', '--var', 'TG_API_URL:http://127.0.0.1:8794', '--var', 'TELEGRAM_BOT_TOKEN:t0k', '--var', 'TG_BOT_NAME:testbot', '--var', 'TG_WEBHOOK_SECRET:whs', '--var', 'SMS_GATEWAY_TOKEN:gw-secret', '--var', 'TEST_HOOKS:1', '--var', 'GEMINI_URL:http://127.0.0.1:8796/models/'], { cwd: root, shell: true, stdio: process.env.E2E_LOG ? 'inherit' : 'ignore' });
  for (let i = 0; i < 90; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch {} await sleep(1000); if (i === 89) throw new Error('server did not start'); }

  console.log('config and sign-in');
  const cfg = await call('GET', '/v1/config');
  check('config: 11 car models (6 taxi, 2 delivery, 3 cargo)', cfg.j.car_models?.length === 11, cfg.j);
  check('config: suggestions come with the texts by language', cfg.j.suggestions?.length === 8 && cfg.j.suggestions[0].id === 'ride' && cfg.j.suggestions.find((s) => s.id === 'green').tag.uz === 'Eko' && cfg.j.suggestions.find((s) => s.id === 'green').class_id === 'green', cfg.j.suggestions);
  check('config: languages uz/ru/en', cfg.j.languages?.map((l) => l.code).join() === 'uz,ru,en');
  check('config: cancel reasons for both sides', cfg.j.cancel_reasons?.passenger.length > 0 && cfg.j.cancel_reasons?.driver.length > 0);
  check('/admin serves the page', (await fetch(BASE + '/admin')).headers.get('content-type')?.includes('text/html'));
  check('bad phone -> 400', (await call('POST', '/v1/auth/otp/start', { phone: '123' })).s === 400);
  const o1 = await call('POST', '/v1/auth/otp/start', { phone: '+998 90 111 22 33' });
  check('otp start gives a 4-digit dev code', /^\d{4}$/.test(o1.j.dev_code ?? ''), o1.j);
  check('second code within 60 s -> 429', (await call('POST', '/v1/auth/otp/start', { phone: '998901112233' })).s === 429);
  const wrong = o1.j.dev_code === '0000' ? '1111' : '0000';
  check('wrong code -> 400', (await call('POST', '/v1/auth/otp/verify', { phone: '998901112233', code: wrong })).s === 400);
  const v1 = await call('POST', '/v1/auth/otp/verify', { phone: '998901112233', code: o1.j.dev_code });
  check('right code -> token, new user', v1.s === 200 && v1.j.token && v1.j.is_new === true, v1.j);
  check('code is single use', (await call('POST', '/v1/auth/otp/verify', { phone: '998901112233', code: o1.j.dev_code })).s === 400);
  const P1 = v1.j.token;
  check('no token -> 401', (await call('GET', '/v1/me')).s === 401);
  check('garbage token -> 401', (await call('GET', '/v1/me', undefined, 'abc.def')).s === 401);
  const me = await call('PATCH', '/v1/me', { name: 'Ali', lang: 'ru' }, P1);
  check('profile updated', me.j.user?.name === 'Ali' && me.j.user?.lang === 'ru', me.j);
  // five wrong tries lock the code
  const o2 = await call('POST', '/v1/auth/otp/start', { phone: '998902223344' });
  for (let i = 0; i < 5; i++) await call('POST', '/v1/auth/otp/verify', { phone: '998902223344', code: o2.j.dev_code === '0000' ? '1111' : '0000' });
  check('after 5 wrong tries even the right code is refused', (await call('POST', '/v1/auth/otp/verify', { phone: '998902223344', code: o2.j.dev_code })).s === 429);

  console.log('SMS through Eskiz');
  check('the code went out by SMS (mock Eskiz), with the template text and sender', eskiz.sent.length >= 1 && eskiz.sent[0].to === '998901112233' && eskiz.sent[0].text === 'Milliy Taxi: tasdiqlash kodi ' + o1.j.dev_code && eskiz.sent[0].from === '4546', eskiz.sent);
  check('start answers sent: true', o1.j.sent === true, o1.j);
  check('one login serves every send (the token is reused)', eskiz.logins === 1, eskiz.logins);
  eskiz.expireNext = true;
  const ex = await call('POST', '/v1/auth/otp/start', { phone: '998905550001' });
  check('an expired token: logs in again and the SMS still goes', ex.j.sent === true && eskiz.logins === 2 && eskiz.sent.at(-1).to === '998905550001', { logins: eskiz.logins, ex: ex.j });
  const bad = await call('POST', '/v1/auth/otp/start', { phone: '998900000500' });
  check('provider refuses: a development server still answers (sent: false, code shown)', bad.s === 200 && bad.j.sent === false && String(bad.j.dev_code ?? '').length === 4, bad.j);
  // the per-hour limit and the gap are settings
  await admin('PUT', 'settings', { otp_gap_s: 1, otp_per_hour: 3 });
  const cap = '998905550009';
  const codes = [];
  for (let i = 0; i < 4; i++) { codes.push(await call('POST', '/v1/auth/otp/start', { phone: cap })); await sleep(1200); }
  check('3 codes an hour, the fourth is refused (429)', codes.slice(0, 3).every((c) => c.s === 200) && codes[3].s === 429 && codes[3].j.error?.code === 'too_many_codes', codes.map((c) => c.s));
  await admin('PUT', 'settings', { otp_gap_s: 60, otp_per_hour: 5 });

  console.log('sign in with Telegram');
  const hook = (update, secret = 'whs') => fetch(BASE + '/tg/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret }, body: JSON.stringify(update) });
  const tgs = await call('POST', '/v1/auth/tg/start', { role: 'passenger' });
  check('tg: a token and the link to the bot', tgs.s === 201 && /^[0-9a-f]{32}$/.test(tgs.j.token) && tgs.j.url === 'https://t.me/testbot?start=' + tgs.j.token, tgs.j);
  check('tg: waiting at first', (await call('GET', '/v1/auth/tg/' + tgs.j.token)).j.status === 'waiting');
  const hk0 = await hook({ message: { chat: { id: 77 }, text: '/start ' + tgs.j.token } }, 'nope');
  check('tg: the webhook wants its secret', hk0.status === 403, [hk0.status, await hk0.text()]);
  await hook({ message: { chat: { id: 77 }, from: { id: 5001 }, text: '/start ' + tgs.j.token } });
  check('tg: /start with the token: the bot asks for the number with a contact button', tgSent.at(-1)?.chat_id === 77 && tgSent.at(-1).reply_markup?.keyboard?.[0]?.[0]?.request_contact === true, tgSent.at(-1));
  await hook({ message: { chat: { id: 77 }, from: { id: 5001 }, contact: { phone_number: '+998901230000', user_id: 9999 } } });
  check('tg: somebody else\'s contact is refused', (await call('GET', '/v1/auth/tg/' + tgs.j.token)).j.status === 'waiting' && tgSent.at(-1).text.includes('o‘zingizning'));
  await hook({ message: { chat: { id: 77 }, from: { id: 5001 }, contact: { phone_number: '+998901230099', user_id: 5001 } } });
  check('tg: the own number is taken, the bot says to go back', tgSent.at(-1).text.includes('Tayyor') && tgSent.at(-1).reply_markup?.remove_keyboard === true);
  const tgd = await call('GET', '/v1/auth/tg/' + tgs.j.token);
  check('tg: the app gets its session, as after an SMS code', tgd.s === 200 && tgd.j.status === 'done' && !!tgd.j.token && tgd.j.user.phone === '998901230099' && tgd.j.is_new === true, tgd.j);
  check('tg: the session works', (await call('GET', '/v1/me', undefined, tgd.j.token)).s === 200);
  check('tg: the token is used once', (await call('GET', '/v1/auth/tg/' + tgs.j.token)).s === 410);
  const tgx = await call('POST', '/v1/auth/tg/start', { role: 'driver' });
  await hook({ message: { chat: { id: 78 }, from: { id: 5002 }, text: '/start ' + tgx.j.token } });
  await hook({ message: { chat: { id: 78 }, from: { id: 5002 }, contact: { phone_number: '998901230098', user_id: 5002 } } });
  check('tg: a number that is not a driver cannot sign in as one', (await call('GET', '/v1/auth/tg/' + tgx.j.token)).j.error?.code === 'not_a_driver');
  await hook({ message: { chat: { id: 79 }, from: { id: 5003 }, text: '/start' } });
  check('tg: /start without a token says to use the app', tgSent.at(-1).chat_id === 79 && tgSent.at(-1).text.includes('Telegram orqali kirish'));
  check('tg: a foreign number is refused', await (async () => {
    const t3 = await call('POST', '/v1/auth/tg/start', { role: 'passenger' });
    await hook({ message: { chat: { id: 80 }, from: { id: 5004 }, text: '/start ' + t3.j.token } });
    await hook({ message: { chat: { id: 80 }, from: { id: 5004 }, contact: { phone_number: '+79001234567', user_id: 5004 } } });
    return (await call('GET', '/v1/auth/tg/' + t3.j.token)).j.status === 'waiting' && tgSent.at(-1).text.includes('O‘zbekiston');
  })());

  console.log('address search');
  check('geocode needs a sign-in', (await call('GET', '/v1/geocode?q=amir')).s === 401);
  const g1 = await call('GET', '/v1/geocode?q=Amir%20Temur&lat=41.31&lng=69.28', undefined, P1);
  check('search: places with a short name, an address without the country, and coordinates', g1.s === 200 && g1.j.places.length === 2 && g1.j.places[0].name === 'Amir Temur metro' && g1.j.places[0].addr === 'Amir Temur metro, Mirzo Ulug‘bek tumani, Toshkent' && g1.j.places[0].lat === 41.3101, g1.j);
  check('search: a nameless place is the street and number', g1.j.places[1].name === 'Bunyodkor ko‘chasi 4', g1.j.places[1]);
  await call('GET', '/v1/geocode?q=amir%20temur&lat=41.31&lng=69.28', undefined, P1);
  check('the same question (any case) is answered from the cache: the geocoder was asked once', geoMock.search === 1, geoMock);
  check('too short a text: nothing, no question to the geocoder', (await call('GET', '/v1/geocode?q=a', undefined, P1)).j.places.length === 0 && geoMock.search === 1);
  const r1 = await call('GET', '/v1/reverse?lat=41.31173&lng=69.2811', undefined, P1);
  check('reverse: the address of a point', r1.s === 200 && r1.j.place.name === 'Amir Temur ko‘chasi 15', r1.j);
  await call('GET', '/v1/reverse?lat=41.311731&lng=69.281101', undefined, P1);
  check('reverse: nearly the same point is the cache too', geoMock.reverse === 1, geoMock);
  check('reverse: a bad point -> 400', (await call('GET', '/v1/reverse?lat=999&lng=0', undefined, P1)).s === 400);

  console.log('admin and drivers');
  // the commission checks below run with subscriptions off; subscriptions have their own section
  await admin('PUT', 'settings', { driver_subs: 0 });
  check('admin without password -> 401', (await call('GET', '/admin/api/state')).s === 401);
  check('admin wrong password -> 401', (await call('GET', '/admin/api/state', undefined, 'nope')).s === 401);
  const st = await admin('GET', 'state');
  check('admin state lists 17 models', st.j.car_models?.length === 17);
  const tryDriver = await call('POST', '/v1/auth/otp/start', { phone: '998933333333' });
  check('an unregistered number cannot sign in as a driver', (await call('POST', '/v1/auth/otp/verify', { phone: '998933333333', code: tryDriver.j.dev_code, role: 'driver' })).s === 403);
  const mk = (phone, car, plate, verified) => admin('POST', 'drivers', { phone, name: 'Haydovchi ' + plate, car_model_id: car, plate, color: 'oq', verified });
  const c1 = await mk('998911000001', 'go', '01A111AA', 1);
  const c2 = await mk('998911000002', 'go', '01B222BB', 1);
  const c3 = await mk('998911000003', 'comfort_plus', '01C333CC', 0);
  check('three drivers registered', c1.s === 201 && c2.s === 201 && c3.s === 201, [c1.j, c2.j, c3.j]);
  check('same driver twice -> 409', (await mk('998911000001', 'go', 'X', 1)).s === 409);
  check('unknown car -> 400', (await mk('998911000009', 'zil', 'X', 1)).s === 400);
  const D1 = await login('998911000001', 'driver'), D2 = await login('998911000002', 'driver'), D3 = await login('998911000003', 'driver');
  check('driver token does not open passenger endpoints', (await call('GET', '/v1/me', undefined, D1)).s === 403);
  check('passenger token does not open driver endpoints', (await call('GET', '/v1/driver/me', undefined, P1)).s === 403);
  check('unverified driver cannot go online', (await call('POST', '/v1/driver/status', { online: true }, D3)).s === 403);
  check('driver goes online', (await call('POST', '/v1/driver/status', { online: true }, D1)).s === 200);
  check('driver goes online (2)', (await call('POST', '/v1/driver/status', { online: true }, D2)).s === 200);
  check('bad location -> 400', (await call('POST', '/v1/driver/location', { lat: 200, lng: 0 }, D1)).s === 400);
  const at = (lat) => ({ lat, lng: FROM.lng });
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.005), D1);   // about 550 m
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.018), D2);   // about 2 km

  console.log('quote');
  const q = await call('POST', '/v1/quote', { from: FROM, to: TO }, P1);
  const qc = q.j.options?.find((o) => o.car.id === 'go'), qm = q.j.options?.find((o) => o.car.id === 'comfort_plus');
  check('quote: without a Yandex route, a straight-line guess (no OSRM)', q.s === 200 && q.j.route === 'line' && q.j.distance_m > 3000, q.j);
  check('quote: go has 2 drivers nearby and an ETA', qc?.drivers_nearby === 2 && qc.eta_s > 0, qc);
  check('quote: comfort_plus has none', qm?.drivers_nearby === 0 && qm.eta_s === null && qm.nearest_at === null, qm);
  check('quote: go gives the place of the nearest driver, for Yandex time to the pickup, nothing else of him', typeof qc?.nearest_at?.lat === 'number' && typeof qc.nearest_at.lng === 'number' && Object.keys(qc.nearest_at).sort().join() === 'lat,lng', qc);
  check('quote: comfort_plus costs more than comfort', qm.fare > q.j.options.find((o) => o.car.id === 'comfort').fare);

  console.log('a stop on the way');
  const VIA = { lat: 41.3, lng: 69.3, text: 'Do‘kon oldida' };
  const qv = await call('POST', '/v1/quote', { from: FROM, to: TO, via: VIA }, P1);
  check('quote with a stop is a longer road', qv.s === 200 && qv.j.distance_m > q.j.distance_m, { with: qv.j.distance_m, without: q.j.distance_m });
  check('a stop without a destination -> 400', (await call('POST', '/v1/bookings', { from: FROM, via: VIA, car_model_id: 'go' }, await login('998906000001'))).s === 400);
  check('a bad stop -> 400', (await call('POST', '/v1/bookings', { from: FROM, to: TO, via: { lat: 999, lng: 0 }, car_model_id: 'go' }, await login('998906000001'))).s === 400);
  const P6 = await login('998906000006');
  const bv = await call('POST', '/v1/bookings', { from: FROM, to: TO, via: VIA, car_model_id: 'go' }, P6);
  check('the booking keeps the stop and prices the whole road', bv.s === 201 && bv.j.booking.via?.text === 'Do‘kon oldida' && bv.j.booking.estimate.distance_m === qv.j.distance_m, bv.j.booking);
  check('the driver sees the stop', (await call('GET', '/v1/driver/offer', undefined, D1)).j.offer?.via?.lat === 41.3);
  await call('POST', `/v1/bookings/${bv.j.booking.id}/cancel`, {}, P6);

  console.log('the passenger waits, drivers are offered one at a time');
  await admin('PUT', 'settings', { fixed_price: 0 });   // the first trip is a pure taximeter trip
  const b1 = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', client_key: 'k1' }, P1);
  check('booking created, searching', b1.s === 201 && b1.j.booking.status === 'SEARCHING' && b1.j.booking.number.startsWith('T'), b1.j);
  const B1 = b1.j.booking.id;
  const again = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', client_key: 'k1' }, P1);
  check('same client_key returns the same booking', again.j.booking?.id === B1, again.j);
  const second = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', client_key: 'k2' }, P1);
  check('a second active booking -> 409', second.s === 409 && second.j.error?.code === 'active_booking', second.j);
  const o_d1 = await call('GET', '/v1/driver/offer', undefined, D1), o_d2 = await call('GET', '/v1/driver/offer', undefined, D2);
  check('the nearest driver (D1) has the offer, D2 does not', o_d1.j.offer?.id === B1 && o_d2.j.offer === null, [o_d1.j, o_d2.j]);
  check('the offer hides the passenger phone', o_d1.j.offer?.passenger.phone === null);
  check('D1 declines', (await call('POST', `/v1/driver/bookings/${B1}/decline`, {}, D1)).s === 200);
  const o_d2b = await call('GET', '/v1/driver/offer', undefined, D2);
  check('then D2 gets it', o_d2b.j.offer?.id === B1, o_d2b.j);
  check('D1 can no longer accept', (await call('POST', `/v1/driver/bookings/${B1}/accept`, {}, D1)).s === 409);
  const acc = await call('POST', `/v1/driver/bookings/${B1}/accept`, {}, D2);
  check('D2 accepts', acc.s === 200 && acc.j.booking.status === 'ACCEPTED' && acc.j.booking.passenger.phone === '998901112233', acc.j);
  const pv = await call('GET', `/v1/bookings/${B1}`, undefined, P1);
  check('passenger sees the driver, plate and ETA', pv.j.booking.status === 'ACCEPTED' && pv.j.booking.driver?.plate === '01B222BB' && pv.j.booking.driver.eta_s > 0, pv.j);
  check('another passenger cannot read it', (await call('GET', `/v1/bookings/${B1}`, undefined, await login('998905550000'))).s === 404);
  check('busy driver cannot go offline', (await call('POST', '/v1/driver/status', { online: false }, D2)).s === 409);
  check('start before arrival -> 409', (await call('POST', `/v1/driver/bookings/${B1}/start`, {}, D2)).s === 409);
  check('arrived', (await call('POST', `/v1/driver/bookings/${B1}/arrived`, {}, D2)).j.booking?.status === 'ARRIVED');

  console.log('chat');
  const m1 = await call('POST', `/v1/bookings/${B1}/messages`, { text: '  Salom, men qizil mashinadaman  ' }, P1);
  check('passenger sends a message (trimmed)', m1.s === 201 && m1.j.message.text === 'Salom, men qizil mashinadaman' && m1.j.message.mine === true, m1.j);
  check('driver view: 1 unread', (await call('GET', '/v1/driver/active', undefined, D2)).j.booking.chat_unread === 1);
  const l1 = await call('GET', `/v1/driver/bookings/${B1}/messages`, undefined, D2);
  check('the driver reads it: not his own', l1.j.messages.length === 1 && l1.j.messages[0].mine === false, l1.j);
  check('reading marks it read: 0 unread', (await call('GET', '/v1/driver/active', undefined, D2)).j.booking.chat_unread === 0);
  const m2 = await call('POST', `/v1/driver/bookings/${B1}/messages`, { text: 'Qabul qildim, 2 daqiqada keladi' }, D2);
  check('the driver answers', m2.s === 201 && m2.j.message.mine === true);
  check('the passenger sees 1 unread', (await call('GET', `/v1/bookings/${B1}`, undefined, P1)).j.booking.chat_unread === 1);
  const l2 = await call('GET', `/v1/bookings/${B1}/messages?after=${m1.j.message.id}`, undefined, P1);
  check('the passenger gets only what is after his last: the answer, not his own', l2.j.messages.length === 1 && l2.j.messages[0].mine === false && l2.j.messages[0].id === m2.j.message.id, l2.j);
  check('an empty message -> 400', (await call('POST', `/v1/bookings/${B1}/messages`, { text: '   ' }, P1)).s === 400);
  check('a stranger cannot read the chat', (await call('GET', `/v1/bookings/${B1}/messages`, undefined, await login('998905550000'))).s === 404);
  check('another driver cannot write in it', (await call('POST', `/v1/driver/bookings/${B1}/messages`, { text: 'hi' }, D1)).s === 404);
  const long = await call('POST', `/v1/bookings/${B1}/messages`, { text: 'x'.repeat(900) }, P1);
  check('a long message is cut to 500', long.j.message.text.length === 500);

  console.log('share trip and safety reports');
  const shr = await call('POST', `/v1/bookings/${B1}/share`, {}, P1);
  check('share: a link with a secret token', shr.s === 200 && shr.j.url.endsWith('/t/' + shr.j.token) && shr.j.token.length === 32, shr.j);
  const shr2 = await call('POST', `/v1/bookings/${B1}/share`, {}, P1);
  check('share: the same link every time', shr2.j.url === shr.j.url);
  const tpath = new URL(shr.j.url).pathname;
  const td = await fetch(BASE + tpath + '/data').then((r) => r.json());
  check('the public page data: first name, car, plate, state, no phone', td.status === 'ARRIVED' && td.rider === 'Ali' && td.plate === '01B222BB' && td.state.includes('yetib keldi') && !JSON.stringify(td).includes('9989'), td);
  const th = await fetch(BASE + tpath);
  check('the public page is an HTML page', th.status === 200 && (th.headers.get('content-type') || '').includes('text/html'));
  check('a wrong token -> 404', (await fetch(BASE + '/t/' + '0'.repeat(32) + '/data')).status === 404);
  check('someone else cannot make a link for it', (await call('POST', `/v1/bookings/${B1}/share`, {}, await login('998905550000'))).s === 404);
  const rep1 = await call('POST', '/v1/reports', { text: 'Haydovchi tez haydadi', booking_id: B1 }, P1);
  check('a report from the passenger', rep1.s === 201 && rep1.j.ok === true, rep1.j);
  check('a driver can report too', (await call('POST', '/v1/driver/reports', { text: 'Yo‘lovchi mast edi', booking_id: B1 }, D2)).s === 201);
  check('an empty report -> 400', (await call('POST', '/v1/reports', { text: ' ' }, P1)).s === 400);
  check('a report about another person booking -> 404', (await call('POST', '/v1/reports', { text: 'xato', booking_id: B1 }, await login('998905550000'))).s === 404);
  const rst = await admin('GET', 'state');
  check('the admin sees the new reports', rst.j.reports?.filter((x) => x.status === 'new').length === 2 && rst.j.reports[0].phone, rst.j.reports);
  check('the admin closes one', (await admin('PUT', `reports/${rep1.j.id}`, { status: 'done' })).s === 200 && (await admin('GET', 'state')).j.reports.find((x) => x.id === rep1.j.id).status === 'done');

  console.log('the taximeter');
  // a high tariff so that 200 m is visible in the fare
  const upd = await admin('PUT', 'car-models/go', { name: 'Go', seats: 4, start_fee: 1000, per_km: 100000, per_min_wait: 6000, min_fare: 0, commission_pct: 10, sort: 10, enabled: 1 });
  check('admin changes the go tariff', upd.s === 200, upd.j);
  check('start the trip', (await call('POST', `/v1/driver/bookings/${B1}/start`, {}, D2)).j.booking?.status === 'IN_PROGRESS');
  for (let i = 1; i <= 4; i++) { await sleep(1100); await call('POST', '/v1/driver/location', at(FROM.lat + 0.018 + 0.00045 * i), D2); }   // 50 m in 1.1 s
  await sleep(1100);
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.018 + 0.00045 * 4 + 0.05), D2);   // a 5.5 km jump in a second: a bad fix
  await sleep(1100);
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.018 + 0.00045 * 4), D2);           // back (also a jump from the bad fix: ignored)
  await sleep(1100);
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.018 + 0.00045 * 4), D2);           // standing still: waiting time
  const mid = await call('GET', `/v1/bookings/${B1}`, undefined, P1);
  const mm = mid.j.booking.meter;
  check('meter counted about 200 m, ignored the bad fix', mm.distance_m >= 180 && mm.distance_m <= 220, mm);
  check('meter counted waiting time', mm.wait_s >= 1 && mm.wait_s <= 3, mm);
  check('the passenger sees the fare so far', mm.fare_so_far > 0, mm);
  check('cannot cancel once the trip runs', (await call('POST', `/v1/bookings/${B1}/cancel`, {}, P1)).s === 409);

  console.log('Milliy Assistant (Gemini) and the operators');
  /** One message; the SSE answer as [{type, ...}] */
  const aiAsk = async (message, token, conversationId, app) => {
    const r = await fetch(BASE + '/v1/assistant/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ message, conversationId, app }) });
    if (!r.ok) return { s: r.status, ev: [] };
    const t = await r.text();
    return { s: r.status, ev: t.split('\n\n').filter(Boolean).map((c) => { const n = /event: (.*)/.exec(c)?.[1]; const d = /data: (.*)/.exec(c)?.[1]; return { type: n, ...JSON.parse(d) }; }) };
  };
  const aiSaid = (ev) => ev.filter((e) => e.type === 'text').map((e) => e.delta).join('');
  const aiConv = (ev) => ev.find((e) => e.type === 'conversation')?.id;
  check('assistant status without a key: the chat goes to people', (await call('GET', '/v1/assistant/status', undefined, P1)).j.ai === false);
  const aiA0 = await aiAsk('salom', P1);
  check('no key: handed to an operator at once', aiA0.s === 200 && aiA0.ev.some((e) => e.type === 'handoff') && aiSaid(aiA0.ev).includes('operator'), aiA0.ev);
  check('the admin console needs the password', (await call('GET', '/admin/api/ai')).s === 401);
  check('the admin: no AI key yet', (await admin('GET', 'ai')).j.has_key === false);
  check('a key Gemini refuses is not kept', (await admin('POST', 'ai', { key: 'bad-gemini-key-00000000000' })).j.error?.code === 'key_refused' && (await admin('GET', 'ai')).j.has_key === false);
  const aiK = await admin('POST', 'ai', { key: 'good-gemini-key-0000001234', model: 'gemini-3.8-flash', on: true });
  check('the admin pastes a working key: kept, only its last 4 shown', aiK.j.has_key === true && aiK.j.last4 === '1234' && !JSON.stringify(aiK.j).includes('good-gemini'), aiK.j);
  check('the key is not in the plain settings list', !JSON.stringify((await admin('GET', 'state')).j.settings).includes('ai_key'));
  check('assistant status: the AI answers', (await call('GET', '/v1/assistant/status', undefined, P1)).j.ai === true);
  const aiA1 = await aiAsk('what is my wallet balance?', P1);
  check('Gemini reads the wallet with its tool and answers from it', /WALLET=\d+/.test(aiSaid(aiA1.ev)), aiA1.ev);
  check('under the answer: a button to the wallet, in the passenger\'s language', aiA1.ev.some((e) => e.type === 'shortcuts' && e.shortcuts.some((x) => x.screen === 'wallet' && x.label === 'Wallet')), aiA1.ev);
  const aiC = aiConv(aiA1.ev);
  const aiCalls0 = gem.calls;
  const aiA2 = await aiAsk('Menga xavf tug‘ilyapti', P1, aiC);
  check('danger: 112 at once, without Gemini', aiSaid(aiA2.ev).includes('112') && gem.calls === aiCalls0, aiA2.ev);
  check("another passenger cannot read the chat", (await call('GET', '/v1/assistant/chat/' + aiC, undefined, P6)).s === 404);
  check("nor write into it", (await aiAsk('hi', P6, aiC)).s === 404);
  const aiA3 = await aiAsk('I want a refund for my last ride', P1, aiC);
  check('Gemini hands it to an operator', aiA3.ev.some((e) => e.type === 'handoff'), aiA3.ev);
  const aiList = (await admin('GET', 'support-chats')).j.chats ?? [];
  const aiMine = aiList.find((x) => String(x.id) === aiC);
  check('the operators see it waiting, with what it is about', aiMine?.status === 'waiting' && aiMine.topic.includes('refund'), aiList);
  const aiA4 = await aiAsk('hello?', P1, aiC);
  check('while it waits for a person, Gemini is not asked', aiA4.ev.some((e) => e.type === 'handoff') && gem.calls === aiCalls0 + 2, { calls: gem.calls, aiCalls0 });
  const aiSeen = (await call('GET', '/v1/assistant/chat/' + aiC, undefined, P1)).j.messages;
  const aiLast = aiSeen[aiSeen.length - 1].id;
  check('the operator answers', (await admin('POST', 'support-chats/' + aiC, { text: 'Pulingiz qaytarildi', name: 'Aziza' })).j.ok);
  const aiGot = await call('GET', '/v1/assistant/chat/' + aiC + '?after=' + aiLast, undefined, P1);
  check("the answer comes into the passenger's chat, with the operator's name", aiGot.j.status === 'operator' && aiGot.j.messages.some((m) => m.role === 'operator' && m.name === 'Aziza' && m.text === 'Pulingiz qaytarildi'), aiGot.j);
  const aiA5 = await aiAsk('rahmat', P1, aiC);
  check('a message to the operator is kept for them, no AI answer', aiA5.ev.find((e) => e.type === 'done')?.stopReason === 'operator' && !aiSaid(aiA5.ev));
  check('the operator closes it', (await admin('POST', 'support-chats/' + aiC, { close: true })).j.ok && !(await admin('GET', 'support-chats')).j.chats.some((x) => String(x.id) === aiC));
  check('the admin switches the AI off: chats go to people', (await admin('POST', 'ai', { on: false })).j.on === false && (await call('GET', '/v1/assistant/status', undefined, P1)).j.ai === false);
  await admin('POST', 'ai', { remove: true });

  console.log('staff: support operators with their own logins (the Support website)');
  const staffCall = (method, p, body, tok) => call(method, '/staff/api/' + p, body, tok);
  check('a support operator needs the admin to add them', (await admin('POST', 'staff', { login: 'aziza', name: 'Aziza', role: 'support', password: 'short' })).s === 400);
  const stAdd = await admin('POST', 'staff', { login: 'aziza', name: 'Aziza', role: 'support', password: 'aziza-pass-123' });
  check('the admin adds an operator', stAdd.s === 200 && stAdd.j.id > 0, stAdd.j);
  check('the same login twice -> 409', (await admin('POST', 'staff', { login: 'aziza', name: 'Xasan', password: 'another-pass-1' })).s === 409);
  check('the staff API needs a session', (await staffCall('GET', 'chats')).s === 401);
  check('a wrong password -> 401', (await staffCall('POST', 'login', { login: 'aziza', password: 'wrong-pass-000' })).s === 401);
  const stIn = await staffCall('POST', 'login', { login: 'Aziza', password: 'aziza-pass-123' });
  check('the operator signs in', stIn.s === 200 && /^[a-f0-9]{64}$/.test(stIn.j.token) && stIn.j.staff.role === 'support', stIn.j);
  const stTok = stIn.j.token;
  check('the operator is not an admin', (await call('GET', '/admin/api/state', undefined, stTok)).s === 401);
  const stFind = await staffCall('GET', 'users?q=901112233', undefined, stTok);
  const stPid = stFind.j.users?.[0]?.id;
  check('finds a passenger by phone', stPid > 0, stFind.j);
  const stCard = await staffCall('GET', 'users/' + stPid, undefined, stTok);
  check("the passenger's stCard: rides with the driver, car and plate; Eats orders; chats", stCard.j.rides?.length > 0 && stCard.j.rides.some((r) => r.driver && r.car && r.number) && Array.isArray(stCard.j.orders) && stCard.j.chats?.length > 0, stCard.j.rides?.[0]);
  const stRide = await staffCall('GET', 'rides/' + B1, undefined, stTok);
  check('a ride as its receipt, with the road', stRide.j.ride?.number && stRide.j.ride.from?.text && Array.isArray(stRide.j.ride.track) && stRide.j.ride.passenger_phone, stRide.j.ride);
  const stChat = await aiAsk('operator please', P1);
  const stChatId = aiConv(stChat.ev);
  check('a chat handed over shows in the operator queue', (await staffCall('GET', 'chats', undefined, stTok)).j.chats?.some((x) => String(x.id) === stChatId));
  check('the operator answers under their own name', (await staffCall('POST', 'chats/' + stChatId, { text: 'Salom, yordam beraman', name: 'Someone else' }, stTok)).j.ok);
  const stMsgs = (await call('GET', '/v1/assistant/chat/' + stChatId, undefined, P1)).j.messages;
  check("the passenger sees the operator's own name", stMsgs.some((m) => m.role === 'operator' && m.name === 'Aziza'), stMsgs);
  // a photo from the operator (the body is the picture)
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(400, 7)]);
  const putPhoto = (type, buf, tok = stTok) => fetch(BASE + '/staff/api/chats/' + stChatId + '/image?text=' + encodeURIComponent('Mana chek'), { method: 'POST', headers: { 'Content-Type': type, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: buf }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));
  check('a photo needs a sign-in', (await putPhoto('image/png', png, null)).s === 401);
  check('only a picture can be sent', (await putPhoto('application/pdf', png)).s === 400);
  const ph = await putPhoto('image/png', png);
  check('the operator sends a photo with a caption', ph.s === 200 && ph.j.ok && ph.j.id > 0, ph);
  const phMsg = (await call('GET', '/v1/assistant/chat/' + stChatId, undefined, P1)).j.messages.find((m) => m.id === ph.j.id);
  check('the passenger sees it in the chat (with the caption)', phMsg?.img === 1 && phMsg.text === 'Mana chek' && phMsg.role === 'operator', phMsg);
  const phGet = await fetch(BASE + '/v1/assistant/image/' + ph.j.id, { headers: { Authorization: 'Bearer ' + P1 } });
  check('the passenger opens the photo', phGet.status === 200 && phGet.headers.get('content-type') === 'image/png' && (await phGet.arrayBuffer()).byteLength === png.length);
  check("another passenger cannot open it", (await fetch(BASE + '/v1/assistant/image/' + ph.j.id, { headers: { Authorization: 'Bearer ' + P6 } })).status === 404);
  check('a message without a photo has none', (await fetch(BASE + '/v1/assistant/image/' + stMsgs[0].id, { headers: { Authorization: 'Bearer ' + P1 } })).status === 404);
  check('the operators open it too', (await fetch(BASE + '/staff/api/images/' + ph.j.id, { headers: { Authorization: 'Bearer ' + stTok } })).status === 200 && (await fetch(BASE + '/staff/api/images/' + ph.j.id)).status === 401);
  const stAudit = (await admin('GET', 'staff/audit')).j.audit ?? [];
  check('the admin sees who looked at what and who answered', ['login', 'search', 'view_user', 'view_ride', 'reply'].every((a) => stAudit.some((x) => x.login === 'aziza' && x.action === a)), stAudit.slice(0, 8));
  check('the operator closes the chat', (await staffCall('POST', 'chats/' + stChatId, { close: true }, stTok)).j.ok);
  check('logout ends the session', (await staffCall('POST', 'logout', {}, stTok)).j.ok && (await staffCall('GET', 'me', undefined, stTok)).s === 401);
  for (let i = 0; i < 5; i++) await staffCall('POST', 'login', { login: 'aziza', password: 'wrong-pass-00' + i });
  check('5 wrong passwords: locked for 15 minutes, even with the right one', (await staffCall('POST', 'login', { login: 'aziza', password: 'aziza-pass-123' })).s === 429);
  check('the admin resets the password (it unlocks too)', (await admin('POST', 'staff/' + stAdd.j.id, { password: 'new-aziza-pass-1' })).j.ok && (await staffCall('POST', 'login', { login: 'aziza', password: 'new-aziza-pass-1' })).s === 200);
  const stTok2 = (await staffCall('POST', 'login', { login: 'aziza', password: 'new-aziza-pass-1' })).j.token;
  await admin('POST', 'staff/' + stAdd.j.id, { active: false });
  check('switched off by the admin: out at once', (await staffCall('GET', 'me', undefined, stTok2)).s === 401 && (await staffCall('POST', 'login', { login: 'aziza', password: 'new-aziza-pass-1' })).s === 401);

  console.log('RideCheck');
  const rcView = async () => (await call('GET', `/v1/bookings/${B1}`, undefined, P1)).j.booking?.ridecheck ?? null;
  const T = () => Math.floor(Date.now() / 1000);
  const t0 = await tick(B1);
  check('a running trip keeps its alarm: next look in about a minute', t0.at >= T() + 50 && t0.at <= T() + 70, t0);
  check('moving normally: nothing is asked', (await rcView()) === null);
  // the car has stood for 6 minutes, 3 km from the destination
  await sql(`UPDATE bookings SET rc_lat = last_lat, rc_lng = last_lng, rc_at = ${T() - 360}, last_at = ${T()} WHERE id = ${B1}`);
  await tick(B1);
  const q1 = await rcView();
  check('a long stop: the passenger is asked "Hammasi joyidami?"', q1?.kind === 'stop' && q1.title === 'Hammasi joyidami?' && q1.body.includes('to‘xtab'), q1);
  await tick(B1);
  check('asked once: the question stays the same', (await rcView())?.asked_at === q1?.asked_at);
  check("another passenger cannot answer it", (await call('POST', `/v1/bookings/${B1}/ridecheck`, { answer: 'ok' }, P6)).s === 404);
  check('a bad answer -> 400', (await call('POST', `/v1/bookings/${B1}/ridecheck`, { answer: 'maybe' }, P1)).s === 400);
  check('"Hammasi yaxshi": the question goes', (await call('POST', `/v1/bookings/${B1}/ridecheck`, { answer: 'ok' }, P1)).j.ok && (await rcView()) === null);
  await sql(`UPDATE bookings SET rc_at = ${T() - 600} WHERE id = ${B1}`);
  await tick(B1);
  check('after "OK" nothing is asked for 10 minutes', (await rcView()) === null);
  // the driver's phone quiet for 4 minutes
  await sql(`UPDATE bookings SET rc_quiet_until = ${T() - 1}, last_at = ${T() - 240}, rc_at = ${T()} WHERE id = ${B1}`);
  await tick(B1);
  check('no place from the driver for 4 minutes: asked (signal)', (await rcView())?.kind === 'signal');
  // unanswered: asked again every 10 s
  const rq = await tick(B1);
  check('a question waiting: the trip is looked at again in about 10 s', rq.at >= T() + 5 && rq.at <= T() + 15, rq);
  // a Support operator (the earlier one was switched off above)
  await admin('POST', 'staff', { login: 'safety', name: 'Safety', role: 'support', password: 'safety-pass-123' });
  const sfTok = (await staffCall('POST', 'login', { login: 'safety', password: 'safety-pass-123' })).j.token;
  check('nothing for Support while the passenger can still answer', !(await staffCall('GET', 'alerts', undefined, sfTok)).j.alerts?.some((a) => a.booking_id === B1));
  // no answer for 6 minutes: Support, the contacts and the admin hear
  await sql(`UPDATE bookings SET rc_asked_at = ${T() - 360} WHERE id = ${B1}`);
  await tick(B1);
  check('no answer in 5 minutes: a safety report for the admin', (await admin('GET', 'state')).j.reports?.some((r) => r.booking_id === B1 && r.text.startsWith('RideCheck')) && (await rcView()) === null);
  const rcAl = (await staffCall('GET', 'alerts', undefined, sfTok)).j.alerts?.find((a) => a.booking_id === B1 && a.kind === 'ridecheck');
  check('no answer: an open alert on the Support website, with the driver and the car', rcAl?.status === 'open' && !!rcAl.driver && !!rcAl.car && rcAl.detail.includes('javob'), rcAl);
  await tick(B1);
  check('one alert per trip, not one per look', (await staffCall('GET', 'alerts', undefined, sfTok)).j.alerts.filter((a) => a.booking_id === B1).length === 1);
  const rcOne = await staffCall('GET', 'alerts/' + rcAl?.id, undefined, sfTok);
  check('the alert opens with the live link', rcOne.s === 200 && rcOne.j.alert.link.includes('/t/'), rcOne.j);
  check('the alerts need a sign-in', (await call('GET', '/staff/api/alerts')).s === 401);
  check('take: this operator has it', (await staffCall('POST', 'alerts/' + rcAl?.id, { take: true }, sfTok)).j.ok && (await staffCall('GET', 'alerts', undefined, sfTok)).j.alerts.find((a) => a.id === rcAl?.id)?.status === 'taken');
  check('closing needs a note of what was done', (await staffCall('POST', 'alerts/' + rcAl?.id, { resolve: true, note: '' }, sfTok)).s === 400);
  check('closed with the note', (await staffCall('POST', 'alerts/' + rcAl?.id, { resolve: true, note: 'Called, all fine' }, sfTok)).j.ok);
  const rcDone = (await staffCall('GET', 'alerts', undefined, sfTok)).j;
  check('a closed alert leaves the urgent list, kept among the closed', !rcDone.alerts.some((a) => a.id === rcAl?.id) && rcDone.resolved.some((a) => a.id === rcAl?.id && a.staff === 'Safety'));
  check('a closed alert cannot be closed again', (await staffCall('POST', 'alerts/' + rcAl?.id, { resolve: true, note: 'again' }, sfTok)).s === 409);
  // the trip far longer than expected
  await sql(`UPDATE bookings SET rc_asked_at = NULL, rc_answer = NULL, rc_quiet_until = NULL, last_at = ${T()}, rc_at = ${T()}, est_duration_s = 600, started_at = ${T() - 2000} WHERE id = ${B1}`);
  await tick(B1);
  check('twice the estimate and 10 minutes more: asked (long)', (await rcView())?.kind === 'long');
  // switched off in Settings
  check('the passenger switches RideCheck off', (await call('PUT', '/v1/me/data/prefs', { value: { prefs: { ridecheck: false } } }, P1)).s === 200);
  await sql(`UPDATE bookings SET rc_asked_at = NULL, rc_answer = NULL, rc_at = ${T() - 400}, started_at = ${T() - 300} WHERE id = ${B1}`);
  await tick(B1);
  check('switched off: nothing is asked', (await rcView()) === null);
  await call('PUT', '/v1/me/data/prefs', { value: { prefs: { ridecheck: true } } }, P1);
  const help = await call('POST', `/v1/bookings/${B1}/ridecheck`, { answer: 'help' }, P1);
  check('the SOS rings on the Support website', (await staffCall('GET', 'alerts', undefined, sfTok)).j.alerts?.some((a) => a.booking_id === B1 && a.kind === 'sos' && a.status === 'open'));
  check('"Yordam kerak" is the SOS (a report for the admin)', help.j.ok && help.j.sos && (await admin('GET', 'state')).j.reports?.some((r) => r.booking_id === B1 && r.text.startsWith('SOS')), help.j);
  await sql(`UPDATE bookings SET rc_asked_at = NULL, rc_answer = NULL, rc_at = NULL, rc_lat = NULL, rc_lng = NULL, last_at = ${T()}, started_at = ${T() - 60} WHERE id = ${B1}`);
  const fin = await call('POST', `/v1/driver/bookings/${B1}/finish`, {}, D2);
  const f = fin.j.booking;
  const expect = Math.round((1000 + 100000 * (f.meter.distance_m / 1000)) / 500) * 500;   // per_min_drive 0: km only
  check('finish: fare = start + km + trip minutes (0 here), rounded to 500', fin.s === 200 && f.status === 'COMPLETED' && f.fare === expect, { fare: f.fare, expect, meter: f.meter });
  const act = await call('GET', '/v1/bookings/active', undefined, P1);
  check('no active booking, a trip to rate', act.j.booking === null && act.j.to_rate?.id === B1, act.j);
  check('rating 9 is refused', (await call('POST', `/v1/bookings/${B1}/rate`, { stars: 9 }, P1)).s === 400);
  check('rate 5 stars', (await call('POST', `/v1/bookings/${B1}/rate`, { stars: 5 }, P1)).j.booking?.rating === 5);
  check('chat is closed once the trip is over', (await call('POST', `/v1/bookings/${B1}/messages`, { text: 'rahmat' }, P1)).s === 409);
  check('but the history stays readable', (await call('GET', `/v1/bookings/${B1}/messages`, undefined, P1)).j.messages.length === 3);
  check('rating twice -> 409', (await call('POST', `/v1/bookings/${B1}/rate`, { stars: 4 }, P1)).s === 409);
  const dme = await call('GET', '/v1/driver/me', undefined, D2);
  const meNow = await call('GET', '/v1/me', undefined, P1);
  check('passenger stats: 1 completed trip, member since', meNow.j.stats?.trips_total === 1 && meNow.j.stats.since > 0 && meNow.j.stats.rating === null, meNow.j);
  check('the driver card on the passenger side has his trips and member-since', (await call('GET', `/v1/bookings/${B1}`, undefined, P1)).j.booking.driver?.trips_total === 1);
  check('driver rating updated, back online', dme.j.driver.rating === 5 && dme.j.driver.status === 'online', dme.j);
  const hist = await call('GET', '/v1/bookings', undefined, P1);
  check('history has the trip', hist.j.bookings?.[0]?.id === B1 && hist.j.bookings[0].fare === f.fare);
  const dt = await call('GET', '/v1/driver/trips', undefined, D2);
  check('driver app: trips list has the trip with fare, commission and net', dt.j.trips?.[0]?.id === B1 && dt.j.trips[0].fare === f.fare && dt.j.trips[0].net === f.fare - Math.round(f.fare / 10), dt.j);
  const de = await call('GET', '/v1/driver/earnings', undefined, D2);
  check('driver app: earnings today and week', de.j.today?.trips === 1 && de.j.today.fare === f.fare && de.j.week.trips === 1 && de.j.today.net === f.fare - Math.round(f.fare / 10), de.j);
  check('driver app: acceptance rate (offered once, took it)', de.j.acceptance_pct === 100, de.j);
  check('driver app: D1 was offered and declined: 0 %', (await call('GET', '/v1/driver/earnings', undefined, D1)).j.acceptance_pct === 0);
  check('driver app: rating a passenger', (await call('POST', `/v1/driver/bookings/${B1}/rate`, { stars: 4 }, D2)).s === 200);
  check('passenger stats: the average rating from drivers', (await call('GET', '/v1/me', undefined, P1)).j.stats.rating === 4);
  check('driver app: rating twice -> 409', (await call('POST', `/v1/driver/bookings/${B1}/rate`, { stars: 5 }, D2)).s === 409);
  check('driver app: another driver cannot rate it', (await call('POST', `/v1/driver/bookings/${B1}/rate`, { stars: 5 }, D1)).s === 409);
  const lang = await call('PATCH', '/v1/driver/me', { lang: 'qq', name: '  Sardor  ' }, D2);
  check('driver app: name saved trimmed', lang.j.user?.name === 'Sardor', lang.j);
  check('driver app: language saved', lang.j.user?.lang === 'qq', lang.j);
  const prof = await call('GET', '/v1/driver/me', undefined, D2);
  check('driver app: profile shows trips and member-since', prof.j.driver.trips_total === 1 && prof.j.driver.since > 0, prof.j.driver);
  check('driver app: documents checklist', prof.j.driver.documents?.length === 5 && prof.j.driver.documents[0].label === 'Pasport' && prof.j.driver.documents[0].ok === true, prof.j.driver);
  await admin('PUT', `drivers/${c2.j.user_id}`, { documents: [{ label: 'Guvohnoma', ok: false, detail: 'Muddati tugagan' }] });
  check('admin sets the documents', (await call('GET', '/v1/driver/me', undefined, D2)).j.driver.documents[0].detail === 'Muddati tugagan');
  const bl = await admin('GET', 'bookings?status=COMPLETED');
  check('admin: completed list with the commission', bl.j.bookings?.[0]?.final_fare === f.fare && bl.j.bookings[0].commission === Math.round(f.fare / 10), bl.j);
  // without a GPS track the estimate's distance is used
  await admin('PUT', 'car-models/go', { name: 'Go', seats: 4, start_fee: 4000, per_km: 1500, per_min_wait: 300, min_fare: 8000, commission_pct: 10, sort: 10, enabled: 1 });

  console.log("Milliy Admin: a driver's whole card");
  const dc = await admin('GET', 'driver-card/' + c2.j.user_id);
  check('the card: who, the phone, the car and the plate', dc.s === 200 && dc.j.driver.phone === '998911000002' && dc.j.driver.car.plate === '01B222BB' && dc.j.driver.verified === true, dc.j.driver);
  check('the card: the trips done and the money earned', dc.j.stats?.trips >= 1 && dc.j.stats.earned > 0 && dc.j.stats.today > 0, dc.j.stats);
  check('the card: the last trips, newest first, with the number', dc.j.rides?.[0]?.number === 'T' + (1000 + dc.j.rides[0].id) && dc.j.rides.some((r) => r.id === B1), dc.j.rides?.slice(0, 2));
  check('the card: the SOS and RideCheck reports of his trips', dc.j.reports?.some((r) => r.booking_id === B1));
  check('an unknown driver -> 404', (await admin('GET', 'driver-card/999999')).s === 404);
  check('the card needs the admin', (await call('GET', '/admin/api/driver-card/' + c2.j.user_id)).s === 401);

  console.log('cancel flows');
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.018), D2);
  const P2 = await login('998902000002');
  const b2 = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go' }, P2)).j.booking;
  const rs = (await call('GET', '/v1/config')).j.cancel_reasons.passenger[0].id;
  const cx = await call('POST', `/v1/bookings/${b2.id}/cancel`, { reason_id: rs }, P2);
  check('passenger cancels while searching', cx.j.booking?.status === 'CANCELLED' && cx.j.booking.cancelled_by === 'passenger', cx.j);
  check('cancelling again -> 409', (await call('POST', `/v1/bookings/${b2.id}/cancel`, {}, P2)).s === 409);
  check('the offer is gone', (await call('GET', '/v1/driver/offer', undefined, D1)).j.offer === null);

  // accepted, then the passenger cancels at the pickup: the driver is free again
  const b3 = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go' }, P2)).j.booking;
  const off3 = (await call('GET', '/v1/driver/offer', undefined, D1)).j.offer;
  check('D1 is offered the new booking', off3?.id === b3.id, off3);
  await call('POST', `/v1/driver/bookings/${b3.id}/accept`, {}, D1);
  await call('POST', `/v1/driver/bookings/${b3.id}/arrived`, {}, D1);
  const cx3 = await call('POST', `/v1/bookings/${b3.id}/cancel`, {}, P2);
  check('passenger cancels after the driver arrived', cx3.j.booking?.status === 'CANCELLED');
  check('D1 is online again', (await call('GET', '/v1/driver/me', undefined, D1)).j.driver.status === 'online');
  check('cancelling after the driver arrived costs the fee, and it is on the booking', cx3.j.booking.cancel_fee === 5000, cx3.j.booking);

  console.log('cancellation fee');
  // right after accepting, cancelling is free
  const b3b = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go' }, P2)).j.booking;
  await call('GET', '/v1/driver/offer', undefined, D1);
  await call('POST', `/v1/driver/bookings/${b3b.id}/accept`, {}, D1);
  const free = await call('GET', `/v1/bookings/${b3b.id}`, undefined, P2);
  check('within the free minutes cancelling costs nothing, and the phone is told so', free.j.booking.cancel_fee_now === 0 && free.j.booking.cancel_free_s === 120, free.j.booking);
  check('so the fee is 0', (await call('POST', `/v1/bookings/${b3b.id}/cancel`, {}, P2)).j.booking.cancel_fee === 0);
  // once the free time is over it costs
  await admin('PUT', 'settings', { cancel_free_s: 1 });
  const b3c = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go' }, P2)).j.booking;
  await call('GET', '/v1/driver/offer', undefined, D1);
  await call('POST', `/v1/driver/bookings/${b3c.id}/accept`, {}, D1);
  await sleep(2200);
  const late = await call('GET', `/v1/bookings/${b3c.id}`, undefined, P2);
  check('after the free time the phone is told the fee', late.j.booking.cancel_fee_now === 5000, late.j.booking);
  check('and cancelling charges it', (await call('POST', `/v1/bookings/${b3c.id}/cancel`, {}, P2)).j.booking.cancel_fee === 5000);
  await admin('PUT', 'settings', { cancel_free_s: 120 });
  const e1 = await call('GET', '/v1/driver/earnings', undefined, D1);
  check('the driver earns the fees (2 x 5000), no commission', e1.j.today.fees === 10000 && e1.j.today.net >= 10000, e1.j.today);
  const t1 = await call('GET', '/v1/driver/trips', undefined, D1);
  check('his trips list shows a cancelled trip with the fee as what he got', t1.j.trips.some((x) => x.status === 'CANCELLED' && x.net === 5000), t1.j.trips.slice(0, 3));

  // the driver gives the trip up: it searches again, without him
  const b4 = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go' }, P2)).j.booking;
  await call('GET', '/v1/driver/offer', undefined, D1);
  await call('POST', `/v1/driver/bookings/${b4.id}/accept`, {}, D1);
  const dr = (await call('GET', '/v1/config')).j.cancel_reasons.driver[0].id;
  check('driver cancels the trip', (await call('POST', `/v1/driver/bookings/${b4.id}/cancel`, { reason_id: dr }, D1)).s === 200);
  const after = await call('GET', `/v1/bookings/${b4.id}`, undefined, P2);
  check('the passenger is searching again', after.j.booking.status === 'SEARCHING' && after.j.booking.driver === null, after.j);
  check('D1 is not offered it again', (await call('GET', '/v1/driver/offer', undefined, D1)).j.offer === null);
  check('D2 is', (await call('GET', '/v1/driver/offer', undefined, D2)).j.offer?.id === b4.id);
  await call('POST', `/v1/bookings/${b4.id}/cancel`, {}, P2);

  console.log('fixed price, Yandex Go style');
  await admin('PUT', 'settings', { fixed_price: 1, free_wait_s: 1 });
  await call('POST', '/v1/driver/status', { online: false }, D2);   // D1 alone, so the offers are his
  const d1 = (n) => ({ lat: FROM.lat + 0.005 + n, lng: FROM.lng });
  await call('POST', '/v1/driver/location', d1(0), D1);
  const P3 = await login('998903000003');
  const bf = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go' }, P3)).j.booking;
  check('the price is fixed when the order is made', bf.estimate.fare > 0 && bf.estimate.distance_m > 3000, bf.estimate);
  // the tariff changes after the order: the passenger's price must not
  await admin('PUT', 'car-models/go', { name: 'Go', seats: 4, start_fee: 4000, per_km: 50000, per_min_wait: 60000, min_fare: 8000, commission_pct: 10, sort: 10, enabled: 1 });
  // waiting at the pickup has its own price now (wait_per_min); for this check it is 60 000 a minute too
  await admin('PUT', 'settings', { wait_per_min: 60000 });
  check('D1 is offered it and accepts', (await call('GET', '/v1/driver/offer', undefined, D1)).j.offer?.id === bf.id && (await call('POST', `/v1/driver/bookings/${bf.id}/accept`, {}, D1)).s === 200);
  await call('POST', `/v1/driver/bookings/${bf.id}/arrived`, {}, D1);
  await sleep(3200);   // waits 3 s at the pickup: 1 s is free, 2 s are charged at 60 000 so'm a minute
  const st1 = await call('POST', `/v1/driver/bookings/${bf.id}/start`, {}, D1);
  const sv = st1.j.booking;
  for (let i = 1; i <= 3; i++) { await sleep(1100); await call('POST', '/v1/driver/location', d1(0.00045 * i), D1); }   // 150 m: within the estimate
  const mid2 = await call('GET', `/v1/bookings/${bf.id}`, undefined, P3);
  check('while driving the passenger sees the fixed price and its mode', mid2.j.booking.meter.mode === 'fixed' && mid2.j.booking.meter.fare_so_far >= bf.estimate.fare, mid2.j.booking.meter);
  const finF = (await call('POST', `/v1/driver/bookings/${bf.id}/finish`, {}, D1)).j.booking;
  const waitedS = sv.started_at - sv.arrived_at;
  const expectFixed = Math.round((bf.estimate.fare + (60000 * Math.max(0, waitedS - 1)) / 60) / 500) * 500;
  check('fixed: fare = the price from the order + waiting at the pickup, not the new tariff', finF.fare === expectFixed && finF.fare < 20000, { fare: finF.fare, expectFixed, est: bf.estimate.fare, waitedS });
  await admin('PUT', 'settings', { wait_per_min: 500 });
  // a trip that goes far beyond its estimate: the passenger still pays the price from the order
  await call('POST', '/v1/driver/location', d1(0), D1);
  await admin('PUT', 'settings', { free_wait_s: 180 });
  const P4 = await login('998904000004');
  const near = { lat: FROM.lat + 0.001, lng: FROM.lng, text: 'yaqin' };
  const bn = (await call('POST', '/v1/bookings', { from: FROM, to: near, car_model_id: 'go' }, P4)).j.booking;
  await call('GET', '/v1/driver/offer', undefined, D1);
  await call('POST', `/v1/driver/bookings/${bn.id}/accept`, {}, D1);
  await call('POST', `/v1/driver/bookings/${bn.id}/arrived`, {}, D1);
  await call('POST', `/v1/driver/bookings/${bn.id}/start`, {}, D1);
  for (let i = 1; i <= 5; i++) { await sleep(1100); await call('POST', '/v1/driver/location', d1(0.00045 * i), D1); }   // 250 m, the estimate was about 140 m, the tariff is 50 000 so'm a km
  const fin3 = (await call('POST', `/v1/driver/bookings/${bn.id}/finish`, {}, D1)).j.booking;
  check('far beyond the estimate: still the fixed price (the driver bears the longer trip)', fin3.fare === bn.estimate.fare && fin3.meter.distance_m >= 200, { fare: fin3.fare, est: bn.estimate.fare, meter: fin3.meter });
  // no destination: the taximeter decides
  const P5 = await login('998905000005');
  const bm = (await call('POST', '/v1/bookings', { from: FROM, car_model_id: 'go' }, P5)).j.booking;
  await call('GET', '/v1/driver/offer', undefined, D1);
  await call('POST', `/v1/driver/bookings/${bm.id}/accept`, {}, D1);
  await call('POST', `/v1/driver/bookings/${bm.id}/arrived`, {}, D1);
  await call('POST', `/v1/driver/bookings/${bm.id}/start`, {}, D1);
  for (let i = 1; i <= 4; i++) { await sleep(1100); await call('POST', '/v1/driver/location', d1(0.00045 * i), D1); }
  const midM = await call('GET', `/v1/bookings/${bm.id}`, undefined, P5);
  check('no destination: the taximeter mode', midM.j.booking.meter.mode === 'meter', midM.j.booking.meter);
  const fin4 = (await call('POST', `/v1/driver/bookings/${bm.id}/finish`, {}, D1)).j.booking;
  const expectMeter = Math.max(8000, Math.round((4000 + 50000 * (fin4.meter.distance_m / 1000)) / 500) * 500);
  check('no destination: fare = start + km from the GPS + trip minutes (0 here)', fin4.fare === expectMeter && fin4.fare > 9000, { fare: fin4.fare, expectMeter, meter: fin4.meter });
  check('no destination, no Yandex road: priced by the meter, the road is kept', fin4.meter.mode === 'meter' && fin4.meter.track.length >= 4 && fin4.meter.trip_distance_m === fin4.meter.distance_m, fin4.meter);
  // no destination, the driver's phone sends Yandex's road at the finish: its km and minutes, when they agree with the taximeter
  await admin('PUT', 'car-models/go', { name: 'Go', seats: 4, start_fee: 4000, per_km: 50000, per_min_drive: 6000, per_min_wait: 60000, min_fare: 8000, commission_pct: 10, sort: 10, enabled: 1 });
  const yTrip = async (phone, routeOf) => {
    const P = await login(phone);
    await call('POST', '/v1/driver/location', d1(0), D1);
    const b = (await call('POST', '/v1/bookings', { from: FROM, car_model_id: 'go' }, P)).j.booking;
    await call('GET', '/v1/driver/offer', undefined, D1);
    await call('POST', `/v1/driver/bookings/${b.id}/accept`, {}, D1);
    await call('POST', `/v1/driver/bookings/${b.id}/arrived`, {}, D1);
    await call('POST', `/v1/driver/bookings/${b.id}/start`, {}, D1);
    for (let i = 1; i <= 4; i++) { await sleep(1100); await call('POST', '/v1/driver/location', d1(0.00045 * i), D1); }
    const meter = (await call('GET', `/v1/bookings/${b.id}`, undefined, P)).j.booking.meter;
    const route = routeOf(meter);
    const done = (await call('POST', `/v1/driver/bookings/${b.id}/finish`, { route }, D1)).j.booking;
    const seen = (await call('GET', `/v1/bookings/${b.id}`, undefined, P)).j.booking;
    return { done, seen, route, meter };
  };
  const y1 = await yTrip('998905000016', (m) => ({ distance_m: m.distance_m + 60, duration_s: 4 }));
  const expY = Math.max(8000, Math.round((4000 + 50000 * (y1.route.distance_m / 1000) + 6000 * (4 / 60)) / 500) * 500);
  check('no destination + Yandex road: fare = start + Yandex km + Yandex minutes', y1.done.fare === expY && y1.done.meter.mode === 'yandex' && y1.done.meter.trip_distance_m === y1.route.distance_m, { fare: y1.done.fare, expY, meter: y1.done.meter });
  check('the passenger sees the same price, how it was found and the road', y1.seen.fare === expY && y1.seen.meter.mode === 'yandex' && y1.seen.meter.track.length >= 4, y1.seen.meter);
  const y2 = await yTrip('998905000017', () => ({ distance_m: 5000, duration_s: 4 }));
  check('a Yandex km far beyond the taximeter is refused: the meter prices it', y2.done.meter.mode === 'meter' && y2.done.meter.trip_distance_m === y2.done.meter.distance_m, y2.done.meter);
  const y3 = await yTrip('998905000018', (m) => ({ distance_m: m.distance_m, duration_s: 900 }));
  check('Yandex minutes longer than the trip took are refused: the meter prices it', y3.done.meter.mode === 'meter', y3.done.meter);
  const y4 = await yTrip('998905000019', (m) => ({ distance_m: Math.max(1, m.distance_m - 50), duration_s: 3 }));
  const expM4 = Math.max(8000, Math.round((4000 + 50000 * (y4.done.meter.distance_m / 1000) + 6000 * (y4.done.meter.trip_duration_s / 60)) / 500) * 500);
  check('a shorter Yandex road is taken too (the passenger pays less)', y4.done.meter.mode === 'yandex' && y4.done.fare <= expM4 + 500, { fare: y4.done.fare, meterFare: expM4, meter: y4.done.meter });
  // the same with production's Go (minimum 4 600 with 1 km and 3 min in it, 1 050 a km, 500 a minute, rounded to 100) and a trip
  // like a real one: 1.5 km driven, one bad GPS fix on the way, Yandex's road a little longer than the straight GPS line
  console.log('no destination, production tariff: a 3 km trip and a short one');
  await admin('PUT', 'settings', { round_to: 100, surge_on: 0 });
  await admin('PUT', 'car-models/go', { name: 'Go', seats: 4, start_fee: 2050, per_km: 1050, per_min_drive: 500, per_min_wait: 650, min_fare: 4600, commission_pct: 10, sort: 10, enabled: 1 });
  const PT_prodFare = (km, min) => { const t = Math.max(4600, 2050 + 1050 * km + 500 * min); return Math.max(100, Math.round(t / 100) * 100); };
  const PT_realTrip = async (phone, steps, routeOf) => {
    const P = await login(phone);
    await call('POST', '/v1/driver/location', d1(0), D1);
    const b = (await call('POST', '/v1/bookings', { from: FROM, car_model_id: 'go' }, P)).j.booking;
    await call('GET', '/v1/driver/offer', undefined, D1);
    await call('POST', `/v1/driver/bookings/${b.id}/accept`, {}, D1);
    await call('POST', `/v1/driver/bookings/${b.id}/arrived`, {}, D1);
    await call('POST', `/v1/driver/bookings/${b.id}/start`, {}, D1);
    for (let i = 1; i <= steps; i++) {
      await sleep(1100);
      await call('POST', '/v1/driver/location', d1(0.0003 * i), D1);   // about 33 m a step (30 m/s)
      if (i === Math.floor(steps / 2)) await call('POST', '/v1/driver/location', d1(0.0003 * i + 0.03), D1);   // a 3.3 km jump: a bad fix
    }
    const meter = (await call('GET', `/v1/bookings/${b.id}`, undefined, P)).j.booking.meter;
    const route = routeOf(meter);
    const done = (await call('POST', `/v1/driver/bookings/${b.id}/finish`, { route }, D1)).j.booking;
    const seen = (await call('GET', `/v1/bookings/${b.id}`, undefined, P)).j.booking;
    return { done, seen, route, meter };
  };
  const PT_r1 = await PT_realTrip('998905000031', 90, (m) => ({ distance_m: m.distance_m + 150, duration_s: 150 }));
  check('3 km: the taximeter counted about 3 km and left out the bad fix', PT_r1.meter.distance_m >= 2800 && PT_r1.meter.distance_m <= 3200, PT_r1.meter);
  check('3 km: priced by Yandex\'s road with production\'s Go: 2 050 + 1 050 a km + 500 a minute, rounded to 100',
    PT_r1.done.meter.mode === 'yandex' && PT_r1.done.fare === PT_prodFare(PT_r1.route.distance_m / 1000, 150 / 60) && PT_r1.done.fare > 4600, { fare: PT_r1.done.fare, expect: PT_prodFare(PT_r1.route.distance_m / 1000, 150 / 60), route: PT_r1.route, meter: PT_r1.done.meter });
  check('3 km: the passenger sees the same price', PT_r1.seen.fare === PT_r1.done.fare, PT_r1.seen);
  const PT_r2 = await PT_realTrip('998905000032', 9, (m) => ({ distance_m: m.distance_m + 40, duration_s: 20 }));
  check('300 m: the minimum, 4 600', PT_r2.done.meter.mode === 'yandex' && PT_r2.done.fare === 4600, { fare: PT_r2.done.fare, meter: PT_r2.done.meter });
  // the taximeter in the trip's object (taxi-live, meter_live 1, as above) and in the bookings row (meter_live 0, as before): one answer
  await admin('PUT', 'settings', { meter_live: 0 });
  const PT_r3 = await PT_realTrip('998905000033', 90, (m) => ({ distance_m: m.distance_m + 150, duration_s: 150 }));
  await admin('PUT', 'settings', { meter_live: 1 });
  check("taximeter in the row (meter_live 0): the same km (within GPS noise of 1 m) and the same price as in the trip's object",
    Math.abs(PT_r3.meter.distance_m - PT_r1.meter.distance_m) <= 1 && PT_r3.done.fare === PT_r1.done.fare && PT_r3.done.meter.mode === 'yandex', { obj: PT_r1.meter.distance_m, row: PT_r3.meter.distance_m, fares: [PT_r1.done.fare, PT_r3.done.fare] });
  check("the road is kept in the row at the end from the trip's object", PT_r1.done.meter.track.length >= 80 && PT_r3.done.meter.track.length >= 80, [PT_r1.done.meter.track.length, PT_r3.done.meter.track.length]);
  await admin('PUT', 'settings', { round_to: 500 });
  await admin('PUT', 'car-models/go', { name: 'Go', seats: 4, start_fee: 4000, per_km: 50000, per_min_drive: 6000, per_min_wait: 60000, min_fare: 8000, commission_pct: 10, sort: 10, enabled: 1 });
  console.log('order chaining: the next order before the trip ends');
  await admin('PUT', 'settings', { chain_on: 1, chain_near_m: 1500, chain_radius_km: 2 });
  // an ordinary tariff: these trips are kilometres long, the commission must not empty the driver's balance
  await admin('PUT', 'car-models/go', { name: 'Go', seats: 4, start_fee: 4000, per_km: 1500, per_min_wait: 300, min_fare: 8000, commission_pct: 10, sort: 10, enabled: 1 });
  await call('POST', '/v1/driver/location', d1(0), D1);
  const PA = await login('998905000020'), PB = await login('998905000021'), PC = await login('998905000022');
  const nearTo = (dLat) => ({ lat: TO.lat + dLat, lng: TO.lng, text: 'Chilonzor yaqinida' });
  const ca = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go' }, PA)).j.booking;
  await call('GET', '/v1/driver/offer', undefined, D1);
  await call('POST', `/v1/driver/bookings/${ca.id}/accept`, {}, D1);
  await call('POST', `/v1/driver/bookings/${ca.id}/arrived`, {}, D1);
  await call('POST', `/v1/driver/bookings/${ca.id}/start`, {}, D1);
  const cb = (await call('POST', '/v1/bookings', { from: nearTo(0.005), to: FROM, car_model_id: 'go' }, PB)).j.booking;
  check('far from his destination: no next order for him', (await call('GET', '/v1/driver/offer', undefined, D1)).j.offer == null);
  await call('POST', '/v1/driver/location', nearTo(-0.008), D1);   // about 900 m before his destination
  const cof = await call('GET', '/v1/driver/offer', undefined, D1);
  check('near his destination he is offered the next order from near it', cof.j.offer?.id === cb.id, cof.j);
  check('he takes it', (await call('POST', `/v1/driver/bookings/${cb.id}/accept`, {}, D1)).s === 200);
  const pbv = (await call('GET', `/v1/bookings/${cb.id}`, undefined, PB)).j.booking;
  check('the next passenger sees his driver finishing a trip, the time by way of its end', pbv.status === 'ACCEPTED' && pbv.driver_finishing === true && pbv.driver.eta_s > 0, { st: pbv.status, f: pbv.driver_finishing, eta: pbv.driver?.eta_s });
  const cact = (await call('GET', '/v1/driver/active', undefined, D1)).j.booking;
  check('the trip in hand stays current, the next one is queued', cact.id === ca.id && cact.next?.id === cb.id, { id: cact.id, next: cact.next?.id });
  check('he cannot arrive for the next before finishing', (await call('POST', `/v1/driver/bookings/${cb.id}/arrived`, {}, D1)).s === 409);
  const cc = (await call('POST', '/v1/bookings', { from: nearTo(0.004), to: FROM, car_model_id: 'go' }, PC)).j.booking;
  check('one queued order at a time: no third', (await call('GET', '/v1/driver/offer', undefined, D1)).j.offer == null);
  await call('POST', `/v1/bookings/${cb.id}/cancel`, {}, PB);
  const chme = (await call('GET', '/v1/driver/me', undefined, D1)).j.driver;
  check('the queued passenger cancels: the driver is still busy with his trip', chme.status === 'busy', chme.status);
  const cof2 = await call('GET', '/v1/driver/offer', undefined, D1);
  check('and can be offered another next order', cof2.j.offer?.id === cc.id, cof2.j);
  await call('POST', `/v1/driver/bookings/${cc.id}/accept`, {}, D1);
  await call('POST', `/v1/driver/bookings/${ca.id}/finish`, {}, D1);
  const cact2 = (await call('GET', '/v1/driver/active', undefined, D1)).j.booking;
  const chme2 = (await call('GET', '/v1/driver/me', undefined, D1)).j.driver;
  check('trip finished: the queued order is the current one, he stays busy', cact2?.id === cc.id && cact2.next === null && chme2.status === 'busy', { id: cact2?.id, st: chme2.status });
  await call('POST', `/v1/driver/bookings/${cc.id}/arrived`, {}, D1);
  await call('POST', `/v1/driver/bookings/${cc.id}/start`, {}, D1);
  await call('POST', `/v1/driver/bookings/${cc.id}/finish`, {}, D1);
  check('the last trip done: he is free', (await call('GET', '/v1/driver/me', undefined, D1)).j.driver.status === 'online');
  await admin('PUT', 'settings', { chain_on: 0 });
  await call('POST', '/v1/driver/location', d1(0), D1);
  console.log('the cars near, for the passenger\'s map');
  await call('POST', '/v1/driver/location', { ...d1(0), heading: 90 }, D1);
  const nearOk = await call('GET', `/v1/nearby?lat=${FROM.lat}&lng=${FROM.lng}`, undefined, PA);
  check('an online driver near is on the map: his place, heading and class, a short mark, nothing personal',
    nearOk.s === 200 && nearOk.j.cars.length === 1 && Math.abs(nearOk.j.cars[0].lat - d1(0).lat) < 1e-4 && nearOk.j.cars[0].heading === 90 && Object.keys(nearOk.j.cars[0]).sort().join() === 'car,heading,id,lat,lng' && nearOk.j.cars[0].id.length === 10, nearOk.j);
  const nearFar = await call('GET', '/v1/nearby?lat=41.69&lng=60.75', undefined, PA);
  check('far from any driver: no cars', nearFar.s === 200 && nearFar.j.cars.length === 0, nearFar.j);
  const nearMe = await call('GET', `/v1/nearby?lat=${FROM.lat}&lng=${FROM.lng}`, undefined, D1);
  check('the cars near are for passengers: a driver token is refused', nearMe.s === 403, nearMe.s);
  check('the cars near need signing in', (await call('GET', `/v1/nearby?lat=${FROM.lat}&lng=${FROM.lng}`)).s === 401);
  check('a bad point is refused', (await call('GET', '/v1/nearby?lat=abc&lng=1', undefined, PA)).s === 400);
  // the old behaviour is a setting
  await admin('PUT', 'settings', { fixed_price: 0, free_wait_s: 180 });
  await admin('PUT', 'car-models/go', { name: 'Go', seats: 4, start_fee: 4000, per_km: 1500, per_min_wait: 300, min_fare: 8000, commission_pct: 10, sort: 10, enabled: 1 });
  await call('POST', '/v1/driver/status', { online: true }, D2);
  await call('POST', '/v1/driver/location', d1(0), D1);

  console.log('an offer that runs out, and a search that finds nobody');
  await admin('PUT', 'settings', { offer_seconds: 2, search_timeout_s: 5 });
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.005), D1);
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.018), D2);
  const b5 = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go' }, P2)).j.booking;
  check('D1 (nearest) has it', (await call('GET', '/v1/driver/offer', undefined, D1)).j.offer?.id === b5.id);
  await sleep(2600);
  check('D1 did not answer: D2 gets it when D2 looks', (await call('GET', '/v1/driver/offer', undefined, D2)).j.offer?.id === b5.id);
  check('D1 is too late', (await call('POST', `/v1/driver/bookings/${b5.id}/accept`, {}, D1)).s === 409);
  await sleep(3600);   // nobody answered: past the search timeout
  const to5 = await call('GET', `/v1/bookings/${b5.id}`, undefined, P2);
  check('nobody took it: cancelled by the system', to5.j.booking.status === 'CANCELLED' && to5.j.booking.cancelled_by === 'system', to5.j);
  const b6 = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'comfort_plus' }, P2)).j.booking;
  await sleep(6600);
  check('no comfort_plus driver at all: timed out too', (await call('GET', `/v1/bookings/${b6.id}`, undefined, P2)).j.booking.status === 'CANCELLED');
  await admin('PUT', 'settings', { offer_seconds: 20, search_timeout_s: 150 });

  console.log('live updates (src/live.js): the phones hear it without asking');
  const sock = async (token) => {
    const ws = new WebSocket(BASE.replace('http', 'ws') + '/v1/live?token=' + encodeURIComponent(token));
    const got = [];
    ws.onmessage = (e) => got.push(e.data === 'pong' ? { t: 'pong' } : JSON.parse(e.data));
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    const wait = async (f, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { const m = got.find(f); if (m) return m; await sleep(100); } return null; };
    return { ws, got, wait };
  };
  check('a socket needs signing in', (await fetch(BASE + '/v1/live')).status === 401);
  check("taxi-live's questions to the API need the shared secret", (await fetch(BASE + '/internal/plan', { method: 'POST', body: '{"id":1}' })).status === 401
    && (await fetch(BASE + '/internal/pos', { method: 'POST', headers: { 'X-Internal': 'wrong' }, body: '{}' })).status === 401);
  const lvP = await sock(P2), lvD1 = await sock(D1), lvD2 = await sock(D2);
  check('the socket says hello', !!(await lvP.wait((m) => m.t === 'hello')));
  lvP.ws.send('ping');
  check('ping is answered pong (the object is not woken)', !!(await lvP.wait((m) => m.t === 'pong')));
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.005), D1);
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.018), D2);
  const lb = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go' }, P2)).j.booking;
  check('the nearest driver hears of the offer at once', !!(await lvD1.wait((m) => m.t === 'offer' && m.id === lb.id)), lvD1.got);
  check('the passenger hears it is searching', !!(await lvP.wait((m) => m.t === 'booking' && m.id === lb.id && m.status === 'SEARCHING')), lvP.got);
  check('the other driver hears nothing of it yet', !lvD2.got.some((m) => m.id === lb.id));
  await admin('PUT', 'settings', { offer_seconds: 2 });
  await call('POST', `/v1/bookings/${lb.id}/cancel`, {}, P2);
  check('the passenger cancels while it is offered: that driver hears the offer is gone', !!(await lvD1.wait((m) => m.t === 'booking' && m.id === lb.id && m.status === 'CANCELLED')), lvD1.got);
  const lb2 = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go' }, P2)).j.booking;
  check('D1 is offered the new one', !!(await lvD1.wait((m) => m.t === 'offer' && m.id === lb2.id)));
  check('D1 does not answer: the timer gives it to D2, nobody asking', !!(await lvD2.wait((m) => m.t === 'offer' && m.id === lb2.id, 6000)), lvD2.got);
  check('and D1 hears its offer ran out (a second note to look)', lvD1.got.filter((m) => m.t === 'offer' && m.id === lb2.id).length >= 2, lvD1.got);
  await admin('PUT', 'settings', { offer_seconds: 20 });
  check('D2 takes it', (await call('POST', `/v1/driver/bookings/${lb2.id}/accept`, {}, D2)).s === 200);
  check('the passenger hears a driver is coming', !!(await lvP.wait((m) => m.t === 'booking' && m.id === lb2.id && m.status === 'ACCEPTED')));
  await call('POST', '/v1/driver/location', { ...at(FROM.lat + 0.01), heading: 45 }, D2);
  const lpos = await lvP.wait((m) => m.t === 'pos' && m.id === lb2.id);
  check('the passenger sees the car move: its place in the note', !!lpos && Math.abs(lpos.lat - (FROM.lat + 0.01)) < 1e-6 && lpos.heading === 45, lpos);
  // the driver's place over his own socket (stage 3: every second in a trip, no request each time)
  lvD2.ws.send(JSON.stringify({ t: 'pos', lat: FROM.lat + 0.011, lng: FROM.lng, heading: 50 }));
  const spos = await lvP.wait((m) => m.t === 'pos' && m.id === lb2.id && Math.abs(m.lat - (FROM.lat + 0.011)) < 1e-6);
  check("a driver's place over his socket: the passenger hears it at once", !!spos && spos.heading === 50, lvP.got.filter((m) => m.t === 'pos'));
  lvP.ws.send(JSON.stringify({ t: 'pos', lat: FROM.lat + 0.03, lng: FROM.lng }));
  await sleep(500);
  check("a passenger's socket cannot report a place", !lvP.got.some((m) => m.t === 'pos' && Math.abs(m.lat - (FROM.lat + 0.03)) < 1e-6));
  await call('POST', `/v1/driver/bookings/${lb2.id}/messages`, { text: 'Kelyapman' }, D2);
  check('a message: the passenger hears of it', !!(await lvP.wait((m) => m.t === 'chat' && m.id === lb2.id)));
  await call('POST', `/v1/bookings/${lb2.id}/messages`, { text: 'Yaxshi' }, P2);
  check('and the driver of the answer', !!(await lvD2.wait((m) => m.t === 'chat' && m.id === lb2.id)));
  await call('POST', `/v1/bookings/${lb2.id}/cancel`, {}, P2);
  check('the passenger cancels: the driver hears it', !!(await lvD2.wait((m) => m.t === 'booking' && m.id === lb2.id && m.status === 'CANCELLED')));
  check('a driver hears nothing of a passenger\'s own things (D1 had no part in the cancel)', !lvD1.got.some((m) => m.t === 'chat' || m.t === 'pos'));
  // numbered notes: a phone that was away gets what it missed when it comes back (since = the last number it had)
  const lastSeq = Math.max(0, ...lvP.got.map((m) => m.seq ?? 0));
  check('the notes are numbered, the hello says where the count is', lastSeq > 0 && Number.isInteger(lvP.got.find((m) => m.t === 'hello')?.seq), lvP.got.slice(0, 3));
  lvP.ws.close();
  await sleep(300);
  const lb3 = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go' }, P2)).j.booking;   // he is away: a note he misses
  await sleep(500);
  const back = new WebSocket(BASE.replace('http', 'ws') + '/v1/live?token=' + encodeURIComponent(P2) + '&since=' + lastSeq);
  const backGot = [];
  back.onmessage = (e) => backGot.push(e.data === 'pong' ? { t: 'pong' } : JSON.parse(e.data));
  await new Promise((ok, no) => { back.onopen = ok; back.onerror = no; });
  await sleep(800);
  check('back with since: the note he missed comes at once, after the hello', backGot[0]?.t === 'hello' && backGot.some((m) => m.t === 'booking' && m.id === lb3.id && m.seq > lastSeq), backGot);
  const fresh = new WebSocket(BASE.replace('http', 'ws') + '/v1/live?token=' + encodeURIComponent(P2));
  const freshGot = [];
  fresh.onmessage = (e) => freshGot.push(JSON.parse(e.data));
  await new Promise((ok, no) => { fresh.onopen = ok; fresh.onerror = no; });
  await sleep(500);
  check('a first connection (no since) gets no old notes, only the count', freshGot.length === 1 && freshGot[0].t === 'hello' && freshGot[0].seq >= lastSeq + 1, freshGot);
  back.close();
  fresh.close();
  await call('POST', `/v1/bookings/${lb3.id}/cancel`, {}, P2);
  for (const x of [lvP, lvD1, lvD2]) x.ws.close();

  console.log('the cars near over a socket (src/live.js city cells)');
  const carsUrl = (lat, lng, token) => BASE.replace('http', 'ws') + `/v1/live/cars?lat=${lat}&lng=${lng}` + (token ? '&token=' + encodeURIComponent(token) : '');
  const carSock = async (token, lat, lng) => {
    const ws = new WebSocket(carsUrl(lat, lng, token));
    const got = [];
    ws.onmessage = (e) => got.push(e.data === 'pong' ? { t: 'pong' } : JSON.parse(e.data));
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    const wait = async (f, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { const m = got.find(f); if (m) return m; await sleep(100); } return null; };
    return { ws, got, wait };
  };
  const httpCars = (lat, lng, token) => fetch(carsUrl(lat, lng, token).replace('ws', 'http')).then((r) => r.status);
  check('the map socket needs signing in', (await httpCars(FROM.lat, FROM.lng)) === 401);
  check('the map socket is for passengers: a driver token is refused', (await httpCars(FROM.lat, FROM.lng, D1)) === 403);
  check('the map socket: a bad point is refused', (await httpCars('abc', 1, PA)) === 400);
  const d1mark = (await call('GET', `/v1/nearby?lat=${FROM.lat}&lng=${FROM.lng}`, undefined, PA)).j.cars.find((c) => Math.abs(c.lat - (FROM.lat + 0.005)) < 1e-4)?.id;
  const cA = await carSock(PA, FROM.lat, FROM.lng);
  const cB = await carSock(PB, FROM.lat, 69.305);        // the next cell east (69.3-69.4), about 2 km from the car
  const cF = await carSock(PC, 41.69, 60.75);            // far away
  check('the map socket says hello', !!(await cA.wait((m) => m.t === 'hello')));
  await call('POST', '/v1/driver/location', { ...at(FROM.lat + 0.005), heading: 30 }, D1);
  const cm = await cA.wait((m) => m.t === 'car' && m.id === d1mark);
  check('a free driver moves: the passenger near hears it at once, with the same mark, class and heading as GET /v1/nearby',
    !!cm && Math.abs(cm.lat - (FROM.lat + 0.005)) < 1e-6 && cm.heading === 30 && cm.car === 'go' && Object.keys(cm).sort().join() === 'car,heading,id,lat,lng,t', cA.got);
  check('a passenger across the cell side hears it too', !!(await cB.wait((m) => m.t === 'car' && m.id === d1mark)), cB.got);
  check('a passenger far away hears nothing', !cF.got.some((m) => m.t === 'car'), cF.got);
  cA.ws.send(JSON.stringify({ at: { lat: 41.39, lng: 69.21 } }));   // his pickup moved about 10 km away, same cell
  await sleep(300);
  const nA = cA.got.length;
  await call('POST', '/v1/driver/location', { ...at(FROM.lat + 0.0051), heading: 31 }, D1);
  await cB.wait((m) => m.t === 'car' && m.heading === 31);
  check('the pickup moved away: he no longer hears that car', cA.got.length === nA, cA.got.slice(nA));
  cA.ws.send(JSON.stringify({ at: { lat: FROM.lat, lng: FROM.lng } }));
  await sleep(300);
  await call('POST', '/v1/driver/status', { online: false }, D1);
  check('the driver goes offline: his car is taken off', !!(await cA.wait((m) => m.t === 'gone' && m.id === d1mark)), cA.got);
  await call('POST', '/v1/driver/status', { online: true }, D1);
  for (const x of [cA, cB, cF]) x.ws.close();

  console.log('the free drivers\' places in the city cells (stage 2): the rows written every 30 s only');
  await admin('PUT', 'settings', { dispatch_radius_km: 2, surge_radius_km: 3 });   // production's: the cells answer them
  const rowOf = async () => (await admin('GET', 'state')).j.drivers.find((d) => d.user_id === c1.j.user_id);
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.005), D1);
  const row1 = await rowOf();
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.012), D1);   // 780 m further north, a moment later
  const row2 = await rowOf();
  check('cells: a free driver\'s second report within 30 s does not write his row', row2.located_at === row1.located_at && Math.abs(row2.lat - (FROM.lat + 0.012)) > 1e-6, [row1, row2]);
  const cn = await call('GET', `/v1/nearby?lat=${FROM.lat}&lng=${FROM.lng}`, undefined, PA);
  check('cells: the map shows him where he is now (the cell), not where his row says', cn.j.cars.some((c) => Math.abs(c.lat - (FROM.lat + 0.012)) < 1e-5), cn.j);
  const far = { lat: FROM.lat + 0.024, lng: FROM.lng };   // 1.3 km from where he is, 2.1 km from where his row says: out of the 2 km box
  const goNear = async () => (await call('POST', '/v1/quote', { from: far, to: TO }, PA)).j.options.find((o) => o.car.id === 'go');
  const withCells = await goNear();
  await admin('PUT', 'settings', { cells_live: 0 });
  const withRows = await goNear();
  check('cells: the quote finds him near where he is; with cells_live 0 it reads the rows as before (his old place, too far)', withCells.drivers_nearby === withRows.drivers_nearby + 1, [withCells, withRows]);
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.012), D1);
  check('cells_live 0: every report writes the row again', Math.abs((await rowOf()).lat - (FROM.lat + 0.012)) < 1e-6);
  await admin('PUT', 'settings', { cells_live: 1, dispatch_radius_km: 5, surge_radius_km: 3 });
  await call('POST', '/v1/driver/location', at(FROM.lat + 0.005), D1);

  console.log('validation, blocking, admin');
  check('booking without a pickup -> 400', (await call('POST', '/v1/bookings', { car_model_id: 'go' }, P2)).s === 400);
  check('unknown car -> 400', (await call('POST', '/v1/bookings', { from: FROM, car_model_id: 'zil' }, P2)).s === 400);
  check('a trip to another city -> 400', (await call('POST', '/v1/bookings', { from: FROM, to: { lat: 51.5, lng: -0.12 }, car_model_id: 'go' }, P2)).s === 400);
  const noDest = await call('POST', '/v1/bookings', { from: FROM, car_model_id: 'go' }, P2);
  check('a booking without a destination is allowed', noDest.s === 201 && noDest.j.booking.to === null, noDest.j);
  await call('POST', `/v1/bookings/${noDest.j.booking.id}/cancel`, {}, P2);
  check('admin: bad setting -> 400', (await admin('PUT', 'settings', { nonsense: 5 })).s === 400);
  check('admin: new car model', (await admin('POST', 'car-models', { id: 'damas', name: 'Damas', seats: 6, start_fee: 5000, per_km: 1800, per_min_wait: 300, min_fare: 9000 })).s === 201);
  check('admin: the model shows in the config', (await call('GET', '/v1/config')).j.car_models.some((m) => m.id === 'damas'));
  check('admin: a suggestion for a class that does not exist -> 400', (await admin('POST', 'suggestions', { id: 'zz', kind: 'class', class_id: 'nope', label_en: 'Zz' })).s === 400);
  check('admin: new suggestion', (await admin('POST', 'suggestions', { id: 'promo1', kind: 'class', class_id: 'go', icon: 'sell', label_en: 'Deal', label_uz: 'Chegirma', tag_en: 'Hot', sort: 5 })).s === 201);
  const cs = (await call('GET', '/v1/config')).j.suggestions;
  check('admin: it shows first, a missing language falls back to English', cs[0].id === 'promo1' && cs[0].label.uz === 'Chegirma' && cs[0].tag.ru === 'Hot', cs[0]);
  await admin('PUT', 'suggestions/promo1', { kind: 'class', class_id: 'go', label_en: 'Deal', enabled: 0, sort: 5 });
  check('admin: a switched-off suggestion is gone from the config', !(await call('GET', '/v1/config')).j.suggestions.some((s) => s.id === 'promo1'));
  check('admin: delete a suggestion', (await admin('DELETE', 'suggestions/promo1')).s === 200);
  const del = await admin('DELETE', 'car-models/go');
  check('admin: a model in use is switched off, not deleted', del.j.disabled === true, del.j);
  await admin('PUT', 'car-models/go', { name: 'Go', seats: 4, start_fee: 4000, per_km: 1500, per_min_wait: 300, min_fare: 8000, commission_pct: 10, sort: 10, enabled: 1 });
  check('admin blocks a driver: he goes offline and cannot work', (await admin('PUT', `drivers/${c1.j.user_id}`, { blocked: 1 })).s === 200 && (await call('GET', '/v1/driver/me', undefined, D1)).j.driver.status === 'offline');
  const uid = (await call('GET', '/v1/me', undefined, P2)).j.user.id;
  await admin('PUT', `users/${uid}`, { blocked: 1 });
  check('a blocked passenger is turned away at once', (await call('GET', '/v1/me', undefined, P2)).s === 401);
  const o9 = await call('POST', '/v1/auth/otp/start', { phone: '998902000002' });
  check('and cannot sign in again', (await call('POST', '/v1/auth/otp/verify', { phone: '998902000002', code: o9.j.dev_code })).s === 403);
  const fin2 = await admin('GET', 'state');
  check('admin state: 24 h counters', fin2.j.last_24h.COMPLETED === 13 && fin2.j.last_24h.CANCELLED >= 5, fin2.j.last_24h);

  console.log('promo, tip and tags, inbox, lost items, own data, pictures, scheduled rides');
  const P7 = await login('998907000001');
  const c7 = await admin('POST', 'drivers', { phone: '998911000007', name: 'Haydovchi 07', car_model_id: 'go', plate: '01G777GG', color: 'oq', verified: 1 });
  const D7 = await login('998911000007', 'driver');
  await call('POST', '/v1/driver/status', { online: true }, D7);
  await call('POST', '/v1/driver/location', { lat: FROM.lat + 0.002, lng: FROM.lng }, D7);
  // promo codes
  const pc = await call('POST', '/v1/promo/check', { code: ' milliy10 ', fare: 20000 }, P7);
  check('promo: 10% of 20000 is 2000', pc.s === 200 && pc.j.code === 'MILLIY10' && pc.j.discount === 2000, pc.j);
  check('promo: the cap holds (10% of 400000 is 15000 at most)', (await call('POST', '/v1/promo/check', { code: 'MILLIY10', fare: 400000 }, P7)).j.discount === 15000);
  check('promo: an unknown code -> 400', (await call('POST', '/v1/promo/check', { code: 'NOPE', fare: 20000 }, P7)).s === 400);
  check('promo: an order with a bad code is refused', (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', promo_code: 'NOPE' }, P7)).s === 400);
  const bp = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', promo_code: 'milliy10' }, P7);
  const BP = bp.j.booking?.id;
  check('promo: the order carries the code and a discount counted on the estimate', bp.s === 201 && bp.j.booking.promo.code === 'MILLIY10' && bp.j.booking.promo.discount > 0 && bp.j.booking.to_pay === bp.j.booking.estimate.fare - bp.j.booking.promo.discount, bp.j);
  const offp = await call('GET', '/v1/driver/offer', undefined, D7);
  check('promo: the driver sees what to collect', offp.j.offer?.to_pay === bp.j.booking.to_pay && offp.j.offer.promo.code === 'MILLIY10', offp.j);
  await call('POST', `/v1/driver/bookings/${BP}/accept`, {}, D7);
  await call('POST', `/v1/driver/bookings/${BP}/arrived`, {}, D7);
  await call('POST', `/v1/driver/bookings/${BP}/start`, {}, D7);
  const fp = await call('POST', `/v1/driver/bookings/${BP}/finish`, {}, D7);
  check('promo: a finished trip has the discount fixed', fp.j.booking?.status === 'COMPLETED' && fp.j.booking.promo.discount > 0 && fp.j.booking.to_pay === fp.j.booking.fare - fp.j.booking.promo.discount, fp.j);
  check('promo: used once, a second order with it is refused (one use a person)', (await call('POST', '/v1/promo/check', { code: 'MILLIY10', fare: 20000 }, P7)).s === 400);
  // tip and tags
  const rt = await call('POST', `/v1/bookings/${BP}/rate`, { stars: 5, tags: ['Toza mashina', ' Xushmuomala ', ''], tip: 3000, comment: 'Rahmat' }, P7);
  check('rating keeps the tags, the tip and the comment', rt.j.booking?.rating === 5 && rt.j.booking.tip === 3000 && rt.j.booking.tags.join('|') === 'Toza mashina|Xushmuomala', rt.j);
  // inbox
  const ib = await call('GET', '/v1/inbox', undefined, P7);
  check('inbox: the receipt is there, unread', ib.s === 200 && ib.j.unread >= 1 && ib.j.items.some((x) => x.kind === 'receipt' && x.booking_id === BP), ib.j);
  await call('POST', '/v1/inbox/read', {}, P7);
  check('inbox: read all', (await call('GET', '/v1/inbox', undefined, P7)).j.unread === 0);
  const bc = await admin('POST', 'inbox', { title: 'Yangi aksiya', body: 'MILLIY10' });
  check('inbox: the admin writes to everyone', bc.s === 200 && bc.j.sent >= 1, bc.j);
  check('inbox: it arrives', (await call('GET', '/v1/inbox', undefined, P7)).j.items[0].title === 'Yangi aksiya');
  // lost items
  const lo = await call('POST', '/v1/lost-items', { booking_id: BP, text: 'Qora sumka unutibman' }, P7);
  check('lost item: created', lo.s === 201 && lo.j.item.status === 'open' && lo.j.item.number === 'T' + (1000 + BP), lo.j);
  check('lost item: somebody else’s trip -> 404', (await call('POST', '/v1/lost-items', { booking_id: BP, text: 'Boshqa narsa' }, await login('998907000002'))).s === 404);
  check('lost item: listed', (await call('GET', '/v1/lost-items', undefined, P7)).j.items.length === 1);
  check('lost item: one open request per trip (the driver is not asked twice)', (await call('POST', '/v1/lost-items', { booking_id: BP, text: 'Yana bir narsa' }, P7)).s === 409);
  // a lost item is a Support chat too, and the driver is asked at once
  check('lost item: it opens a Support chat waiting for an operator', lo.j.item.chat_id > 0 && (await admin('GET', 'support-chats')).j.chats.some((x) => x.id === lo.j.item.chat_id && x.status === 'waiting' && x.topic.startsWith('Yo‘qolgan buyum')));
  const dLost = await call('GET', '/v1/driver/lost', undefined, D7);
  check("lost item: the driver of that ride sees it (the app's card)", dLost.j.items?.some((x) => x.id === lo.j.item.id && x.text.includes('sumka')), dLost.j);
  check('lost item: another driver does not', !(await call('GET', '/v1/driver/lost', undefined, D1)).j.items.some((x) => x.id === lo.j.item.id));
  check('lost item: another driver cannot answer it', (await call('POST', '/v1/driver/lost/' + lo.j.item.id, { answer: 'found' }, D1)).s === 404);
  check('lost item: "returned" before "found" is refused', (await call('POST', '/v1/driver/lost/' + lo.j.item.id, { answer: 'returned' }, D7)).j.error?.code === 'not_found_yet');
  const lFound = await call('POST', '/v1/driver/lost/' + lo.j.item.id, { answer: 'found', note: 'orqa o‘rindiqda' }, D7);
  check('lost item: the driver answers "found" and gets the passenger\'s phone to give it back', lFound.j.ok && lFound.j.passenger?.phone === '998907000001', lFound.j);
  const lChat = (await admin('GET', 'support-chats/' + lo.j.item.chat_id)).j;
  check("lost item: the driver's answer is in the chat, the operator sees the ride and the driver", lChat.messages.some((m) => m.role === 'system' && m.text.includes('topdi') && m.text.includes('orqa')) && lChat.lost?.driver_answer === 'found' && lChat.lost.driver_phone, lChat.lost);
  const lCard = (await call('GET', '/v1/driver/lost', undefined, D7)).j.items.find((x) => x.id === lo.j.item.id);
  check("lost item: found: it stays on the driver's card, with the passenger's phone to call", lCard?.found === true && lCard.passenger?.phone === '998907000001', lCard);
  check('lost item: the passenger reads it in the chat', (await call('GET', '/v1/assistant/chat/' + lo.j.item.chat_id, undefined, P7)).j.messages.some((m) => m.text.includes('topdi')));
  check('lost item: the driver gave it back: "returned" closes it', (await call('POST', '/v1/driver/lost/' + lo.j.item.id, { answer: 'returned' }, D7)).j.ok);
  check("lost item: returned: off the driver's card, the passenger's phone with it", !(await call('GET', '/v1/driver/lost', undefined, D7)).j.items.some((x) => x.id === lo.j.item.id));
  check('lost item: the passenger reads that it was returned', (await call('GET', '/v1/assistant/chat/' + lo.j.item.chat_id, undefined, P7)).j.messages.some((m) => m.text.includes('qaytardi')));
  check('lost item: the admin answers', (await admin('PUT', `lost-items/${lo.j.item.id}`, { status: 'found', reply: 'Haydovchida, 998911000007' })).s === 200);
  const ib2 = await call('GET', '/v1/inbox', undefined, P7);
  check('lost item: the answer reaches the inbox', ib2.j.items.some((x) => x.kind === 'lost' && x.body.includes('Haydovchida')), ib2.j.items);
  check('lost item: its status shows', (await call('GET', '/v1/lost-items', undefined, P7)).j.items[0].status === 'found');
  await sql(`UPDATE bookings SET finished_at = ${Math.floor(Date.now() / 1000) - 8 * 86400} WHERE id = ${BP}`);
  check('lost item: a trip over 7 days old -> 400', (await call('POST', '/v1/lost-items', { booking_id: BP, text: 'Eski safar' }, P7)).j.error?.code === 'too_old');
  // the passenger's own data
  const dp = await call('PUT', '/v1/me/data/places', { value: [{ name: 'Uy', lat: 41.3, lng: 69.2 }] }, P7);
  check('own data: saved', dp.s === 200 && (await call('GET', '/v1/me/data', undefined, P7)).j.data.places.value[0].name === 'Uy');
  check('own data: an unknown key -> 400', (await call('PUT', '/v1/me/data/whatever', { value: 1 }, P7)).s === 400);
  const ctPut = await call('PUT', '/v1/me/data/contacts', { value: [null, 5, 'x', [1], { n: 123, p: 998901234567 }, { n: '  Ona ', r: { x: 1 }, p: ' +998 90 700 00 11 ' }, { n: 'Ismsiz' }, { p: '+998907000012' }] }, P7);
  const ctv = (await call('GET', '/v1/me/data', undefined, P7)).j.data.contacts.value;
  check('own data: contacts are cleaned (no null, no stray values, a name and a phone each, strings)', ctPut.s === 200 && JSON.stringify(ctv) === JSON.stringify([{ n: '123', r: '', p: '998901234567' }, { n: 'Ona', r: '', p: '+998 90 700 00 11' }]), ctv);
  check('own data: contacts that are not a list -> 400', (await call('PUT', '/v1/me/data/contacts', { value: { n: 'Ona' } }, P7)).s === 400 && (await call('PUT', '/v1/me/data/contacts', { value: null }, P7)).s === 400);
  check('own data: two contacts at most', (await call('PUT', '/v1/me/data/contacts', { value: Array.from({ length: 15 }, (_, i) => ({ n: 'K' + i, r: '', p: '90700' + String(i).padStart(4, '0') })) }, P7)).s === 200
    && (await call('GET', '/v1/me/data', undefined, P7)).j.data.contacts.value.length === 2);
  await call('PUT', '/v1/me/data/contacts', { value: [] }, P7);
  // pictures
  const bytes = Buffer.alloc(300, 7);
  const up = await fetch(BASE + '/v1/driver/photo/face', { method: 'PUT', headers: { 'Content-Type': 'image/png', Authorization: 'Bearer ' + D7 }, body: bytes });
  const upj = await up.json();
  check('picture: the driver sends his face', up.status === 200 && upj.url.startsWith('/photo/'), upj);
  const got = await fetch(BASE + upj.url);
  check('picture: it can be fetched', got.status === 200 && got.headers.get('content-type') === 'image/png' && (await got.arrayBuffer()).byteLength === 300);
  check('picture: a text file is refused', (await fetch(BASE + '/v1/driver/photo/car', { method: 'PUT', headers: { 'Content-Type': 'text/plain', Authorization: 'Bearer ' + D7 }, body: 'hello' })).status === 400);
  check('picture: the passenger sees the driver\'s face address', (await call('GET', `/v1/bookings/${BP}`, undefined, P7)).j.booking.driver.photos.face === upj.url);
  check('picture: the driver profile has it', (await call('GET', '/v1/driver/me', undefined, D7)).j.driver.photos.face === upj.url);
  // scheduled rides
  const nowS = Math.floor(Date.now() / 1000);
  check('scheduled: too soon -> 400', (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', scheduled_at: nowS + 60 }, P7)).s === 400);
  check('scheduled: without a destination -> 400', (await call('POST', '/v1/bookings', { from: FROM, car_model_id: 'go', scheduled_at: nowS + 7200 }, P7)).s === 400);
  const s1 = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', scheduled_at: nowS + 86400 }, P7);
  check('scheduled: booked for tomorrow, no booking yet', s1.s === 201 && s1.j.scheduled.status === 'PENDING' && s1.j.scheduled.estimate_fare > 0, s1.j);
  check('scheduled: listed', (await call('GET', '/v1/scheduled', undefined, P7)).j.scheduled.length === 1);
  check('scheduled: tomorrow is not released today', (await call('GET', '/v1/bookings/active', undefined, P7)).j.booking === null);
  const timer = async (kind, id, plan) => (await (await fetch(BASE + '/internal/timer', { method: 'POST', headers: { 'X-Internal': 'dev-internal-key', 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, id, ...(plan ? { plan: true } : {}) }) })).json()).at;
  const schAt = await timer('sch', s1.j.scheduled.id, true);
  check('scheduled: its timer in taxi-live is set for the release (the time less the lead)', Math.abs(schAt - (nowS + 86400 - 900)) <= 5, { schAt });
  check('scheduled: a timer going off early releases nothing and waits on', Math.abs((await timer('sch', s1.j.scheduled.id)) - schAt) <= 5 && (await call('GET', '/v1/bookings/active', undefined, P7)).j.booking === null);
  check('scheduled: cancelled', (await call('POST', `/v1/scheduled/${s1.j.scheduled.id}/cancel`, {}, P7)).s === 200 && (await call('GET', '/v1/scheduled', undefined, P7)).j.scheduled.length === 0);
  check('scheduled: a cancelled ride’s timer stops', (await timer('sch', s1.j.scheduled.id)) === null);
  const s2 = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', scheduled_at: nowS + 1200 }, P7);
  await admin('PUT', 'settings', { schedule_lead_s: 3600 });   // a ride 20 minutes away is due now
  const act7 = await call('GET', '/v1/bookings/active', undefined, P7);
  check('scheduled: when due it becomes a booking that searches', act7.j.booking?.status === 'SEARCHING', act7.j);
  check('scheduled: costs 20% more and its waiting is 2 500 a minute', act7.j.booking?.wait?.per_min === 2500 && act7.j.booking.estimate.fare === s2.j.scheduled.estimate_fare, [act7.j.booking?.wait, act7.j.booking?.estimate, s2.j.scheduled.estimate_fare]);
  const sl = await call('GET', '/v1/scheduled', undefined, P7);
  check('scheduled: a released ride’s timer stops', (await timer('sch', s2.j.scheduled.id)) === null);
  check('scheduled: and is marked released with its booking', sl.j.scheduled[0].status === 'RELEASED' && sl.j.scheduled[0].booking_id === act7.j.booking.id, sl.j);
  check('scheduled: the passenger hears of it', (await call('GET', '/v1/inbox', undefined, P7)).j.items.some((x) => x.title.includes('haydovchi qidirilmoqda')));
  await call('POST', `/v1/bookings/${act7.j.booking.id}/cancel`, {}, P7);
  await admin('PUT', 'settings', { schedule_lead_s: 900 });
  // admin: promos
  check('admin: new promo', (await admin('POST', 'promos', { code: 'summer5', title: '5000 so‘m', amount_off: 5000, min_fare: 10000 })).s === 201);
  check('admin: a promo needs a discount', (await admin('POST', 'promos', { code: 'ZERO' })).s === 400);
  check('admin: the promo below its minimum fare -> 400', (await call('POST', '/v1/promo/check', { code: 'SUMMER5', fare: 8000 }, P7)).s === 400);
  check('admin: the promo works above it', (await call('POST', '/v1/promo/check', { code: 'SUMMER5', fare: 12000 }, P7)).j.discount === 5000);
  await admin('PUT', 'promos/SUMMER5', { title: 'off', amount_off: 5000, enabled: 0 });
  check('admin: a switched-off promo is refused', (await call('POST', '/v1/promo/check', { code: 'SUMMER5', fare: 12000 }, P7)).s === 400);
  check('admin: the state lists promos and lost items', ((await admin('GET', 'state')).j.promos.length >= 2) && (await admin('GET', 'state')).j.lost_items.length === 1);

  console.log('money: driver balance, passenger wallet, registering, the balance limit');
  // the promo trip BP: a cash trip - the driver owes the commission, the platform makes up the discount
  const trip = (await call('GET', `/v1/bookings/${BP}`, undefined, P7)).j.booking;
  const bal0 = await call('GET', '/v1/driver/balance', undefined, D7);
  const comm = Math.round(trip.fare * 0.1);
  check('driver balance: discount made up, commission taken (10% and 10% cancel out here)', bal0.s === 200 && bal0.j.balance === trip.promo.discount - comm, [bal0.j, trip.fare, trip.promo]);
  // a trip by card: no balance is needed or taken; when it ends the passenger owes it and pays on Click's page
  check('wallet: holds no money', (await call('GET', '/v1/wallet', undefined, P7)).j.balance === 0);
  // Milliy Pass: only members collect laym
  check('pass: without Milliy Pass the cash trips gave no laym', (await call('GET', '/v1/laym', undefined, P7)).j.balance === 0);
  check('pass: not a member', (await call('GET', '/v1/pass', undefined, P7)).j.active === false);
  const gp = await admin('POST', 'balance', { account: 'pass', phone: '998907000001', amount: 30 });
  check('pass: the admin gives 30 days', gp.s === 200 && gp.j.pass_until > Date.now() / 1000 + 29 * 86400, gp.j);
  const pmv = (await call('GET', '/v1/pass', undefined, P7)).j;
  check('pass: a member now, with the price and days', pmv.active === true && pmv.price === 29000 && pmv.days === 30 && pmv.laym_pct === 10, pmv);
  const bw = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', payment_method: 'WALLET' }, P7);
  const BW = bw.j.booking?.id;
  check('card: an order by card needs no balance', bw.s === 201 && bw.j.booking.payment === 'WALLET', bw.j);
  await call('GET', '/v1/driver/offer', undefined, D7);
  await call('POST', `/v1/driver/bookings/${BW}/accept`, {}, D7);
  await call('POST', `/v1/driver/bookings/${BW}/arrived`, {}, D7);
  await call('POST', `/v1/driver/bookings/${BW}/start`, {}, D7);
  const fw = await call('POST', `/v1/driver/bookings/${BW}/finish`, {}, D7);
  const wf = fw.j.booking.fare;
  check('card: the finished trip is owed', (await call('GET', `/v1/bookings/${BW}`, undefined, P7)).j.booking.due === wf);
  check('card: /v1/me shows the unpaid trip', (await call('GET', '/v1/me', undefined, P7)).j.unpaid?.id === BW);
  const nb = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', payment_method: 'CASH' }, P7);
  check('card: no new order until it is paid', nb.s === 402 && nb.j.error?.code === 'unpaid_trip' && nb.j.error.booking_id === BW && nb.j.error.due === wf, nb.j);
  const tpay = await call('POST', `/v1/bookings/${BW}/pay`, {}, P7);
  check('card: the link to pay it', tpay.s === 201 && tpay.j.amount === wf && tpay.j.url.includes('transaction_param=mt' + tpay.j.id), tpay.j);
  check('card: asking again gives the same payment', (await call('POST', `/v1/bookings/${BW}/pay`, {}, P7)).j.id === tpay.j.id);
  check('card: not paid yet', (await call('GET', '/v1/payments/' + tpay.j.id, undefined, P7)).j.status === 'new');
  await fetch(BASE + '/click/dev/' + tpay.j.id, { method: 'POST' });
  check('card: paid on Click: nothing owed', (await call('GET', '/v1/payments/' + tpay.j.id, undefined, P7)).j.status === 'paid' && (await call('GET', `/v1/bookings/${BW}`, undefined, P7)).j.booking.due === 0 && (await call('GET', '/v1/me', undefined, P7)).j.unpaid === null);
  check('card: a paid trip cannot be paid again', (await call('POST', `/v1/bookings/${BW}/pay`, {}, P7)).j.error?.code === 'paid');
  check('card: the wallet still holds no money', (await call('GET', '/v1/wallet', undefined, P7)).j.balance === 0);
  const bal1 = await call('GET', '/v1/driver/balance', undefined, D7);
  check('driver balance: a wallet trip adds the fare less the commission', bal1.j.balance === bal0.j.balance + wf - Math.round(wf * 0.1), [bal1.j, bal0.j.balance, wf]);
  // the balance limit
  await admin('PUT', 'settings', { min_balance: 0 });
  await admin('POST', 'balance', { account: 'driver', user_id: c7.j.user_id, amount: -(bal1.j.balance + 1), note: 'Yechib olish' });
  await call('POST', '/v1/driver/status', { online: false }, D7);
  check('balance limit: below the minimum the driver cannot go online', (await call('POST', '/v1/driver/status', { online: true }, D7)).j.error?.code === 'low_balance');
  await admin('POST', 'balance', { account: 'driver', user_id: c7.j.user_id, amount: 5000, note: 'To‘ldirish' });
  check('balance limit: after topping up he can', (await call('POST', '/v1/driver/status', { online: true }, D7)).s === 200);
  await admin('PUT', 'settings', { min_balance: -30000 });
  check('settings: min_balance must not be above zero', (await admin('PUT', 'settings', { min_balance: 5 })).s === 400);
  check('balance: a zero amount is refused', (await admin('POST', 'balance', { account: 'driver', user_id: c7.j.user_id, amount: 0 })).s === 400);
  // laym: the wallet trip BW (paid "by card") gave back 10% of what was paid
  const ly1 = await call('GET', '/v1/laym', undefined, P7);
  const lyEarned1 = Math.floor((wf * 10) / 100);
  check('laym: a trip of a member gives back 10% as laym', ly1.j.balance === lyEarned1 && ly1.j.pct === 10 && ly1.j.max_pct === 99 && ly1.j.entries[0].kind === 'earn', [ly1.j, wf]);
  check('laym: the balance is on /v1/me and in the config', (await call('GET', '/v1/me', undefined, P7)).j.laym === lyEarned1 && (await call('GET', '/v1/config')).j.laym.pct === 10);
  // a cash order can use laym too (the driver takes less cash, the platform makes it up): checked with the card order below, the rule is the same
  const lyB = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', payment_method: 'WALLET', use_laym: true }, P7);
  const LYB = lyB.j.booking?.id;
  const lyEst = lyB.j.booking?.estimate.fare;
  check('laym: a card order uses it; the estimate shows what it takes', lyB.s === 201 && lyB.j.booking.laym.use === true && lyB.j.booking.laym.used === Math.min(lyEarned1, Math.floor(lyEst * 0.99)) && lyB.j.booking.to_pay === lyEst - lyB.j.booking.laym.used, lyB.j);
  const lyDrv0 = (await call('GET', '/v1/driver/balance', undefined, D7)).j.balance;
  await call('GET', '/v1/driver/offer', undefined, D7);
  await call('POST', `/v1/driver/bookings/${LYB}/accept`, {}, D7);
  await call('POST', `/v1/driver/bookings/${LYB}/arrived`, {}, D7);
  await call('POST', `/v1/driver/bookings/${LYB}/start`, {}, D7);
  const lyF = await call('POST', `/v1/driver/bookings/${LYB}/finish`, {}, D7);
  const lyFare = lyF.j.booking?.fare;
  const lyUsed = Math.min(lyEarned1, Math.floor((lyFare * 99) / 100));
  const lyEarned2 = Math.floor(((lyFare - lyUsed) * 10) / 100);
  const ly2 = await call('GET', '/v1/laym', undefined, P7);
  check('laym: used on the trip and given back on the rest', ly2.j.balance === lyEarned1 - lyUsed + lyEarned2 && ly2.j.entries.some((e) => e.kind === 'spend' && e.amount === -lyUsed), [ly2.j, lyFare, lyUsed]);
  check('laym: only the rest is owed', (await call('GET', `/v1/bookings/${LYB}`, undefined, P7)).j.booking.due === lyFare - lyUsed);
  await fetch(BASE + '/click/dev/' + (await call('POST', `/v1/bookings/${LYB}/pay`, {}, P7)).j.id, { method: 'POST' });
  const lyTrip = (await call('GET', `/v1/bookings/${LYB}`, undefined, P7)).j.booking;
  check('laym: the passenger sees what it paid and what came back', lyTrip.laym.used === lyUsed && lyTrip.laym.earned === lyEarned2 && lyTrip.to_pay === lyFare - lyUsed, lyTrip.laym);
  check('laym: the driver gets the whole fare less the commission (the platform makes laym up)', (await call('GET', '/v1/driver/balance', undefined, D7)).j.balance === lyDrv0 + lyFare - Math.round(lyFare * 0.1));
  check('laym: the admin gives laym by phone', (await admin('POST', 'balance', { account: 'laym', phone: '998907000001', amount: 5000 })).j.laym === ly2.j.balance + 5000);
  // laym on a cash trip: the driver takes less cash, the platform makes the laym up to his balance
  const lyCash0 = (await call('GET', '/v1/laym', undefined, P7)).j.balance;
  const lcB = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', payment_method: 'CASH', use_laym: true }, P7);
  check('laym cash: a cash order can use it', lcB.s === 201 && lcB.j.booking.laym.use === true, lcB.j);
  const LCB = lcB.j.booking?.id;
  const lcDrv0 = (await call('GET', '/v1/driver/balance', undefined, D7)).j.balance;
  await call('GET', '/v1/driver/offer', undefined, D7);
  await call('POST', `/v1/driver/bookings/${LCB}/accept`, {}, D7);
  await call('POST', `/v1/driver/bookings/${LCB}/arrived`, {}, D7);
  await call('POST', `/v1/driver/bookings/${LCB}/start`, {}, D7);
  const lcF = (await call('POST', `/v1/driver/bookings/${LCB}/finish`, {}, D7)).j.booking;
  const lcUsed = Math.min(lyCash0, Math.floor((lcF.fare * 99) / 100));
  check('laym cash: the driver collects only the rest in cash', lcF.to_pay === lcF.fare - lcUsed && lcUsed > 0, [lcF.fare, lcF.to_pay, lcUsed]);
  check('laym cash: the platform makes the laym up to the driver', (await call('GET', '/v1/driver/balance', undefined, D7)).j.balance === lcDrv0 + lcUsed - Math.round(lcF.fare * 0.1));
  check('laym cash: nothing is owed by card', (await call('GET', `/v1/bookings/${LCB}`, undefined, P7)).j.booking.due === 0);
  check('laym: settings take a percentage and the welcome gift', (await admin('PUT', 'settings', { laym_pct: 0, laym_welcome: 7000 })).s === 200);
  const lyNew = await login('998907000077');
  check('laym: a new passenger gets the welcome laym', (await call('GET', '/v1/laym', undefined, lyNew)).j.balance === 7000);
  const pb = await call('POST', '/v1/pass/buy', {}, lyNew);
  check('pass: buying it is a Click payment of the price', pb.s === 201 && pb.j.amount === 29000 && pb.j.url.includes('transaction_param=mt' + pb.j.id), pb.j);
  check('pass: not a member before Click has the money', (await call('GET', '/v1/pass', undefined, lyNew)).j.active === false);
  await fetch(BASE + '/click/dev/' + pb.j.id, { method: 'POST' });
  const pv2 = (await call('GET', '/v1/pass', undefined, lyNew)).j;
  check('pass: paid: a member for 30 days', pv2.active === true && pv2.until > Date.now() / 1000 + 29 * 86400 && pv2.until < Date.now() / 1000 + 31 * 86400, pv2);
  const pb2 = await call('POST', '/v1/pass/buy', {}, lyNew);
  await fetch(BASE + '/click/dev/' + pb2.j.id, { method: 'POST' });
  check('pass: paying again adds 30 days on top', (await call('GET', '/v1/pass', undefined, lyNew)).j.until === pv2.until + 30 * 86400);
  const py = await call('POST', '/v1/pass/buy', { plan: 'year' }, lyNew);
  check('pass: the year plan costs 279 000', py.s === 201 && py.j.amount === 279000, py.j);
  await fetch(BASE + '/click/dev/' + py.j.id, { method: 'POST' });
  const pv3 = (await call('GET', '/v1/pass', undefined, lyNew)).j;
  check('pass: the year adds 365 days, and both plans are listed', pv3.until === pv2.until + 30 * 86400 + 365 * 86400 && pv3.plans.length === 2 && pv3.plans[1].price === 279000 && pv3.wait_now_min === 5, pv3);
  // trusted contacts: a member's trip that starts sends them an SMS with the live link (auto-share on); SOS sends it to them at once
  const waitSms = async (n) => { for (let i = 0; i < 30 && eskiz.sent.length < n; i++) await new Promise((r) => setTimeout(r, 100)); };
  await call('PUT', '/v1/me/data/contacts', { value: [{ n: 'Ona', r: 'Contact', p: '+998 90 700 00 11' }, { n: 'Aka', r: 'Contact', p: '907000012' }, { n: 'Xato', r: 'Contact', p: '12' }, { n: 'Opa', r: 'Contact', p: '+998907000013' }, { n: 'Uka', r: 'Contact', p: '+998907000014' }] }, P7);
  await call('PUT', '/v1/me/data/prefs', { value: { prefs: { live: true } } }, P7);
  const tcB = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', payment_method: 'CASH' }, P7)).j.booking.id;
  await call('GET', '/v1/driver/offer', undefined, D7);
  await call('POST', `/v1/driver/bookings/${tcB}/accept`, {}, D7);
  await call('POST', `/v1/driver/bookings/${tcB}/arrived`, {}, D7);
  const sms0 = eskiz.sent.length;
  check('contacts: the trip starts', (await call('POST', `/v1/driver/bookings/${tcB}/start`, {}, D7)).s === 200);
  await waitSms(sms0 + 2);
  const tcSms = eskiz.sent.slice(sms0);
  check('contacts: the two contacts get an SMS with the live link (more are not kept)', tcSms.length === 2 && tcSms.map((x) => x.to).join() === '998907000011,998907000012' && /taksida yo'lga chiqdi\. .*Kuzatish: http:\/\/127\.0\.0\.1:\d+\/t\/[0-9a-f]{32}$/.test(tcSms[0].text), tcSms);
  const tcTk = tcSms[0]?.text.match(/\/t\/([0-9a-f]{32})/)?.[1];
  check('contacts: the link shows the trip', (await call('GET', '/t/' + tcTk + '/data')).j.status === 'IN_PROGRESS');
  // Share my trip: the chosen trusted contacts get the link by SMS (only numbers of his own list)
  check('share by SMS: a number not in his list -> 400', (await call('POST', `/v1/bookings/${tcB}/share-sms`, { phones: ['+998901112233'] }, P7)).j.error?.code === 'no_contacts');
  check('share by SMS: not somebody else’s trip (404)', (await call('POST', `/v1/bookings/${tcB}/share-sms`, { phones: ['+998907000011'] }, P1)).s === 404);
  const shs0 = eskiz.sent.length;
  const shs = await call('POST', `/v1/bookings/${tcB}/share-sms`, { phones: ['90 700 00 11', '+998901112233'] }, P7);
  await waitSms(shs0 + 1);
  check('share by SMS: only the chosen contact gets the live link', shs.s === 200 && shs.j.sent === 1 && eskiz.sent.length === shs0 + 1 && eskiz.sent.at(-1).to === '998907000011' && eskiz.sent.at(-1).text.includes('ulashdi') && eskiz.sent.at(-1).text.includes('/t/' + tcTk), shs.j);
  const shs2 = await call('POST', `/v1/bookings/${tcB}/share-sms`, { phones: ['+998907000012'] }, P7);
  check('share by SMS: again within two minutes sends nothing', shs2.j.sent === 0 && shs2.j.recent === true && eskiz.sent.length === shs0 + 1, shs2.j);
  const sos1 = await call('POST', `/v1/bookings/${tcB}/sos`, {}, P7);
  check('sos: every contact gets the SMS at once', sos1.s === 200 && sos1.j.sent === 2 && sos1.j.contacts === 2 && eskiz.sent.at(-1).text.includes("yordam so'radi!") && eskiz.sent.at(-1).text.includes('/t/' + tcTk), sos1.j);
  check('sos: the admin sees it among the reports', (await admin('GET', 'state')).j.reports?.some((r) => r.booking_id === tcB && r.text.startsWith('SOS')));
  const sos2 = await call('POST', `/v1/bookings/${tcB}/sos`, {}, P7);
  check('sos: again within two minutes sends nothing more', sos2.j.sent === 0 && sos2.j.recent === true, sos2.j);
  check('sos: only for an open trip of his own', (await call('POST', `/v1/bookings/${tcB}/sos`, {}, P1)).s === 404);
  await call('POST', `/v1/driver/bookings/${tcB}/finish`, {}, D7);
  check('sos: not after the trip', (await call('POST', `/v1/bookings/${tcB}/sos`, {}, P7)).j.error?.code === 'not_open');
  // auto-share off: nothing goes
  await call('PUT', '/v1/me/data/prefs', { value: { prefs: { live: false } } }, P7);
  const tcB2 = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', payment_method: 'CASH' }, P7)).j.booking.id;
  await call('GET', '/v1/driver/offer', undefined, D7);
  await call('POST', `/v1/driver/bookings/${tcB2}/accept`, {}, D7);
  await call('POST', `/v1/driver/bookings/${tcB2}/arrived`, {}, D7);
  const sms1 = eskiz.sent.length;
  await call('POST', `/v1/driver/bookings/${tcB2}/start`, {}, D7);
  await new Promise((r) => setTimeout(r, 800));
  check('contacts: with auto-share off no SMS goes', eskiz.sent.length === sms1);
  await call('POST', `/v1/driver/bookings/${tcB2}/finish`, {}, D7);
  await call('PUT', '/v1/me/data/contacts', { value: [] }, P7);
  // pricing like Yandex Go: the phone's Yandex route, the trip's minutes, a ride booked ahead
  const qBase = (await call('POST', '/v1/quote', { from: FROM, to: TO }, P7)).j;
  const yr = { distance_m: Math.round(qBase.distance_m * 1.1), duration_s: 900 };
  const qY = (await call('POST', '/v1/quote', { from: FROM, to: TO, route: yr }, P7)).j;
  check('pricing: a believable Yandex route from the phone is used', qY.route === 'yandex' && qY.distance_m === yr.distance_m && qY.duration_s === 900, qY);
  const qBad = (await call('POST', '/v1/quote', { from: FROM, to: TO, route: { distance_m: 100, duration_s: 60 } }, P7)).j;
  check('pricing: one shorter than the straight line is not (the server\'s own is)', qBad.route !== 'yandex' && qBad.distance_m === qBase.distance_m, qBad);
  const ql = (await admin('GET', 'quotes?phone=998907000001&limit=3')).j.quotes;
  check('quote log: each price asked is kept, newest first: the road the phone sent, the road used, the surge, the fares',
    ql?.length === 3 && ql[0].given_m === 100 && ql[0].source !== 'yandex' && ql[0].distance_m === qBase.distance_m && ql[1].given_m === yr.distance_m && ql[1].source === 'yandex'
    && ql[1].duration_s === 900 && ql[2].given_m === null && ql[1].fares.go === qY.options.find((o) => o.car.id === 'go').fare && ql[1].surge === qY.surge && ql[0].from_lat === FROM.lat, ql);
  await admin('PUT', 'settings', { quote_log: 0 });
  await call('POST', '/v1/quote', { from: FROM, to: TO }, P7);
  check('quote log: the setting turns it off', (await admin('GET', 'quotes?phone=998907000001&limit=5')).j.quotes.length === 3);
  await admin('PUT', 'settings', { quote_log: 1 });
  const goOf = (q) => q.options.find((o) => o.car.id === 'go').fare;
  const goNow = (await admin('GET', 'state')).j.car_models.find((m) => m.id === 'go');
  await admin('PUT', 'car-models/go', { ...goNow, per_min_drive: 200 });
  const qM = (await call('POST', '/v1/quote', { from: FROM, to: TO, route: yr }, P7)).j;
  check('pricing: 200 so\'m a minute adds 15 min x 200 = 3 000', goOf(qM) === goOf(qY) + 3000, [goOf(qM), goOf(qY)]);
  const qS = (await call('POST', '/v1/quote', { from: FROM, to: TO, route: yr, scheduled: true }, P7)).j;
  check('pricing: a ride booked ahead costs 20% more', Math.abs(goOf(qS) - goOf(qM) * 1.2) <= 500 && goOf(qS) > goOf(qM), [goOf(qS), goOf(qM)]);
  // Milliy Pass on an order: the price shown is the price, a longer free wait, cancelling is free
  const pb7 = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'go', payment_method: 'CASH', route: yr }, P7)).j.booking;
  check('pass order: the fare is the one quoted with the same route', pb7.estimate.fare === goOf(qM), [pb7.estimate.fare, goOf(qM)]);
  check('pass order: marked, 5 free minutes, waiting at 500 a minute', pb7.pass_member === true && pb7.wait.free_s === 300 && pb7.wait.per_min === 500, [pb7.pass_member, pb7.wait]);
  await call('GET', '/v1/driver/offer', undefined, D7);
  await call('POST', `/v1/driver/bookings/${pb7.id}/accept`, {}, D7);
  const arr7 = (await call('POST', `/v1/driver/bookings/${pb7.id}/arrived`, {}, D7)).j.booking;
  check('pass order: the driver sees the same waiting rules', arr7.wait.free_s === 300 && arr7.wait.per_min === 500, arr7.wait);
  check('pass order: no cancel fee even with the driver there', (await call('GET', `/v1/bookings/${pb7.id}`, undefined, P7)).j.booking.cancel_fee_now === 0);
  await call('POST', `/v1/bookings/${pb7.id}/cancel`, {}, P7);
  check('pass order: cancelled for free', (await call('GET', `/v1/bookings/${pb7.id}`, undefined, P7)).j.booking.cancel_fee === 0);
  await admin('PUT', 'car-models/go', { ...goNow, per_min_drive: 0 });
  await admin('PUT', 'settings', { laym_pct: 10, laym_welcome: 0 });
  // a driver registers himself
  const rsx = await call('POST', '/v1/auth/otp/start', { phone: '998911000088' });
  check('register: without the flag an unknown number is still refused', (await call('POST', '/v1/auth/otp/verify', { phone: '998911000088', code: rsx.j.dev_code, role: 'driver' })).s === 403);
  const rv = await call('POST', '/v1/auth/otp/verify', { phone: '998911000088', code: rsx.j.dev_code, role: 'driver', register: true });
  check('register: with the flag he gets in, new', rv.s === 200 && rv.j.is_new === true, rv.j);
  const D8 = rv.j.token;
  const me8 = await call('GET', '/v1/driver/me', undefined, D8);
  check('register: not verified yet', me8.j.driver.verified === false && me8.j.driver.car_model_id === 'go');
  const pt = await call('PATCH', '/v1/driver/me', { name: 'Yangi Haydovchi', car_model_id: 'premier', plate: '01 z 555 zz', color: 'qora' }, D8);
  check('register: he sets his name, never his class or plate (the application and the admin do)', pt.s === 200 && pt.j.user.name === 'Yangi Haydovchi' && pt.j.driver.car_model_id === 'go' && pt.j.driver.plate === '', pt.j);
  check('register: he cannot work before the admin lets him', (await call('POST', '/v1/driver/status', { online: true }, D8)).j.error?.code === 'not_verified');
  await admin('PUT', `drivers/${me8.j.user.id}`, { verified: 1 });
  check('register: once verified he can go online', (await call('POST', '/v1/driver/status', { online: true }, D8)).s === 200);
  check('register: a verified driver cannot change his class himself', ((await call('PATCH', '/v1/driver/me', { car_model_id: 'premier' }, D8)).j.driver.car_model_id === 'go'));

  console.log('options, and a ride for another person');
  check('config: the options come with their texts', (await call('GET', '/v1/config')).j.order_options.some((o) => o.id === 'pets' && o.label.uz === 'Jonivor bilan'));
  const PO = await login('998909000005');
  await admin('POST', 'drivers', { phone: '998911000095', name: 'Haydovchi 95', car_model_id: 'premier', plate: '01G095', color: 'oq', verified: 1 });
  const DO = await login('998911000095', 'driver');
  await call('POST', '/v1/driver/status', { online: true }, DO);
  await call('POST', '/v1/driver/location', { lat: FROM.lat + 0.002, lng: FROM.lng }, DO);
  check('options: another person needs a name and a phone', (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'premier', for_other: { name: 'A', phone: '1' } }, PO)).j.error?.code === 'bad_other');
  const bo = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'premier', options: ['pets', 'wheelchair', 'nonsense', 'pets'], comment: 'Eshik oldida', for_other: { name: 'Sardor', phone: '+998 91 111 22 33' } }, PO);
  check('options: unknown ones are dropped, duplicates merged, the person is kept', bo.s === 201 && bo.j.booking.options.join() === 'pets,wheelchair' && bo.j.booking.other.name === 'Sardor', bo.j);
  const oo = await call('GET', '/v1/driver/offer', undefined, DO);
  check('options: the driver sees them, not the other phone yet', oo.j.offer?.options.includes('wheelchair') && oo.j.offer.other.phone === null && oo.j.offer.comment === 'Eshik oldida', oo.j);
  const ao = await call('POST', `/v1/driver/bookings/${bo.j.booking.id}/accept`, {}, DO);
  check('options: once accepted he has the phone to call', ao.j.booking.other.phone === '998911112233', ao.j);
  await call('POST', `/v1/bookings/${bo.j.booking.id}/cancel`, {}, PO);

  console.log('delivery and cargo');
  check('config: the classes have a category', (await call('GET', '/v1/config')).j.car_models.filter((m) => m.category === 'delivery').length === 2);
  const PD = await login('998909000001');
  const cd = await admin('POST', 'drivers', { phone: '998911000090', name: 'Kuryer', car_model_id: 'courier_moto', plate: '01M090', color: 'qizil', verified: 1 });
  const DD = await login('998911000090', 'driver');
  await call('POST', '/v1/driver/status', { online: true }, DD);
  await call('POST', '/v1/driver/location', { lat: FROM.lat + 0.002, lng: FROM.lng }, DD);
  const qd = await call('POST', '/v1/quote', { from: FROM, to: TO }, PD);
  check('delivery: the quote lists the courier class with a driver near', qd.j.options.find((o) => o.car.id === 'courier_moto')?.drivers_nearby === 1, qd.j.options);
  check('delivery: without a destination -> 400', (await call('POST', '/v1/bookings', { from: FROM, car_model_id: 'courier_moto', parcel: { recipient_name: 'Ali', recipient_phone: '998901234567' } }, PD)).j.error?.code === 'parcel_needs_to');
  check('delivery: a bad recipient number -> 400', (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'courier_moto', parcel: { recipient_name: 'Ali', recipient_phone: '123' } }, PD)).j.error?.code === 'bad_recipient');
  const bd = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'courier_moto', parcel: { recipient_name: 'Vali Karimov', recipient_phone: '+998 90 123 45 67', size: 'medium', note: 'Hujjatlar' } }, PD);
  const BD = bd.j.booking?.id;
  check('delivery: ordered; the sender sees the parcel, and there is no code', bd.s === 201 && bd.j.booking.delivery_code === undefined && bd.j.booking.parcel.size === 'medium' && bd.j.booking.parcel.recipient.name === 'Vali Karimov', bd.j);
  const od = await call('GET', '/v1/driver/offer', undefined, DD);
  check('delivery: the courier offer shows the parcel, not the recipient phone', od.j.offer?.parcel?.recipient.phone === null && od.j.offer.delivery_code === undefined, od.j);
  check('delivery: a taxi driver is not offered it', (await call('GET', '/v1/driver/offer', undefined, D7)).j.offer === null);
  const ad = await call('POST', `/v1/driver/bookings/${BD}/accept`, {}, DD);
  check('delivery: once accepted the courier has the recipient phone', ad.j.booking.parcel.recipient.phone === '998901234567', ad.j);
  await call('POST', `/v1/driver/bookings/${BD}/arrived`, {}, DD);
  await call('POST', `/v1/driver/bookings/${BD}/start`, {}, DD);
  const fd = await call('POST', `/v1/driver/bookings/${BD}/finish`, {}, DD);
  check('delivery: the courier finishes it without any code', fd.s === 200 && fd.j.booking.status === 'COMPLETED', fd.j);
  // the app no longer asks who receives it: the order goes without, and the code is still made
  const bnp = await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'courier_moto' }, PD);
  check('delivery without the parcel form: ordered, no recipient, no code', bnp.s === 201 && bnp.j.booking.delivery_code === undefined && bnp.j.booking.parcel?.recipient === null, bnp.j);
  const onp = await call('GET', '/v1/driver/offer', undefined, DD);
  check('the courier sees it is a parcel', onp.j.offer?.id === bnp.j.booking.id && onp.j.offer.parcel?.recipient === null, onp.j);
  await call('POST', `/v1/bookings/${bnp.j.booking.id}/cancel`, {}, PD);

  console.log('wedding halls (vendors)');
  const PH = await login('998909000077');
  const hl = await call('GET', '/v1/halls', undefined, PH);
  check('halls: the listed halls come with their taken days, the premium one first', hl.s === 200 && hl.j.halls.length === 3 && hl.j.halls[0].top === true && Array.isArray(hl.j.halls[0].busy), hl.j);
  const H1 = hl.j.halls[0];
  const dayAt = (n) => new Date(Date.now() + 5 * 3600 * 1000 + n * 86400000).toISOString().slice(0, 10);
  check('halls: today cannot be booked', (await call('POST', '/v1/hall-bookings', { hall_id: H1.id, from: dayAt(0), guests: 100 }, PH)).j.error?.code === 'bad_days');
  check('halls: more guests than the hall holds -> 400', (await call('POST', '/v1/hall-bookings', { hall_id: H1.id, from: dayAt(20), guests: 9999 }, PH)).j.error?.code === 'bad_guests');
  const hb1 = await call('POST', '/v1/hall-bookings', { hall_id: H1.id, from: dayAt(20), to: dayAt(22), guests: 300, note: 'Nikoh' }, PH);
  check('halls: booked for three days, pending', hb1.s === 201 && hb1.j.booking.status === 'pending' && hb1.j.booking.number.startsWith('H'), hb1.j);
  const hl2 = await call('GET', '/v1/halls', undefined, PH);
  check('halls: the held days are taken for everybody', [dayAt(20), dayAt(21), dayAt(22)].every((d) => hl2.j.halls.find((h) => h.id === H1.id).busy.includes(d)));
  const PH2 = await login('998909000078');
  check('halls: another passenger cannot book a taken day', (await call('POST', '/v1/hall-bookings', { hall_id: H1.id, from: dayAt(21), guests: 100 }, PH2)).j.error?.code === 'days_taken');
  check('halls: the passenger is told it was sent', (await call('GET', '/v1/inbox', undefined, PH)).j.items.some((x) => x.kind === 'hall'));
  const stv = await admin('GET', 'state');
  check('halls: the admin sees the booking to answer', stv.j.hall_bookings.some((x) => x.id === hb1.j.booking.id && x.status === 'pending') && stv.j.vendors.length === 3);
  check('halls: the admin confirms', (await admin('PUT', 'hall-bookings/' + hb1.j.booking.id, { status: 'confirmed' })).s === 200);
  check('halls: a confirmed booking cannot be answered twice', (await admin('PUT', 'hall-bookings/' + hb1.j.booking.id, { status: 'rejected' })).s === 409);
  check('halls: the passenger sees it confirmed and is told', (await call('GET', '/v1/hall-bookings', undefined, PH)).j.bookings[0].status === 'confirmed' && (await call('GET', '/v1/inbox', undefined, PH)).j.items.some((x) => x.title.includes('tasdiqlandi')));
  check('halls: the hall takes a day itself', (await admin('POST', 'vendor-busy', { vendor_id: H1.id, days: [dayAt(40)] })).s === 200 && (await call('GET', '/v1/halls', undefined, PH)).j.halls.find((h) => h.id === H1.id).busy.includes(dayAt(40)));
  check('halls: a day the hall took cannot be booked', (await call('POST', '/v1/hall-bookings', { hall_id: H1.id, from: dayAt(40), guests: 100 }, PH2)).j.error?.code === 'days_taken');
  const hb2 = await call('POST', '/v1/hall-bookings', { hall_id: hl2.j.halls[1].id, from: dayAt(30), guests: 100 }, PH);
  check('halls: a pending booking can be cancelled and frees the days', (await call('POST', '/v1/hall-bookings/' + hb2.j.booking.id + '/cancel', {}, PH)).s === 200 && !(await call('GET', '/v1/halls', undefined, PH)).j.halls.find((h) => h.id === hl2.j.halls[1].id).busy.includes(dayAt(30)));
  const vr = await admin('PUT', 'vendors/' + hl2.j.halls[2].id, { ...(await admin('GET', 'state')).j.vendors.find((v) => v.id === hl2.j.halls[2].id), sub_until: 1 });
  check('halls: a hall whose subscription ended is not listed', vr.s === 200 && (await call('GET', '/v1/halls', undefined, PH)).j.halls.length === 2);

  console.log('driver subscriptions (instead of a commission)');
  await admin('PUT', 'settings', { driver_subs: 1 });
  await admin('POST', 'drivers', { phone: '998911000099', name: 'Obunachi', car_model_id: 'premier', plate: '01S999SS', color: 'Oq', verified: 1 });
  const DS = await login('998911000099', 'driver');
  const sv0 = (await call('GET', '/v1/driver/sub', undefined, DS)).j;
  check('sub: a newly verified driver has 7 free days, counted by the server', sv0.on && sv0.active && sv0.seconds_left > 6.9 * 86400 && sv0.seconds_left <= 7 * 86400 && sv0.plans.map((x) => x.price).join() === '15000,80000,299900', sv0);
  check('sub: with it he goes online', (await call('POST', '/v1/driver/status', { online: true }, DS)).s === 200);
  await call('POST', '/v1/driver/status', { online: false }, DS);
  // a driver with no free days: no subscription, no work
  await admin('PUT', 'settings', { driver_trial_days: 0 });
  const nd2 = await admin('POST', 'drivers', { phone: '998911000098', name: 'Obunasiz', car_model_id: 'premier', plate: '01S998SS', color: 'Qora', verified: 1 });
  const DS2 = await login('998911000098', 'driver');
  check('sub: none -> cannot go online', (await call('GET', '/v1/driver/sub', undefined, DS2)).j.active === false && (await call('POST', '/v1/driver/status', { online: true }, DS2)).j.error?.code === 'no_sub');
  const sb = await call('POST', '/v1/driver/sub/buy', { plan: 'day' }, DS2);
  check('sub: a day costs 15 000 on Click', sb.s === 201 && sb.j.amount === 15000 && sb.j.url.includes('transaction_param=mt' + sb.j.id), sb.j);
  check('sub: a wrong plan is refused', (await call('POST', '/v1/driver/sub/buy', { plan: 'year' }, DS2)).j.error?.code === 'bad_plan');
  await fetch(BASE + '/click/dev/' + sb.j.id, { method: 'POST' });
  const sv1 = (await call('GET', '/v1/driver/sub', undefined, DS2)).j;
  check('sub: paid -> one day, and he goes online', (await call('GET', '/v1/driver/payments/' + sb.j.id, undefined, DS2)).j.status === 'paid' && sv1.active && sv1.seconds_left > 86000 && sv1.seconds_left <= 86400 && (await call('POST', '/v1/driver/status', { online: true }, DS2)).s === 200, sv1);
  const swb = await call('POST', '/v1/driver/sub/buy', { plan: 'week' }, DS2);
  await fetch(BASE + '/click/dev/' + swb.j.id, { method: 'POST' });
  const sw = await call('GET', '/v1/driver/sub', undefined, DS2);
  check('sub: a week bought while the day runs is added on top', swb.j.amount === 80000 && sw.j.seconds_left > 8 * 86400 - 400 && sw.j.seconds_left <= 8 * 86400, sw.j);
  check('sub: there is no paying from the balance (Lime and promo are for passengers)', (await call('POST', '/v1/driver/sub/balance', { plan: 'month' }, DS2)).s === 404);
  const gift = await admin('POST', 'balance', { account: 'driver', user_id: nd2.j.user_id, days: 3 });
  check('sub: the admin gives days', gift.s === 200 && gift.j.sub_until - sw.j.until === 3 * 86400, [gift.j, sw.j.until]);
  // a trip: no commission
  await call('POST', '/v1/driver/location', { lat: FROM.lat + 0.001, lng: FROM.lng }, DS2);
  const PS = await login('998907000055');
  const sbk = (await call('POST', '/v1/bookings', { from: FROM, to: TO, car_model_id: 'premier', payment_method: 'CASH' }, PS)).j.booking;
  check('sub: the subscribed driver is offered it', (await call('GET', '/v1/driver/offer', undefined, DS2)).j.offer?.id === sbk.id);
  await call('POST', `/v1/driver/bookings/${sbk.id}/accept`, {}, DS2);
  await call('POST', `/v1/driver/bookings/${sbk.id}/arrived`, {}, DS2);
  await call('POST', `/v1/driver/bookings/${sbk.id}/start`, {}, DS2);
  const sfin = (await call('POST', `/v1/driver/bookings/${sbk.id}/finish`, {}, DS2)).j.booking;
  check('sub: no commission on the trip, the balance stays', sfin.commission === 0 && (await call('GET', '/v1/driver/balance', undefined, DS2)).j.balance === 0, [sfin.commission]);
  await call('POST', '/v1/driver/status', { online: false }, DS2);
  await admin('PUT', 'settings', { driver_trial_days: 7, driver_subs: 0 });

  console.log('hall owners: their halls, pictures, days, bookings, wallet and Click');
  const pubHall = async (id) => (await call('GET', '/v1/halls', undefined, PH)).j.halls.find((h) => h.id === id);
  const OW = await login('998909100001', 'owner');
  const om = await call('GET', '/v1/owner/me', undefined, OW);
  check('owner: signs in with the phone, no halls yet, gets the price, trial, districts, services', om.s === 200 && om.j.halls.length === 0 && om.j.sub_price === 300000 && om.j.trial_days === 14 && om.j.regions.length === 14 && om.j.regions[0].places.includes('Chilonzor') && om.j.services.length === 9, om.j);
  check('owner: a passenger token cannot use the owner app', (await call('GET', '/v1/owner/me', undefined, PH)).s === 403);
  check('owner: an owner token cannot use the passenger app', (await call('GET', '/v1/me', undefined, OW)).s === 403);
  check('owner: a hall needs a region', (await call('POST', '/v1/owner/halls', { name: 'Oq saroy', district: 'Chilonzor', phone: '901234567', capacity: 300, price: 20000000 }, OW)).j.error?.code === 'bad_region');
  check('owner: the district must be of that region', (await call('POST', '/v1/owner/halls', { name: 'Oq saroy', region: 'Samarqand viloyati', district: 'Chilonzor', phone: '901234567', capacity: 300, price: 20000000 }, OW)).j.error?.code === 'bad_district');
  const oh1 = await call('POST', '/v1/owner/halls', { name: 'Oq saroy', region: 'Toshkent shahri', district: 'Chilonzor', address: 'Chilonzor 9', landmark: 'Metro yonida', phone: '901234567', capacity: 300, price: 20000000, hours: '10:00 – 23:00', about: 'Yangi zal', services: ['food', 'parking', 'Karnay-surnay', 'food', 'x'], lat: 41.28, lng: 69.21 }, OW);
  const OH = oh1.j.hall;
  // the admin checks a new place first (migration 0051)
  check('owner: a new hall waits for the admin: pending, not listed', OH.status === 'pending' && !(await pubHall(OH.id)));
  check('admin: sending it back needs a reason', (await admin('PUT', 'vendor-review/' + OH.id, { review: 'rejected' })).j.error?.code === 'need_note');
  await admin('PUT', 'vendor-review/' + OH.id, { review: 'rejected', note: 'Rasmlar kerak' });
  const ohRej = (await call('GET', '/v1/owner/me', undefined, OW)).j.halls?.find((h) => h.id === OH.id);
  check('owner: sent back, with the reason', ohRej?.status === 'rejected' && ohRej.review_note === 'Rasmlar kerak' && !(await pubHall(OH.id)), ohRej);
  await admin('PUT', 'vendor-review/' + OH.id, { review: 'approved' });
  check('owner: approved by the admin, listed with 14 free days', oh1.s === 201 && OH.sub_until > Date.now() / 1000 + 13 * 86400 && OH.sub_until < Date.now() / 1000 + 15 * 86400, oh1.j);
  check('owner: services are cleaned, the phone is normal', OH.services.join() === 'food,parking,Karnay-surnay' && OH.region === 'Toshkent shahri' && OH.phone === '998901234567', OH);
  const pub1 = await pubHall(OH.id);
  check('owner: passengers see the new hall with its details', !!pub1 && pub1.landmark === 'Metro yonida' && pub1.services.join() === 'food,parking,Karnay-surnay' && pub1.region === 'Toshkent shahri' && pub1.photos.length === 0, pub1);
  const upHallPhoto = (tok, id, bytes, type = 'image/png') => fetch(BASE + '/v1/owner/halls/' + id + '/photos', { method: 'POST', headers: { 'Content-Type': type, Authorization: 'Bearer ' + tok }, body: bytes }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));
  const img = Buffer.alloc(300, 7);
  const vph1 = await upHallPhoto(OW, OH.id, img);
  const vph2 = await upHallPhoto(OW, OH.id, Buffer.alloc(400, 9));
  check('owner: pictures are added', vph1.s === 201 && vph2.j.photos?.length === 2, vph2.j);
  check('owner: a picture must be an image', (await upHallPhoto(OW, OH.id, img, 'text/plain')).s === 400);
  const gotImg = await fetch(BASE + vph2.j.photos[1].url);
  check('owner: a picture is served', gotImg.ok && (await gotImg.arrayBuffer()).byteLength === 400);
  const ord = await call('POST', `/v1/owner/halls/${OH.id}/photos/order`, { ids: [vph2.j.photos[1].id, vph2.j.photos[0].id] }, OW);
  check('owner: the order of the pictures changes the cover', ord.j.photos?.[0].id === vph2.j.photos[1].id, ord.j);
  check('owner: a picture is deleted', (await call('DELETE', `/v1/owner/halls/${OH.id}/photos/${vph2.j.photos[0].id}`, undefined, OW)).j.photos?.length === 1);
  check('owner: passengers get the pictures', (await pubHall(OH.id)).photos.length === 1);
  const OW2 = await login('998909100002', 'owner');
  check('owner: another owner cannot change the hall or add pictures', (await call('PUT', '/v1/owner/halls/' + OH.id, { price: 1 }, OW2)).s === 404 && (await upHallPhoto(OW2, OH.id, img)).s === 404);
  const ed = await call('PUT', '/v1/owner/halls/' + OH.id, { price: 25000000 }, OW);
  check('owner: a change can name one field', ed.j.hall?.price === 25000000 && ed.j.hall.name === 'Oq saroy' && ed.j.hall.services.join() === 'food,parking,Karnay-surnay', ed.j);
  const bz = await call('POST', `/v1/owner/halls/${OH.id}/busy`, { days: [dayAt(50), dayAt(51)] }, OW);
  check('owner: takes days himself, passengers see them taken', bz.j.own?.includes(dayAt(50)) && (await pubHall(OH.id)).busy.includes(dayAt(51)), bz.j);
  check('owner: frees a day', !(await call('POST', `/v1/owner/halls/${OH.id}/busy`, { days: [dayAt(51)], on: false }, OW)).j.own.includes(dayAt(51)));
  const lvOW = await sock(OW);
  const ob1 = await call('POST', '/v1/hall-bookings', { hall_id: OH.id, from: dayAt(60), guests: 200, note: 'To‘y' }, PH);
  const hallNote = await lvOW.wait((m) => m.t === 'hall_new' && m.id === ob1.j.booking.id);
  check('owner: Milliy Biznes on the screen hears the new booking at once (live hub), with its number', hallNote?.number === ob1.j.booking.number, lvOW.got);
  lvOW.ws.close();
  const obl = await call('GET', '/v1/owner/bookings', undefined, OW);
  check('owner: sees the booking with the client phone', obl.j.bookings?.[0]?.id === ob1.j.booking.id && obl.j.bookings[0].client_phone === '998909000077' && obl.j.bookings[0].status === 'pending', obl.j);
  check('owner: the calendar shows the held day', (await call('GET', `/v1/owner/halls/${OH.id}/days`, undefined, OW)).j.booked.some((b) => b.from === dayAt(60) && b.status === 'pending'));
  check('owner: the hall counts the bookings waiting', (await call('GET', '/v1/owner/me', undefined, OW)).j.halls[0].pending === 1);
  check('owner: another owner cannot answer it', (await call('POST', `/v1/owner/bookings/${ob1.j.booking.id}/answer`, { status: 'confirmed' }, OW2)).s === 404);
  check('owner: confirms it, the passenger sees it confirmed', (await call('POST', `/v1/owner/bookings/${ob1.j.booking.id}/answer`, { status: 'confirmed' }, OW)).s === 200 && (await call('GET', '/v1/hall-bookings', undefined, PH)).j.bookings.find((b) => b.id === ob1.j.booking.id).status === 'confirmed');
  console.log('our own SMS gateway (src/smsgw.js): the phone with our SIM sends the texts; texts received are only kept');
  const G_gwUrl = (tok) => BASE.replace('http', 'ws') + '/v1/gateway' + (tok ? '?token=' + tok : '');
  check('gateway: needs its token', (await fetch(G_gwUrl('').replace('ws', 'http'))).status === 401 && (await fetch(G_gwUrl('nope').replace('ws', 'http'))).status === 401);
  await admin('PUT', 'settings', { sms_gateway: 1 });
  const G_gwOpen = async () => {
    const ws = new WebSocket(G_gwUrl('gw-secret'));
    const got = [];
    ws.onmessage = (e) => got.push(JSON.parse(e.data));
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    const wait = async (f, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { const m = got.find(f); if (m) return m; await sleep(100); } return null; };
    return { ws, got, wait };
  };
  const G_gw = await G_gwOpen();
  check('gateway: the phone connects and is greeted', !!(await G_gw.wait((m) => m.t === 'hello')));
  const G_gb1 = (await call('POST', '/v1/hall-bookings', { hall_id: OH.id, from: dayAt(62), guests: 150 }, PH)).j.booking;
  const G_n1 = 1000 + G_gb1.id;
  const G_gs1 = await G_gw.wait((m) => m.t === 'sms' && m.text.includes('H' + G_n1));
  const G_day = (d) => Number(d.slice(8, 10)) + '-' + ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][Number(d.slice(5, 7)) - 1];
  check('gateway: a new booking: the phone is told to text the hall, only to tell (no answering), the day and month written out',
    !!G_gs1 && G_gs1.to === '998901234567' && G_gs1.text === `Milliy: yangi bron H${G_n1}. Oq saroy, ${G_day(dayAt(62))}, 150 mehmon.`, G_gs1);
  G_gw.ws.send(JSON.stringify({ t: 'sent', id: G_gs1.id, ok: false, error: 'no signal' }));
  const gwAgain = await G_gw.wait((m) => m.t === 'sms' && m.id === G_gs1.id && m !== G_gs1);
  check('gateway: the phone could not send it: it is handed again', !!gwAgain, G_gw.got);
  G_gw.ws.send(JSON.stringify({ t: 'sent', id: G_gs1.id, ok: true }));
  const G_smsIs = async () => (await admin('GET', 'sms')).j;
  await sleep(300);
  check('gateway: sent: the admin sees it sent and the phone connected', (await G_smsIs()).out.find((r) => r.id === G_gs1.id)?.status === 'sent' && (await G_smsIs()).phone?.connected === true);
  const G_inSms = async (from, text) => { const k = G_gw.got.length; G_gw.ws.send(JSON.stringify({ t: 'in', from, text })); await sleep(600); return G_gw.got.slice(k).filter((m) => m.t === 'sms'); };
  const G_in1 = await G_inSms('+998909100001', 'Ha');
  const G_in2 = await G_inSms('+998909100001', `Milliy: yangi bron H${G_n1}. Oq saroy`);
  check('gateway: a text received (the owner\'s "Ha", or our own text coming back) is only kept: nothing answered, nothing texted back, the booking still waits',
    G_in1.length === 0 && G_in2.length === 0 && (await G_smsIs()).in[0].result === 'kept' && (await G_smsIs()).in[1].from_phone === '998909100001'
    && (await call('GET', '/v1/hall-bookings', undefined, PH)).j.bookings.find((b) => b.id === G_gb1.id).status === 'pending', [G_in1, G_in2]);
  const G_gb2 = (await call('POST', '/v1/hall-bookings', { hall_id: OH.id, from: dayAt(63), to: dayAt(64), guests: 100 }, PH)).j.booking;
  const G_gs2 = await G_gw.wait((m) => m.t === 'sms' && m.text.includes('H' + (1000 + G_gb2.id)));
  const G_rng = dayAt(63).slice(0, 7) === dayAt(64).slice(0, 7) ? Number(dayAt(63).slice(8, 10)) + '–' + G_day(dayAt(64)) : G_day(dayAt(63)) + ' – ' + G_day(dayAt(64));
  check('gateway: two days written as a range ("12–13-dekabr")', G_gs2?.text.includes(G_rng + ', 100 mehmon.'), G_gs2);
  for (const b of [G_gb1, G_gb2]) await call('POST', `/v1/hall-bookings/${b.id}/cancel`, {}, PH);
  const G_gw2 = await G_gwOpen();
  await sleep(300);
  check('gateway: a second phone connecting replaces the first', G_gw.ws.readyState === 3 && (await G_smsIs()).phone?.connected === true);
  const G_before = (await G_smsIs()).out.length;
  await admin('PUT', 'settings', { sms_hour_max: 1 });
  await call('POST', '/v1/auth/otp/start', { phone: '998905550077' });
  check('gateway: over the hour\'s limit a text is not sent (kept as failed: limit)', (await G_smsIs()).out[0].error === 'limit' && (await G_smsIs()).out.length === G_before + 1);
  await admin('PUT', 'settings', { sms_hour_max: 60, sms_gateway: 0 });
  G_gw2.ws.close();
  check('owner: a hidden hall is not listed', (await call('PUT', '/v1/owner/halls/' + OH.id, { enabled: false }, OW)).j.hall?.status === 'hidden' && !(await pubHall(OH.id)));
  check('owner: shown again', (await call('PUT', '/v1/owner/halls/' + OH.id, { enabled: true }, OW)).j.hall?.status === 'active' && !!(await pubHall(OH.id)));
  // the free days run out: with an empty wallet the hall is not listed; a Click top-up pays the subscription from the wallet
  // Milliy Biznes: the owner's one subscription (not the hall's) ends
  await admin('POST', 'balance', { account: 'biz', phone: '998909100001', until: 1 });
  const om2 = await call('GET', '/v1/owner/me', undefined, OW);
  check('owner: the trial ended and the wallet is empty: unpaid, not listed', om2.j.halls[0].status === 'unpaid' && !(await pubHall(OH.id)), om2.j.halls[0]);
  check('owner: too small a top-up -> 400', (await call('POST', '/v1/owner/topup', { amount: 10 }, OW)).s === 400);
  const tp = await call('POST', '/v1/owner/topup', { amount: 500000 }, OW);
  check('owner: a top-up hands back the Click page', tp.s === 201 && tp.j.url === 'https://my.click.uz/services/pay?service_id=111&merchant_id=222&amount=500000&transaction_param=mt' + tp.j.id, tp.j);
  const md5 = (x) => nodeCrypto.createHash('md5').update(x).digest('hex');
  const ckBase = { click_trans_id: '9001', service_id: '111', click_paydoc_id: '1', merchant_trans_id: String(tp.j.id), amount: '500000.00', error: '0', error_note: 'Success', sign_time: '2026-11-28 12:00:00' };
  const ck = async (step, extra) => {
    const f = { ...ckBase, action: step === 'prepare' ? '0' : '1', ...extra };
    if (!f.sign_string) f.sign_string = md5(f.click_trans_id + f.service_id + 'ck-secret' + f.merchant_trans_id + (step === 'complete' ? f.merchant_prepare_id : '') + f.amount + f.action + f.sign_time);
    const r = await fetch(BASE + '/click/' + step, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(f).toString() });
    return r.json();
  };
  check('click: a bad signature is refused', (await ck('prepare', { sign_string: 'x' })).error === -1);
  check('click: a wrong amount is refused', (await ck('prepare', { amount: '1000.00' })).error === -2);
  check('click: an unknown payment is refused', (await ck('prepare', { merchant_trans_id: '999999' })).error === -5);
  const cpr = await ck('prepare', {});
  check('click: prepare', cpr.error === 0 && cpr.merchant_prepare_id === tp.j.id, cpr);
  const ccp = await ck('complete', { merchant_prepare_id: String(tp.j.id) });
  check('click: complete', ccp.error === 0 && ccp.merchant_confirm_id === tp.j.id, ccp);
  check('click: paid twice -> -4', (await ck('complete', { merchant_prepare_id: String(tp.j.id) })).error === -4);
  const om3 = await call('GET', '/v1/owner/me', undefined, OW);
  check('owner: the wallet was topped up and the subscription taken from it for 30 days', om3.j.wallet === 200000 && om3.j.halls[0].status === 'active' && om3.j.halls[0].sub_until > Date.now() / 1000 + 29 * 86400, om3.j);
  const owl = await call('GET', '/v1/owner/wallet', undefined, OW);
  check('owner: the wallet lists the top-up and the subscription', owl.j.entries?.some((e) => e.kind === 'topup' && e.amount === 500000) && owl.j.entries.some((e) => e.kind === 'sub' && e.amount === -300000), owl.j);
  check('owner: the top-up shows paid', (await call('GET', '/v1/owner/topup/' + tp.j.id, undefined, OW)).j.status === 'paid');
  check('owner: the hall is listed again', !!(await pubHall(OH.id)));
  const tp2 = await call('POST', '/v1/owner/topup', { amount: 1000 }, OW);
  Object.assign(ckBase, { merchant_trans_id: String(tp2.j.id), amount: '1000.00', click_trans_id: '9002' });
  await ck('prepare', {});
  check('click: a payment Click failed is cancelled, no money', (await ck('complete', { merchant_prepare_id: String(tp2.j.id), error: '-5017' })).error === -9 && (await call('GET', '/v1/owner/me', undefined, OW)).j.wallet === 200000);
  const tp3 = await call('POST', '/v1/owner/topup', { amount: 5000 }, OW);
  const dvp = await fetch(BASE + '/click/dev/' + tp3.j.id, { method: 'POST' });
  check('click: the development page pays', dvp.ok && (await call('GET', '/v1/owner/me', undefined, OW)).j.wallet === 205000);
  const oh2 = await call('POST', '/v1/owner/halls', { name: 'Kichik zal', region: 'Samarqand viloyati', district: 'Urgut', phone: '901234567', capacity: 80, price: 5000000 }, OW);
  if (oh2.j.hall) await admin('PUT', 'vendor-review/' + oh2.j.hall.id, { review: 'approved' });
  check('owner: a hall with no bookings is deleted', oh2.s === 201 && (await call('DELETE', '/v1/owner/halls/' + oh2.j.hall.id, undefined, OW)).j.ok === true && (await call('GET', '/v1/owner/me', undefined, OW)).j.halls.length === 1);
  check('owner: a hall with bookings is only hidden', (await call('DELETE', '/v1/owner/halls/' + OH.id, undefined, OW)).j.hidden === true);

  console.log('studio: photo and video, wedding services');
  const om0 = (await call('GET', '/v1/owner/me', undefined, OW)).j;
  check('Milliy Biznes: one month for all his places, the price of the settings; the studio groups', om0.sub.price === 300000 && om0.sub.days === 30 && om0.sub.active && om0.studio_sub_price === om0.sub.price && om0.studio_cats.map((x) => x.id).join() === 'photo,wedding', om0.sub);
  const stBase = { section: 'studio', name: 'Lens Studio', region: 'Toshkent shahri', district: 'Yunusobod', phone: '901112244' };
  check('studio: needs its group and what it does', (await call('POST', '/v1/owner/halls', { ...stBase, category: 'photo', subcat: 'toastmaster', price_list: [{ name: 'Sessiya', price: 1 }] }, OW)).j.error?.code === 'bad_subcat');
  check('studio: needs a price list', (await call('POST', '/v1/owner/halls', { ...stBase, category: 'photo', subcat: 'photographer', price_list: [] }, OW)).j.error?.code === 'bad_prices');
  const stu1 = await call('POST', '/v1/owner/halls', { ...stBase, category: 'photo', subcat: 'photographer', about: 'To‘y va love story', price_list: [{ name: 'To‘y fotosessiyasi', price: 2000000 }, { name: 'Love story', price: 800000 }, { name: 'x', price: 5 }] }, OW);
  const ST = stu1.j.hall;
  await admin('PUT', 'vendor-review/' + ST.id, { review: 'approved' });
  check('studio: made with no capacity, its "from" price the cheapest, listed on the running month of the owner (no second trial)', stu1.s === 201 && ST.section === 'studio' && ST.capacity === 0 && ST.price === 800000 && ST.price_list.length === 2 && ST.status === 'pending' && ST.sub_until === om3.j.sub.until, ST);
  const sl1 = (await call('GET', '/v1/studios', undefined, P1)).j;
  check('studio: listed among the studios with its price list, not among the halls', sl1.studios.some((x) => x.id === ST.id && x.subcat === 'photographer' && x.price_list[1].name === 'Love story') && sl1.categories.length === 2 && !(await call('GET', '/v1/halls', undefined, P1)).j.halls.some((x) => x.id === ST.id));
  const sday = new Date(Date.now() + 5 * 3600 * 1000 + 3 * 86400000).toISOString().slice(0, 10);
  const sday2 = new Date(Date.now() + 5 * 3600 * 1000 + 4 * 86400000).toISOString().slice(0, 10);
  check('studio: booked for one day only', (await call('POST', '/v1/hall-bookings', { hall_id: ST.id, from: sday, to: sday2, item: 'Love story' }, P1)).j.error?.code === 'bad_days');
  check('studio: for one of its services', (await call('POST', '/v1/hall-bookings', { hall_id: ST.id, from: sday, item: 'Tort' }, P1)).j.error?.code === 'bad_item');
  const sb1 = await call('POST', '/v1/hall-bookings', { hall_id: ST.id, from: sday, item: 'Love story', note: 'Kechqurun' }, P1);
  check('studio: booked (no guests needed), numbered S…', sb1.s === 201 && sb1.j.booking.number.startsWith('S') && sb1.j.booking.item === 'Love story' && sb1.j.booking.section === 'studio' && sb1.j.booking.status === 'pending', sb1.j);
  check('studio: the day is taken now', (await call('GET', '/v1/studios', undefined, P1)).j.studios.find((x) => x.id === ST.id).busy.includes(sday));
  const ob = (await call('GET', '/v1/owner/bookings', undefined, OW)).j.bookings.find((x) => x.id === sb1.j.booking.id);
  check('studio: the owner sees the booking with the service', ob?.section === 'studio' && ob.item === 'Love story');
  check('studio: the owner confirms it', (await call('POST', `/v1/owner/bookings/${sb1.j.booking.id}/answer`, { status: 'confirmed' }, OW)).s === 200 && (await call('GET', '/v1/hall-bookings', undefined, P1)).j.bookings.find((x) => x.id === sb1.j.booking.id).status === 'confirmed');
  const stm = await call('POST', '/v1/owner/halls', { ...stBase, name: 'Multi Studio', category: 'photo', subcats: ['photographer', 'videographer'], price_list: [{ name: 'Sessiya', price: 500000 }] }, OW);
  if (stm.j.hall) await admin('PUT', 'vendor-review/' + stm.j.hall.id, { review: 'approved' });
  check('studio: several kinds of its group', stm.s === 201 && stm.j.hall.subcats.join() === 'photographer,videographer', stm.j);
  const vsp = await call('POST', '/v1/owner/sub/pay', {}, OW);
  check('Milliy Biznes: the month is paid on Click (our payments are mt<id>)', vsp.s === 201 && vsp.j.amount === 300000 && vsp.j.url.includes('transaction_param=mt' + vsp.j.id), vsp.j);
  const bzBefore = (await call('GET', '/v1/owner/me', undefined, OW)).j;
  await fetch(BASE + '/click/dev/' + vsp.j.id, { method: 'POST' });
  const bzAfter = (await call('GET', '/v1/owner/me', undefined, OW)).j;
  check('Milliy Biznes: paid: 30 days on top, for every place of his at once', bzAfter.sub.until === bzBefore.sub.until + 30 * 86400 && bzAfter.halls.filter((h) => h.status !== 'hidden').every((h) => h.sub_until === bzAfter.sub.until && h.status === 'active'), bzAfter.sub);
  const oldPay = await call('POST', `/v1/owner/halls/${ST.id}/pay`, {}, OW);
  check('an app not updated yet (pay for one place) pays the same month', oldPay.s === 201 && oldPay.j.amount === 300000, oldPay.j);
  check('Milliy Biznes: the price comes from the settings', (await admin('PUT', 'settings', { biz_sub_price: 150000 })).s === 200 && (await call('GET', '/v1/owner/me', undefined, OW)).j.sub.price === 150000);
  // many places on one month (there used to be at most 20)
  let many = 0;
  for (let i = 0; i < 22; i++) if ((await call('POST', '/v1/owner/halls', { ...stBase, name: 'Studio ' + i, category: 'photo', subcat: 'photographer', price_list: [{ name: 'Sessiya', price: 100000 }] }, OW)).s === 201) many++;
  check('Milliy Biznes: as many places as he likes (22 more on the same month)', many === 22, many);
  const walletBefore = (await call('GET', '/v1/owner/me', undefined, OW)).j.wallet;
  await admin('POST', 'balance', { account: 'biz', phone: '998909100001', until: 1 });
  const renewed = (await call('GET', '/v1/owner/me', undefined, OW)).j;
  const pubS = (await call('GET', '/v1/studios', undefined, P1)).j.studios;
  check('Milliy Biznes: the month ran out with money in the wallet: one month taken from it (not one for each place), all still listed', renewed.sub.active && renewed.wallet === walletBefore - 150000 && pubS.some((x) => x.id === ST.id), { wallet: renewed.wallet, walletBefore, sub: renewed.sub });
  check('the admin gives days back', (await admin('POST', 'balance', { account: 'biz', phone: '998909100001', amount: 5 })).j.biz_sub_until > Date.now() / 1000 + 4 * 86400 && (await call('GET', '/v1/studios', undefined, P1)).j.studios.some((x) => x.id === ST.id));
  void c7;

  console.log('prices that follow demand (pins)');
  // Beruniy: no driver of the test is there
  const B = { lat: 41.6910, lng: 60.7520, text: 'Beruniy' }, BT = { lat: 41.7100, lng: 60.7800, text: 'Beruniy bozor' };
  const RT = { distance_m: 5000, duration_s: 600 };
  const qB = (tok) => call('POST', '/v1/quote', { from: B, to: BT, route: RT }, tok);
  const PL = await login('998907000019');
  const plain = await qB(PL);
  check('demand pricing is off by default: coefficient 1', plain.s === 200 && plain.j.surge === 1, plain.j);
  check('a pin needs signing in', (await call('POST', '/v1/pin', B)).s === 401);
  await admin('PUT', 'settings', { surge_on: 1, surge_max: 2, surge_k: 0.4, pin_ttl_s: 600, surge_min_demand: 5, surge_prior: 2 });
  const U = [];
  for (let i = 0; i < 10; i++) U.push(await login('99890700000' + i));
  const q0 = await qB(U[0]);
  check('nobody waiting: coefficient 1 (asking made him a pin)', q0.j.surge === 1, q0.j);
  await call('POST', '/v1/pin', B, U[1]);
  await call('POST', '/v1/pin', B, U[2]);
  await call('POST', '/v1/pin', { ...B, lat: B.lat + 0.001 }, U[2]);   // the same person again: still one pin
  const dpin = await call('POST', '/v1/pin', B, D1);                    // a driver's own account is not demand
  check('pin saved, the coefficient comes back', dpin.s === 200 && typeof dpin.j.surge === 'number', dpin.j);
  const q3 = await qB(U[3]);
  check('a few people (3 others): at most a slight rise, never a jump', q3.j.surge >= 1 && q3.j.surge <= 1.2, q3.j);
  await call('POST', '/v1/pin', B, U[4]);
  await call('POST', '/v1/pin', B, U[5]);
  const q6 = await qB(U[6]);
  check('6 people waiting, no free driver: about x1.8', q6.j.surge >= 1.7 && q6.j.surge <= 1.9, q6.j);
  const cid = plain.j.options[0].car.id;
  const fareOf = (q) => q.j.options.find((o) => o.car.id === cid).fare;
  check('the fares follow the coefficient', Math.abs(fareOf(q6) - fareOf(plain) * q6.j.surge) <= 1000, { plain: fareOf(plain), surged: fareOf(q6), surge: q6.j.surge });
  check('the coefficient a passenger was shown stays for him', (await qB(U[0])).j.surge === 1);
  // close points, close coefficients: two passengers 20 m apart, at a gentle slope (k 0.1) so that the cap does not hide it
  await admin('PUT', 'settings', { surge_k: 0.1 });
  const near1 = await qB(U[7]);
  const near2 = (await call('POST', '/v1/quote', { from: { ...B, lat: B.lat + 0.0002 }, to: BT, route: RT }, U[8])).j;
  check('close points give close coefficients (a pin 20 m away)', Math.abs(near1.j.surge - near2.surge) <= 0.15 && near1.j.surge > 1, { a: near1.j.surge, b: near2.surge });
  await admin('PUT', 'settings', { surge_k: 0.4 });
  await call('POST', '/v1/pin', B, U[8]);
  await call('POST', '/v1/pin', B, U[9]);
  const qmax = await qB(U[5]);
  check('many people waiting: capped at x2', qmax.j.surge === 2, qmax.j);
  // a short trip is the minimum: in a rush the minimum rises with the coefficient too (as Yandex Go's)
  const minOf = (await call('GET', '/v1/config')).j.car_models.find((m) => m.id === cid).min_fare;
  const qshort = await call('POST', '/v1/quote', { from: B, to: { lat: B.lat + 0.001, lng: B.lng } }, U[5]);
  const shortFare = qshort.j.options?.find((o) => o.car.id === cid)?.fare;
  check('a short trip in a rush: the minimum x2, not the bare minimum', qshort.j.surge === 2 && Math.abs(shortFare - minOf * 2) <= 500, { shortFare, minOf, surge: qshort.j.surge });
  const bk6 = await call('POST', '/v1/bookings', { from: B, to: BT, car_model_id: cid, route: RT }, U[6]);
  check('the order gets the coefficient its passenger was shown', bk6.s === 201 && bk6.j.booking.surge === q6.j.surge && bk6.j.booking.estimate.fare === fareOf(q6), bk6.j.booking ?? bk6.j);
  await call('POST', `/v1/bookings/${bk6.j.booking.id}/cancel`, {}, U[6]);
  await admin('PUT', 'settings', { pin_ttl_s: 1 });
  await sleep(1500);
  const qgone = await qB(U[1]);
  check('the pins have aged out: coefficient 1 again', qgone.j.surge === 1, qgone.j);
  // cheaper when free drivers outnumber the people: down to surge_min, in steps of surge_step. In Termiz, where no other check goes
  const TZ = { lat: 37.2240, lng: 67.2780, text: 'Termiz' }, TZT = { lat: 37.2420, lng: 67.3010, text: 'Termiz bozor' };
  const qT = (tok, to = TZT) => call('POST', '/v1/quote', { from: TZ, to, route: to === TZT ? RT : undefined }, tok);
  await admin('PUT', 'settings', { pin_ttl_s: 600, surge_max: 1.8, surge_min: 0.5, surge_step: 0.05, surge_k_down: 0.5, surge_min_supply: 1 });
  // fresh passengers: a coefficient once shown stays with its passenger for surge_lock_s
  const W = [];
  for (let i = 0; i < 4; i++) W.push(await login('99890700010' + i));
  const qnone = await qT(W[0]);
  check('nobody waiting and no driver near: 1, not cheaper', qnone.j.surge === 1, qnone.j);
  await call('POST', '/v1/pin', { lat: 41.2, lng: 60.0 }, W[0]);   // his pin (asking made him one) away from the next checks
  for (const T of [D1, D2]) {
    await call('POST', '/v1/driver/status', { online: true }, T);
    await call('POST', '/v1/driver/location', { lat: TZ.lat + 0.002, lng: TZ.lng }, T);
  }
  const qdown = await qT(W[1]);
  // a driver 200 m away counts 0.93 of one (nearer is more): about x0.5, not more than x0.55
  check('free drivers, nobody waiting: down to about x0.5', qdown.j.surge >= 0.5 && qdown.j.surge <= 0.55, qdown.j.surge);
  const minGo = (await call('GET', '/v1/config')).j.car_models.find((m) => m.id === cid).min_fare;
  const shortGo = (await qT(W[1], { lat: TZ.lat + 0.001, lng: TZ.lng })).j.options.find((o) => o.car.id === cid).fare;
  check('a quiet hour: the minimum goes down with it', shortGo < minGo && Math.abs(shortGo - minGo * qdown.j.surge) <= 500, { shortGo, minGo, surge: qdown.j.surge });
  await call('POST', '/v1/pin', TZ, W[2]);
  const qhalf = await qT(W[3]);
  check('one person waiting, free drivers: between, in steps of 0.05', qhalf.j.surge > 0.5 && qhalf.j.surge < 1 && Math.abs(qhalf.j.surge * 20 - Math.round(qhalf.j.surge * 20)) < 1e-9, qhalf.j.surge);
  for (const T of [D1, D2]) await call('POST', '/v1/driver/location', d1(0), T);
  for (const T of W) await call('POST', '/v1/pin', { lat: 41.2, lng: 60.0 }, T);
  await admin('PUT', 'settings', { pin_ttl_s: 1, surge_max: 2, surge_min: 1, surge_step: 0.1 });
  await admin('PUT', 'settings', { surge_on: 0, pin_ttl_s: 600 });
  check('switched off: coefficient 1', (await qB(U[2])).j.surge === 1);
  // one passenger alone, moving his pin a little again and again: his own pins and quotes never raise his own price
  await admin('PUT', 'settings', { surge_on: 1, surge_k: 0.4, surge_min_demand: 5, surge_prior: 2, pin_ttl_s: 600 });
  const N0 = { lat: 42.4600, lng: 59.6100, text: 'Nukus' }, NT = { lat: 42.4700, lng: 59.6300, text: 'Nukus 2' };
  const loneTok = await login('998907000030');
  const lone = [];
  for (let i = 0; i < 8; i++) {
    const at = { ...N0, lat: N0.lat + i * 0.0003 };
    await call('POST', '/v1/pin', at, loneTok);
    lone.push((await call('POST', '/v1/quote', { from: at, to: NT, route: { distance_m: 3000, duration_s: 480 } }, loneTok)).j.surge);
  }
  check('one passenger moving his pin again and again: the coefficient never rises', lone.every((x) => x === 1), lone);
  await admin('PUT', 'settings', { surge_on: 0 });

  console.log('driver applications: the years of driving, the documents');
  const dmeDocs = await call('GET', '/v1/driver/me', undefined, D3);
  const docsOf = dmeDocs.j.driver?.documents ?? [];
  check('the documents: the passport is on the list, the insurance and the inspection are optional',
    docsOf.some((x) => x.label === 'Pasport' && x.optional === false) && docsOf.find((x) => x.label.includes('OSAGO'))?.optional === true && docsOf.find((x) => x.label.includes('ko‘rigi'))?.optional === true, docsOf);
  console.log('the application: name, licence date, car, kinds, photos in R2, the admin sets the class');
  check('the old per-kind form is gone (the driver picked his class there)', (await call('POST', '/v1/driver/apply', { kind: 'taxi', car_model_id: 'premier', plate: '01A123AA', experience_years: 5 }, D3)).s === 410);
  const ap_ra = await call('POST', '/v1/auth/otp/start', { phone: '998911000077' });
  const ap_DA = (await call('POST', '/v1/auth/otp/verify', { phone: '998911000077', code: ap_ra.j.dev_code, role: 'driver', register: true })).j.token;
  const ap_uidA = (await call('GET', '/v1/driver/me', undefined, ap_DA)).j.user.id;
  const ap_v0 = await call('GET', '/v1/driver/application', undefined, ap_DA);
  check('a new application: a draft, 13 photos listed, everything missing', ap_v0.s === 200 && ap_v0.j.status === 'draft' && ap_v0.j.docs.length === 13
    && ['full_name', 'license_date', 'car', 'kinds', 'doc:passport_1', 'doc:selfie'].every((x) => ap_v0.j.missing.includes(x)) && !ap_v0.j.missing.includes('doc:osago'), ap_v0.j);
  const ap_early = await call('POST', '/v1/driver/application/submit', undefined, ap_DA);
  check('it cannot be sent half filled: the server says what is missing', ap_early.s === 400 && ap_early.j.error.code === 'incomplete' && ap_early.j.error.missing.includes('car'), ap_early.j);
  const ap_saveA = (b) => call('PUT', '/v1/driver/application', b, ap_DA);
  check('a plate not in the Uzbek format -> 400', (await ap_saveA({ car: { plate: 'ABC 1' } })).j.error?.code === 'bad_plate');
  check('a licence date that is not a date -> 400', (await ap_saveA({ license_date: '2020-13-40' })).j.error?.code === 'bad_date');
  check('a licence date in the future -> 400', (await ap_saveA({ license_date: '2099-01-01' })).j.error?.code === 'bad_date');
  check('a car year out of range -> 400', (await ap_saveA({ car: { year: 1970 } })).j.error?.code === 'bad_year');
  const ap_ago = (y) => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - y); d.setUTCDate(d.getUTCDate() - 2); return d.toISOString().slice(0, 10); };
  const ap_young = await ap_saveA({ full_name: '  Aliyev   Vali Karimovich ', license_date: ap_ago(2) });
  check('2 years since the licence: under the 3 asked for', ap_young.j.experience_years === 2 && ap_young.j.missing.includes('experience') && ap_young.j.full_name === 'Aliyev Vali Karimovich', ap_young.j);
  const ap_filled = await ap_saveA({ license_date: ap_ago(5), car: { make: 'Chevrolet', model: 'Cobalt', year: 2020, plate: '01 a 123 aa', color: 'oq' }, kinds: ['taxi', 'delivery', 'boat'] });
  check('the form: 5 years, the plate written as the server keeps it, unknown kinds dropped, only photos missing', ap_filled.s === 200 && ap_filled.j.experience_years === 5 && ap_filled.j.car.plate === '01A123AA'
    && ap_filled.j.want_kinds.join() === 'taxi,delivery' && ap_filled.j.missing.every((x) => x.startsWith('doc:')), ap_filled.j);
  check('a company plate (01 123 AAA) is right too', (await ap_saveA({ car: { plate: '01 123 abc' } })).j.car?.plate === '01123ABC');
  await ap_saveA({ car: { plate: '01 A 123 AA' } });
  const ap_up = (part, tok = ap_DA, bytes = 2000, type = 'image/jpeg') => fetch(BASE + '/v1/driver/docs/' + part, { method: 'PUT', headers: { 'Content-Type': type, Authorization: 'Bearer ' + tok }, body: Buffer.alloc(bytes, 7) }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));
  check('a photo of a part that is not asked for -> 400', (await ap_up('diploma')).j.error?.code === 'bad_part');
  check('a photo that is not a picture -> 400', (await ap_up('passport_1', ap_DA, 2000, 'application/pdf')).j.error?.code === 'bad_type');
  check('an empty photo -> 400', (await ap_up('passport_1', ap_DA, 10)).j.error?.code === 'empty');
  check('a photo over 3 MB -> 413', (await ap_up('passport_1', ap_DA, 3 * 1024 * 1024 + 1)).s === 413);
  check('a photo needs a signed-in driver', (await ap_up('passport_1', null)).s === 401);
  const ap_needed = ap_v0.j.docs.filter((x) => !x.optional).map((x) => x.part);
  let ap_last;
  for (const part of ap_needed) ap_last = await ap_up(part);
  check('all the needed photos sent: nothing missing', ap_last.s === 200 && ap_last.j.missing.length === 0 && ap_last.j.docs.filter((x) => x.sent).length === 11, ap_last.j);
  check('a photo is never served without the admin password', (await fetch(BASE + `/admin/api/doc/${ap_uidA}/passport_1`)).status === 401 && (await call('GET', '/v1/driver/docs/passport_1', undefined, ap_DA)).s === 404);
  const ap_sent = await call('POST', '/v1/driver/application/submit', undefined, ap_DA);
  check('sent: it waits, each kind waits without a class', ap_sent.s === 200 && ap_sent.j.status === 'sent' && ap_sent.j.kinds.length === 2 && ap_sent.j.kinds.every((k) => k.status === 'pending' && k.car === null), ap_sent.j);
  check('while the admin looks: the form is closed', (await ap_saveA({ full_name: 'Boshqa Ism' })).j.error?.code === 'in_review');
  check('while the admin looks: no new photos', (await ap_up('selfie')).j.error?.code === 'in_review');
  check('not verified while it waits', (await call('POST', '/v1/driver/status', { online: true }, ap_DA)).j.error?.code === 'not_verified');
  const ap_list = await admin('GET', 'applications');
  const ap_mine = ap_list.j.applications?.find((x) => x.user_id === ap_uidA);
  check('the admin sees it first, with its 11 photos and the kinds asked for', ap_list.s === 200 && ap_list.j.applications[0].user_id === ap_uidA && ap_mine.docs.length === 11 && ap_mine.want_kinds.join() === 'taxi,delivery' && ap_mine.experience_years === 5, ap_mine);
  const ap_pic = await fetch(BASE + `/admin/api/doc/${ap_uidA}/passport_1`, { headers: { Authorization: 'Bearer ' + ADMIN } });
  check('the admin opens a photo: the picture as it was sent', ap_pic.status === 200 && ap_pic.headers.get('content-type') === 'image/jpeg' && (await ap_pic.arrayBuffer()).byteLength === 2000);
  check('approving with photos not checked -> 400', (await admin('PUT', `application/${ap_uidA}`, { decision: 'approved' })).j.error?.code === 'docs_not_ok');
  check('sending it back needs a reason', (await admin('PUT', `application/${ap_uidA}`, { decision: 'rejected' })).j.error?.code === 'no_note');
  const ap_back = await admin('PUT', `application/${ap_uidA}`, { docs: { passport_1: { status: 'rejected', note: 'Rasm xira' } }, decision: 'rejected', note: 'Pasport rasmini qayta yuboring' });
  const ap_vb = await call('GET', '/v1/driver/application', undefined, ap_DA);
  check('sent back: the driver sees why, and which photo', ap_back.s === 200 && ap_vb.j.status === 'rejected' && ap_vb.j.note === 'Pasport rasmini qayta yuboring'
    && ap_vb.j.docs.find((x) => x.part === 'passport_1').status === 'rejected' && ap_vb.j.docs.find((x) => x.part === 'passport_1').note === 'Rasm xira' && ap_vb.j.missing.join() === 'doc:passport_1', ap_vb.j);
  const ap_again = await ap_up('passport_1');
  check('a new photo: that photo waits again, the application is open', ap_again.j.status === 'draft' && ap_again.j.docs.find((x) => x.part === 'passport_1').status === 'sent' && ap_again.j.missing.length === 0, ap_again.j);
  check('sent again', (await call('POST', '/v1/driver/application/submit', undefined, ap_DA)).j.status === 'sent');
  const ap_allOk = Object.fromEntries(ap_needed.map((p) => [p, { status: 'ok' }]));
  check('a class of another kind cannot be given (a moto for the taxi)', (await admin('PUT', `application/${ap_uidA}`, { kinds: { taxi: { status: 'approved', car_model_id: 'courier_moto' } } })).j.error?.code === 'bad_car');
  check('approving with no kind approved -> 400', (await admin('PUT', `application/${ap_uidA}`, { docs: ap_allOk, decision: 'approved' })).j.error?.code === 'no_kind');
  const ap_ok = await admin('PUT', `application/${ap_uidA}`, { docs: ap_allOk, kinds: { taxi: { status: 'approved', car_model_id: 'comfort' }, delivery: { status: 'rejected', note: 'Moto kerak' } }, decision: 'approved' });
  const ap_meA = await call('GET', '/v1/driver/me', undefined, ap_DA);
  const ap_va = await call('GET', '/v1/driver/application', undefined, ap_DA);
  check('approved: verified, the class the admin set, the plate of the application', ap_ok.s === 200 && ap_meA.j.driver.verified === true && ap_meA.j.driver.car_model_id === 'comfort' && ap_meA.j.driver.plate === '01A123AA', { ap_ok: ap_ok.j, d: ap_meA.j.driver });
  check('the driver sees each kind: taxi approved as Komfort, delivery turned down with the reason', ap_va.j.status === 'approved' && ap_va.j.kinds.find((k) => k.kind === 'taxi').car === 'Komfort'
    && ap_va.j.kinds.find((k) => k.kind === 'delivery').status === 'rejected' && ap_va.j.kinds.find((k) => k.kind === 'delivery').note === 'Moto kerak', ap_va.j.kinds);
  check('approved: he can go online', (await call('POST', '/v1/driver/status', { online: true }, ap_DA)).s === 200);
  await call('POST', '/v1/driver/status', { online: false }, ap_DA);
  const ap_change = await ap_saveA({ car: { plate: '01 B 777 BB' } });
  const ap_meC = await call('GET', '/v1/driver/me', undefined, ap_DA);
  check('an approved driver changes his car: a new application, and he keeps working with what was approved', ap_change.j.status === 'draft' && ap_meC.j.driver.verified === true && ap_meC.j.driver.plate === '01A123AA'
    && (await call('POST', '/v1/driver/status', { online: true }, ap_DA)).s === 200, { st: ap_change.j.status, d: ap_meC.j.driver });
  await call('POST', '/v1/driver/status', { online: false }, ap_DA);
  check('submitting the change keeps the approved kind approved', (await call('POST', '/v1/driver/application/submit', undefined, ap_DA)).j.kinds?.find((k) => k.kind === 'taxi')?.status === 'approved');
  await admin('PUT', 'settings', { driver_min_experience: 6 });
  check('the least years is a setting: 5 is now too few', (await call('GET', '/v1/driver/application', undefined, ap_DA)).j.missing.includes('experience'));
  await admin('PUT', 'settings', { driver_min_experience: 3 });
  const ap_oldPending = await admin('PUT', `driver-kinds/${ap_uidA}`, { kind: 'delivery', status: 'pending' });
  check('the old kinds table cannot approve a kind with no class', ap_oldPending.s === 200 && (await admin('PUT', `driver-kinds/${ap_uidA}`, { kind: 'delivery', status: 'approved' })).j.error?.code === 'no_class');
  // the kinds on his home screen: an approved one can be switched off for a while, but not the last one that is on
  const kv = await call('GET', '/v1/driver/kinds', undefined, ap_DA);
  check('kinds: the approved taxi is on', kv.j.kinds?.find((k) => k.kind === 'taxi')?.on === true, kv.j.kinds);
  check('kinds: the last kind on cannot be switched off (go offline instead)', (await call('PUT', '/v1/driver/kinds/taxi', { on: false }, ap_DA)).j.error?.code === 'last_kind');
  check('kinds: a kind not approved cannot be switched', (await call('PUT', '/v1/driver/kinds/cargo', { on: true }, ap_DA)).j.error?.code === 'not_approved');

  console.log('the driver opens one of his trips (GET /v1/driver/trips/:id)');
  const dtd = await call('GET', '/v1/driver/trips/' + B1, undefined, D2);
  check('driver trip: his own trip in full: the passenger with the phone (a day after it), the road, the money', dtd.s === 200 && dtd.j.trip?.number === 'T' + (1000 + B1) && !!dtd.j.trip.passenger?.phone && Array.isArray(dtd.j.trip.track) && dtd.j.trip.fare === f.fare && typeof dtd.j.trip.net === 'number', dtd.j.trip);
  check("driver trip: another driver's trip -> 404", (await call('GET', '/v1/driver/trips/' + B1, undefined, D1)).s === 404);
  check('driver trip: a passenger cannot open it', (await call('GET', '/v1/driver/trips/' + B1, undefined, P1)).s === 403);

  console.log('Milliy Assistant in every app (src/aitools.js): the passenger, the driver, the owner');
  await admin('POST', 'ai', { key: 'good-gemini-key-0000001234', model: 'gemini-3.8-flash', on: true });
  const aiRes = (ev) => {
    const m = /RESULT=(.*)$/s.exec(aiSaid(ev));
    return m ? JSON.parse(m[1]) : null;
  };
  const rd = await aiAsk('tool:get_ride_detail {"number":"' + 'T' + (1000 + B1) + '"}', P1, undefined, 'go');
  const rdr = aiRes(rd.ev)?.ride;
  check('go: Milliy Go gets its own tools, not the driver\'s', gem.tools.includes('get_ride_detail') && gem.tools.includes('file_complaint') && !gem.tools.includes('get_my_status'), gem.tools);
  check('go: the instructions say to answer only what was asked', /Answer only what was asked/.test(gem.system));
  check('go: the ride in full, with the price as charged and the server\'s breakdown', rdr?.number === 'T' + (1000 + B1) && rdr.status === 'COMPLETED' && rdr.price === f.fare && typeof rdr.breakdown?.start_fee === 'number', rdr);
  // the test changed the tariff after this ride: the parts of today\'s tariff do not add up to it, so the AI is told to give the totals only
  check('go: a tariff changed since: the breakdown says it is not exact', rdr?.breakdown?.exact === false, rdr?.breakdown);
  const rdOther = aiRes((await aiAsk('tool:get_ride_detail {"number":"T' + (1000 + B1) + '"}', P6, undefined, 'go')).ev);
  check("go: another passenger's ride is not found", rdOther?.error === 'ride not found', rdOther);
  const goConv = aiConv(rd.ev);
  const cp = aiRes((await aiAsk('tool:file_complaint {"number":"T' + (1000 + B1) + '","text":"Haydovchi qopol gapirdi"}', P1, goConv, 'go')).ev);
  const cpRow = (await admin('GET', 'state')).j.reports?.find((r) => r.booking_id === B1 && r.text === 'Chat: Haydovchi qopol gapirdi');
  check('go: a complaint from the chat goes to the reports, on that ride', cp?.ok === true && !!cpRow, { cp, cpRow });
  check("go: and the driver's card shows it", (await admin('GET', 'driver-card/' + (await admin('GET', 'state')).j.drivers.find((d) => d.phone === '998911000002').user_id)).j.reports?.some((r) => r.text === 'Chat: Haydovchi qopol gapirdi'));
  check('go: a tool of another app is refused', aiRes((await aiAsk('tool:get_my_status {}', P1, goConv, 'go')).ev)?.error === 'unknown tool');
  check('go: an unknown Eats order cannot be cancelled', aiRes((await aiAsk('tool:cancel_eats_order {"number":"ME-99999"}', P1, goConv, 'go')).ev)?.error === 'order not found');

  const dv = await aiAsk('tool:get_my_status {}', D2, undefined, 'driver');
  const dvr = aiRes(dv.ev);
  check('driver: Milliy Driver gets the driver\'s tools only', gem.tools.includes('get_my_status') && !gem.tools.includes('get_wallet') && !gem.tools.includes('file_complaint'), gem.tools);
  check('driver: why no orders come, from the dispatch\'s own conditions', Array.isArray(dvr?.reasons) && dvr.reasons.length > 0 && typeof dvr.driver?.balance === 'number', dvr);
  check('driver: the driver\'s chat is not the passenger\'s', aiConv(dv.ev) && aiConv(dv.ev) !== goConv);
  check("driver: the passenger's chat cannot be written from the driver app", (await aiAsk('salom', D2, goConv)).s === 404);
  await aiAsk('salom', P6, undefined, 'driver');
  check('the app is the token\'s: a passenger asking as a driver still gets Milliy Go\'s tools', gem.tools.includes('get_ride_detail') && !gem.tools.includes('get_my_status'), gem.tools);
  check('driver: the rules for drivers', aiRes((await aiAsk('tool:get_driver_rules {}', D2, aiConv(dv.ev), 'driver')).ev)?.minimum_balance !== undefined);

  const bzr = aiRes((await aiAsk('tool:get_my_business {}', OW)).ev);
  check('biznes: Milliy Biznes gets the owner\'s tools', gem.tools.includes('get_my_business') && !gem.tools.includes('get_ride_detail'), gem.tools);
  check('biznes: the owner\'s places, seen or not and why, and the subscription', Array.isArray(bzr?.restaurants) && bzr.halls_and_studios?.length > 0 && bzr.halls_and_studios.every((h) => typeof h.seen_by_customers === 'boolean') && !!bzr.biznes_subscription, bzr);
  check('biznes: the subscription prices', aiRes((await aiAsk('tool:get_business_rules {}', OW)).ev)?.halls_and_studios?.month > 0);
  const chatsAll = (await admin('GET', 'support-chats')).j.chats ?? [];
  const hd = await aiAsk('tool:handoff_to_operator {"summary":"obuna puli"}', D2, aiConv(dv.ev), 'driver');
  const hdRow = ((await admin('GET', 'support-chats')).j.chats ?? []).find((x) => String(x.id) === aiConv(dv.ev));
  check('the operators see which app a handed chat came from', hd.ev.some((e) => e.type === 'handoff') && hdRow?.app === 'driver', { hdRow, before: chatsAll.length });
  // the Support website: a driver's or an owner's chat shows their own card (src/staff.js userCard, src/admincards.js)
  const sfDrv = await staffCall('GET', 'users/' + (await admin('GET', 'state')).j.drivers.find((d) => d.phone === '998911000002').user_id, undefined, sfTok);
  check("support: the driver's card is on the person's card (subscription, balance, classes, trips)", sfDrv.s === 200 && sfDrv.j.driver?.driver?.phone === '998911000002' && 'sub' in sfDrv.j.driver && Array.isArray(sfDrv.j.driver.rides), sfDrv.j.driver?.driver);
  const owId = (await call('GET', '/v1/owner/me', undefined, OW)).j.user?.id;
  const sfOw = await staffCall('GET', 'users/' + owId, undefined, sfTok);
  check("support: the owner's business is on the person's card (places, seen or not, the subscription)", sfOw.j.business?.places?.length > 0 && !!sfOw.j.business.biz_sub && sfOw.j.driver === null, sfOw.j.business);
  check('support: a passenger only: no driver, no business', (await staffCall('GET', 'users/' + (await call('GET', '/v1/me', undefined, P6)).j.user?.id, undefined, sfTok)).j.business === null);
  await admin('POST', 'ai', { remove: true });
}

main()
  .catch((e) => { failed++; console.log('ERROR ' + (e.stack || e)); })
  .finally(() => {
    stopAll();
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
