// Share trip and safety reports. A passenger shares a booking with a link anyone can open (no sign-in): the page shows the car, the
// plate, where the car is and what the trip is doing, and updates itself. The link lives until an hour after the trip is over.
import { fail, haversine, json, now } from './lib.js';

const OPEN = ['SEARCHING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'];
const STATE_UZ = { SEARCHING: 'Haydovchi qidirilmoqda', ACCEPTED: 'Haydovchi yo‘lda', ARRIVED: 'Haydovchi yetib keldi', IN_PROGRESS: 'Safar davom etmoqda', COMPLETED: 'Safar tugadi', CANCELLED: 'Safar bekor qilindi' };

function token() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** The token of a booking's share link, made the first time it is asked for (the same one every time). */
export async function shareToken(db, bookingId) {
  const b = await db.prepare('SELECT share_token FROM bookings WHERE id = ?').bind(bookingId).first();
  if (b?.share_token) return b.share_token;
  await db.prepare('UPDATE bookings SET share_token = ? WHERE id = ? AND share_token IS NULL').bind(token(), bookingId).run();
  return (await db.prepare('SELECT share_token FROM bookings WHERE id = ?').bind(bookingId).first()).share_token;
}

/** The share link of a passenger's open booking. */
export async function createShare(env, user, bookingId, origin) {
  const b = await env.DB.prepare('SELECT id, passenger_id, status FROM bookings WHERE id = ?').bind(bookingId).first();
  if (!b || b.passenger_id !== user.id) fail(404, 'not_found', 'Buyurtma topilmadi');
  if (!OPEN.includes(b.status)) fail(409, 'not_open', 'Bu safar tugagan');
  const tk = await shareToken(env.DB, b.id);
  return { url: `${origin}/t/${tk}`, token: tk };
}

/** What the link shows. Only what a person waiting for someone needs: the first name of the rider, the car and the plate, the position. */
export async function trackData(env, tk) {
  if (!/^[0-9a-f]{32}$/.test(tk)) fail(404, 'not_found', 'Havola topilmadi');
  const b = await env.DB.prepare(
    `SELECT b.*, p.name AS pname, d.lat, d.lng, d.heading, d.located_at, COALESCE((SELECT plate FROM driver_classes WHERE user_id = b.driver_id AND car_model_id = b.car_model_id), dr.plate) AS plate, COALESCE((SELECT color FROM driver_classes WHERE user_id = b.driver_id AND car_model_id = b.car_model_id), dr.color) AS color, m.name AS car_name, du.name AS dname
     FROM bookings b JOIN users p ON p.id = b.passenger_id JOIN car_models m ON m.id = b.car_model_id
     LEFT JOIN drivers d ON d.user_id = b.driver_id LEFT JOIN drivers dr ON dr.user_id = b.driver_id LEFT JOIN users du ON du.id = b.driver_id
     WHERE b.share_token = ?`).bind(tk).first();
  if (!b) fail(404, 'not_found', 'Havola topilmadi');
  const over = !OPEN.includes(b.status);
  if (over && b.finished_at && now() - b.finished_at > 3600) fail(410, 'expired', 'Havola muddati tugagan');
  const live = !over && b.driver_id && b.lat != null;
  const toPickupM = live && b.status === 'ACCEPTED' ? haversine(b.lat, b.lng, b.from_lat, b.from_lng) : null;
  return {
    status: b.status,
    state: STATE_UZ[b.status],
    over,
    rider: (b.pname || '').split(' ')[0],
    car: b.driver_id ? `${b.color ? b.color + ' ' : ''}${b.car_name}` : b.car_name,
    plate: b.plate ?? null,
    driver: b.dname ? b.dname.split(' ')[0] : null,
    from: b.from_text, to: b.to_text || null,
    position: live ? { lat: b.lat, lng: b.lng, at: b.located_at } : null,
    eta_min: toPickupM == null ? null : Math.max(1, Math.round((toPickupM * 1.3) / (25 / 3.6) / 60)),
    from_point: { lat: b.from_lat, lng: b.from_lng },
    to_point: b.to_lat == null ? null : { lat: b.to_lat, lng: b.to_lng },
  };
}

export const TRACK_HTML = `<!doctype html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Safarni kuzatish</title><style>
:root{color-scheme:light dark;--bg:#fff;--fg:#14171a;--mut:#667;--card:#f2f3f5;--ok:#0b8043}@media(prefers-color-scheme:dark){:root{--bg:#121416;--fg:#eceef0;--mut:#9aa;--card:#1d2023;--ok:#3dd68c}}
body{margin:0;padding:20px;font:16px system-ui,sans-serif;background:var(--bg);color:var(--fg)}main{max-width:460px;margin:auto;display:grid;gap:14px}
h1{font-size:22px;margin:0}.card{background:var(--card);border-radius:18px;padding:16px;display:grid;gap:6px}.mut{color:var(--mut);font-size:14px}
.st{font-weight:700;color:var(--ok)}.plate{font-size:26px;font-weight:800;letter-spacing:.06em}a.btn{display:block;text-align:center;padding:14px;border-radius:14px;background:var(--fg);color:var(--bg);text-decoration:none;font-weight:700}
</style></head><body><main>
<h1 id="who">Safarni kuzatish</h1>
<div class="card"><div class="st" id="state">Yuklanmoqda…</div><div class="mut" id="route"></div></div>
<div class="card"><div class="mut">Mashina</div><div id="car"></div><div class="plate" id="plate"></div><div class="mut" id="driver"></div></div>
<a class="btn" id="map" href="#" hidden>Xaritada ko‘rish</a>
<div class="mut" id="eta"></div>
</main><script>
const tk=location.pathname.split('/').pop();
async function load(){try{const r=await fetch('/t/'+tk+'/data');const j=await r.json();
if(!r.ok){document.getElementById('state').textContent=j.error&&j.error.message||'Xato';return}
document.getElementById('who').textContent=j.rider?j.rider+' safarda':'Safarni kuzatish';
document.getElementById('state').textContent=j.state;
document.getElementById('route').textContent=(j.from||'')+(j.to?' → '+j.to:'');
document.getElementById('car').textContent=j.car||'';document.getElementById('plate').textContent=j.plate||'';
document.getElementById('driver').textContent=j.driver?'Haydovchi: '+j.driver:'';
document.getElementById('eta').textContent=j.eta_min?'Yetib kelishiga taxminan '+j.eta_min+' daqiqa':'';
const a=document.getElementById('map');if(j.position){a.hidden=false;a.href='https://www.google.com/maps?q='+j.position.lat+','+j.position.lng}else a.hidden=true;
if(!j.over)setTimeout(load,5000)}catch(e){setTimeout(load,8000)}}
load();
</script></body></html>`;
