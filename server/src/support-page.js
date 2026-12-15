// The Support website (/support): Milliy's operators sign in with their own login (src/staff.js). On the left the urgent alerts (SOS,
// RideCheck left unanswered: src/safety.js, ringing until somebody takes one) and the chats handed over by Milliy Assistant
// (src/assistant.js); in the middle the chat, with ready answers and photos (picked, pasted or dropped; made smaller in the browser);
// on the right the passenger's card (rides with the receipt and the road, Eats orders with the dishes, earlier chats). New chats and
// messages come over the operator's socket at once (/staff/live), with a sound and the count in the tab's title. One file, no build;
// Milliy's colours, type (Archivo, Figtree) and icons (Material Symbols Rounded). Edited as plain HTML: the text below is that page.
export const SUPPORT_HTML = `<!doctype html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Milliy Support</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800&family=Figtree:wght@400;500;600;700&display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,500,0..1,0&display=block" rel="stylesheet">
<style>
:root{--bg:#fff;--s2:#F1F1F1;--s3:#E2E2E2;--line:rgba(0,0,0,.08);--line2:rgba(0,0,0,.16);--t1:#000;--t2:#4A4A4A;--t3:#6B6B6B;--inv:#000;--invInk:#fff;--ok:#0B8043;--okSoft:rgba(11,128,67,.1);--err:#D3302F;--errSoft:rgba(211,48,47,.1);--warn:#A85F00;--warnSoft:rgba(168,95,0,.1);--acc:#C6F432;--accSoft:rgba(160,210,20,.2);--accText:#3F5C00;--sh:0 1px 2px rgba(0,0,0,.06),0 8px 24px rgba(0,0,0,.08)}
*{box-sizing:border-box}html,body{margin:0;height:100%;background:var(--s2);color:var(--t1);font:500 14px/1.4 Figtree,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
button{font:inherit;cursor:pointer;border:0;background:none;color:inherit}input,textarea{font:inherit;color:var(--t1)}a{color:inherit}
.d{font-family:Archivo,Figtree,sans-serif;letter-spacing:-.02em}
.ms{font-family:'Material Symbols Rounded';font-weight:500;font-size:20px;line-height:1;display:inline-block;font-feature-settings:'liga';-webkit-font-feature-settings:'liga';user-select:none;vertical-align:middle}
.ms.f{font-variation-settings:'FILL' 1}
.btn{height:40px;padding:0 16px;border-radius:14px;background:var(--inv);color:var(--invInk);font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:transform .12s,opacity .12s}.btn:active{transform:scale(.97)}
.btn.s{background:var(--s2);color:var(--t1)}.btn.a{background:var(--acc);color:#000}.btn.e{background:var(--errSoft);color:var(--err)}.btn:disabled{opacity:.4;cursor:default}
.ib{width:40px;height:40px;border-radius:20px;display:inline-flex;align-items:center;justify-content:center;background:var(--s2);flex:none;transition:background .12s}.ib:hover{background:var(--s3)}
.pill{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 9px;border-radius:11px;font-size:11.5px;font-weight:700;white-space:nowrap}
.pill.w{background:var(--warnSoft);color:var(--warn)}.pill.o{background:var(--accSoft);color:var(--accText)}.pill.g{background:var(--s2);color:var(--t2)}.pill.e{background:var(--errSoft);color:var(--err)}.pill.k{background:var(--okSoft);color:var(--ok)}
.lbl{font-size:11.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--t3)}
.av{width:40px;height:40px;border-radius:20px;background:var(--acc);color:#000;display:flex;align-items:center;justify-content:center;font:800 14px Archivo,sans-serif;flex:none}
.av.g{background:var(--s3);color:var(--t2)}.av.l{width:64px;height:64px;border-radius:32px;font-size:22px}
/* sign in */
#login{display:flex;align-items:center;justify-content:center;height:100%;background:var(--bg)}
#login form{width:360px;display:flex;flex-direction:column;gap:10px}
.in{height:48px;border-radius:14px;border:0;background:var(--s2);padding:0 14px;outline:none;transition:box-shadow .12s}.in:focus{box-shadow:0 0 0 2px var(--inv)}
/* layout */
#app{display:none;height:100%;grid-template-columns:340px 1fr 380px;gap:8px;padding:8px}
.col{height:100%;overflow:hidden;display:flex;flex-direction:column;background:var(--bg);border-radius:22px}
.head{padding:14px 16px;display:flex;align-items:center;gap:10px;border-bottom:1px solid var(--line);min-height:68px}
.scroll{flex:1;overflow:auto}
.scroll::-webkit-scrollbar,.msgs::-webkit-scrollbar{width:8px}.scroll::-webkit-scrollbar-thumb,.msgs::-webkit-scrollbar-thumb{background:var(--s3);border-radius:4px}
.srch{margin:12px 14px 4px;position:relative}.srch .ms{position:absolute;left:14px;top:14px;color:var(--t3)}.srch input{width:100%;height:46px;padding-left:44px}
.seg{display:flex;gap:6px;padding:8px 14px 10px}.chip{height:34px;padding:0 13px;border-radius:17px;background:var(--s2);font-weight:600;font-size:13px;display:inline-flex;align-items:center;gap:6px}.chip.on{background:var(--inv);color:var(--invInk)}.chip b{font-weight:800}
/* queue */
.q{margin:2px 8px;padding:11px 10px;border-radius:16px;cursor:pointer;display:flex;gap:11px;transition:background .12s}.q:hover{background:#F7F7F7}.q.sel{background:var(--s2)}
.q .bd{flex:1;min-width:0}.q .t{display:flex;align-items:center;gap:8px}.q .n{font-weight:700;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.q .ago{font-size:12px;color:var(--t3);flex:none}
.q .tp{font-weight:600;font-size:13px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.q .ls{font-size:12.5px;color:var(--t3);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.q .wd{width:8px;height:8px;border-radius:4px;background:var(--warn);flex:none}
/* urgent */
.al{margin:8px 12px 0;padding:12px 14px;border-radius:18px;background:var(--errSoft);cursor:pointer;display:flex;gap:12px;align-items:center;transition:transform .12s}.al:hover{transform:translateY(-1px)}
.al .ic{width:40px;height:40px;border-radius:20px;background:var(--err);color:#fff;display:flex;align-items:center;justify-content:center;flex:none}
.al.tk{background:var(--warnSoft)}.al.tk .ic{background:var(--warn)}
.al .bd{flex:1;min-width:0}.al .n{font-weight:800}.al .r{font-size:12.5px;color:var(--t2);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(211,48,47,.45)}70%{box-shadow:0 0 0 12px rgba(211,48,47,0)}100%{box-shadow:0 0 0 0 rgba(211,48,47,0)}}.al.op .ic{animation:pulse 1.4s infinite}
/* chat */
.msgs{flex:1;overflow:auto;padding:18px 22px;display:flex;flex-direction:column;gap:4px}
.day{align-self:center;margin:12px 0 8px;font-size:12px;font-weight:700;color:var(--t3);background:var(--s2);padding:4px 12px;border-radius:12px}
.m{max-width:68%;display:flex;flex-direction:column;gap:3px;margin-top:6px}.m.cont{margin-top:0}.m .w{font-size:11.5px;font-weight:600;color:var(--t3);display:flex;gap:6px;align-items:center}
.m .b{padding:10px 14px;border-radius:20px;white-space:pre-wrap;word-wrap:break-word;line-height:1.45}
.m.user{align-self:flex-start}.m.user .b{background:var(--s2);border-top-left-radius:6px}
.m.ai{align-self:flex-end;align-items:flex-end}.m.ai .b{background:#fff;border:1px solid var(--line2);border-top-right-radius:6px}
.m.operator{align-self:flex-end;align-items:flex-end}.m.operator .b{background:var(--inv);color:var(--invInk);border-top-right-radius:6px}
.m.system{align-self:center;max-width:80%;align-items:center;margin:8px 0}.m.system .b{background:none;color:var(--t3);font-size:12.5px;text-align:center;padding:2px 8px}
.m .tm{font-size:11px;color:var(--t3);padding:0 4px}
.ph{display:block;width:240px;height:240px;object-fit:cover;border-radius:18px;background:var(--s2);cursor:zoom-in}.ph.bad{cursor:default}
.m.operator .ph{border-top-right-radius:6px}
.comp{padding:10px 14px 14px;border-top:1px solid var(--line)}
.tpl{display:flex;gap:6px;overflow-x:auto;padding-bottom:10px;scrollbar-width:none}.tpl::-webkit-scrollbar{display:none}.tpl .chip{flex:none;height:30px;font-size:12.5px;background:var(--bg);border:1px solid var(--line2)}.tpl .chip:hover{background:var(--s2)}
.row2{display:flex;gap:8px;align-items:flex-end}
.inp{flex:1;background:var(--s2);border-radius:24px;padding:6px 6px 6px 16px;display:flex;align-items:flex-end;gap:6px;transition:box-shadow .12s}.inp:focus-within{box-shadow:0 0 0 2px var(--inv)}
.inp textarea{flex:1;min-height:36px;max-height:160px;border:0;background:none;padding:8px 0;resize:none;outline:none;line-height:1.4}
.inp .ib{width:36px;height:36px;background:none}.inp .ib:hover{background:var(--s3)}
.send{width:48px;height:48px;border-radius:24px;background:var(--acc);display:flex;align-items:center;justify-content:center;flex:none;transition:transform .12s}.send:active{transform:scale(.94)}.send:disabled{opacity:.4}
.pre{display:none;align-items:center;gap:10px;margin-bottom:10px;padding:8px;border-radius:16px;background:var(--s2)}.pre img{width:56px;height:56px;border-radius:12px;object-fit:cover}.pre .x{flex:1;font-size:13px;color:var(--t2)}
.drop{position:absolute;inset:8px;border-radius:20px;border:2px dashed var(--inv);background:rgba(198,244,50,.25);display:none;align-items:center;justify-content:center;font-weight:800;font-size:16px;z-index:5;pointer-events:none}
.box{margin:12px 16px 0;padding:12px 14px;border-radius:16px;background:var(--s2);display:flex;gap:12px;align-items:center}
/* card */
.card{padding:18px}
.kv{display:flex;justify-content:space-between;gap:10px;padding:4px 0}.kv span:first-child{color:var(--t3)}.kv b{text-align:right}
.stats{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:14px}.stat{background:var(--s2);border-radius:16px;padding:12px}.stat b{display:block;font:800 18px Archivo,sans-serif;letter-spacing:-.02em}.stat span{font-size:11.5px;color:var(--t3)}
.acts{display:flex;gap:8px;margin-top:12px}.acts .btn{flex:1;height:40px}
.tabs{display:flex;gap:6px;padding:0 18px 8px}
.row{margin:2px 8px;padding:11px 10px;border-radius:14px;cursor:pointer;transition:background .12s}.row:hover{background:#F7F7F7}
.row .r1{display:flex;gap:8px;align-items:center}.row .r1 b{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.row .r2{font-size:12.5px;color:var(--t3);margin-top:2px}
.empty{padding:40px 24px;text-align:center;color:var(--t3);display:flex;flex-direction:column;align-items:center;gap:10px}.empty .ms{font-size:40px;color:var(--s3)}
/* sheets */
#modal,#lb{position:fixed;inset:0;background:rgba(0,0,0,.45);display:none;align-items:center;justify-content:center;z-index:10;animation:fade .15s}
#modal .sh{background:#fff;border-radius:26px;width:580px;max-width:calc(100% - 32px);max-height:90vh;overflow:auto;padding:22px;box-shadow:var(--sh);animation:up .2s}
#lb{background:rgba(0,0,0,.92);cursor:zoom-out}#lb img{max-width:92vw;max-height:90vh;border-radius:12px}
@keyframes fade{from{opacity:0}}@keyframes up{from{transform:translateY(12px);opacity:0}}
.map{height:230px;border-radius:18px;background:#EEF0EC;margin:12px 0;position:relative;overflow:hidden}.map svg{width:100%;height:100%}.map .note{position:absolute;left:10px;bottom:8px;font-size:11px;color:var(--t3)}
.dot{width:8px;height:8px;border-radius:4px;background:var(--ok);display:inline-block;flex:none}.dot.off{background:var(--err)}
#toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(20px);background:var(--inv);color:var(--invInk);padding:12px 18px;border-radius:16px;font-weight:600;opacity:0;transition:all .2s;z-index:20;display:flex;gap:8px;align-items:center;pointer-events:none;box-shadow:var(--sh)}#toast.on{opacity:1;transform:translateX(-50%) translateY(0)}
textarea.in{height:84px;padding:12px 14px;resize:none;width:100%}
</style></head><body>
<div id="login"><form id="lf"><div style="display:flex;align-items:center;gap:6px"><div class="d" style="font-size:32px;font-weight:800">Milliy</div><div style="width:8px;height:8px;border-radius:4px;background:var(--acc);margin-top:12px"></div></div>
<div style="color:var(--t3);margin-bottom:8px">Support · operator loginingiz bilan kiring</div>
<input class="in" id="lu" placeholder="Login" autocomplete="username"><input class="in" id="lp" type="password" placeholder="Parol" autocomplete="current-password">
<div id="le" style="color:var(--err);font-size:13px;min-height:18px"></div><button class="btn" style="height:50px">Kirish</button></form></div>
<div id="app">
 <div class="col">
  <div class="head"><div class="av" id="meav">M</div><div style="flex:1;min-width:0"><div class="d" style="font-size:18px;font-weight:800">Support</div><div style="font-size:12.5px;color:var(--t3);display:flex;align-items:center;gap:6px"><span id="live" class="dot off"></span><span id="mename"></span></div></div><button class="ib" id="out" title="Chiqish"><span class="ms">logout</span></button></div>
  <div class="srch"><span class="ms">search</span><input class="in" id="sq" placeholder="Mijozni topish: telefon yoki ism"></div>
  <div class="seg" id="seg"></div>
  <div class="scroll"><div id="alerts"></div><div id="queue"></div></div>
 </div>
 <div class="col" id="mid" style="position:relative"></div>
 <div class="col" id="card"></div>
</div>
<div id="modal"><div class="sh" id="msh"></div></div>
<div id="lb"><img id="lbi" alt=""></div>
<div id="toast"></div>
<input type="file" id="file" accept="image/jpeg,image/png,image/webp" style="display:none">
<script>
let T = localStorage.getItem('milliy.support.token') || '', ME = null, CUR = null, CHAT = null, USER = null, TAB = 'rides', WS = null;
let CHATS = [], FILTER = 'all', QN = 0, AN = 0, PEND = null;
const IMG = {};
const TPL = [
  'Assalomu alaykum! Men Milliy operatoriman, hozir tekshirib beraman.',
  'Bir daqiqa kuting, ma’lumotlarni tekshiryapman.',
  'Safaringiz ma’lumotlarini ko‘rdim.',
  'Haydovchi bilan bog‘lanyapmiz, javobni shu yerga yozaman.',
  'Muammo hal qilindi. Yana savol bo‘lsa, shu yerga yozing.',
  'Murojaatingiz uchun rahmat! Yaxshi kun tilaymiz.',
];
const $ = (i) => document.getElementById(i);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sum = (n) => (n == null ? '—' : String(Math.round(n)).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ' ') + ' so‘m');
const ago = (t) => { const s = Math.max(0, Math.floor(Date.now() / 1000 - t)); return s < 60 ? 'hozir' : s < 3600 ? Math.floor(s / 60) + ' daq' : s < 86400 ? Math.floor(s / 3600) + ' soat' : Math.floor(s / 86400) + ' kun'; };
const p2 = (x) => String(x).padStart(2, '0');
const dt = (t) => { if (!t) return '—'; const d = new Date(t * 1000); return p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };
const hm = (t) => { const d = new Date(t * 1000); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
const dayOf = (t) => { const d = new Date(t * 1000), n = new Date(); const y = new Date(); y.setDate(n.getDate() - 1); return d.toDateString() === n.toDateString() ? 'Bugun' : d.toDateString() === y.toDateString() ? 'Kecha' : p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + d.getFullYear(); };
const ini = (s) => (String(s || '').trim().split(/\\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?');
const ic = (n, f) => '<span class="ms' + (f ? ' f' : '') + '">' + n + '</span>';
const kv = (a, b) => '<div class="kv"><span>' + a + '</span><b>' + b + '</b></div>';
// which app a chat came from (Milliy Driver, Milliy Biznes; Milliy Go has no mark)
const APPL = { driver: ['o', 'Haydovchi'], biznes: ['w', 'Biznes'] };
const appPill = (a) => (APPL[a] ? '<span class="pill ' + APPL[a][0] + '" style="margin-left:6px">' + APPL[a][1] + '</span>' : '');

const tel = (p) => (p ? '<a href="tel:+' + esc(p) + '">+' + esc(p) + '</a>' : '—');
const empty = (icon, text) => '<div class="empty">' + ic(icon) + '<div>' + text + '</div></div>';

let tt;
function toast(text, icon) { const t = $('toast'); t.innerHTML = (icon ? ic(icon) : '') + esc(text); t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); }

function api(m, p, b) {
  return fetch('/staff/api/' + p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + T }, body: b ? JSON.stringify(b) : undefined }).then((r) =>
    r.json().then((j) => { if (r.status === 401) { logout(); throw new Error('Sessiya tugadi'); } if (!r.ok) throw new Error((j.error && j.error.message) || 'Xatolik'); return j; }));
}
function logout() { T = ''; localStorage.removeItem('milliy.support.token'); if (WS) try { WS.close(); } catch (e) {} $('app').style.display = 'none'; $('login').style.display = 'flex'; }
$('lf').onsubmit = (e) => {
  e.preventDefault(); $('le').textContent = '';
  fetch('/staff/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: $('lu').value, password: $('lp').value }) })
    .then((r) => r.json().then((j) => { if (!r.ok) throw new Error((j.error && j.error.message) || 'Kirib bo‘lmadi'); T = j.token; localStorage.setItem('milliy.support.token', T); start(); }))
    .catch((e) => { $('le').textContent = e.message; });
};
$('out').onclick = () => { api('POST', 'logout', {}).catch(() => {}); logout(); };
function start() {
  api('GET', 'me').then((j) => {
    ME = j.staff; $('login').style.display = 'none'; $('app').style.display = 'grid';
    $('meav').textContent = ini(ME.name); $('mename').textContent = ME.name + (ME.role === 'admin' ? ' · admin' : ' · operator');
    noChat(); noCard(); loadQueue(); loadAlerts(); live();
  }).catch(() => {});
}
const noChat = () => { $('mid').innerHTML = empty('forum', 'Chap tomondan suhbatni tanlang') .replace('class="empty"', 'class="empty" style="margin:auto"'); };
const noCard = () => { $('card').innerHTML = empty('person', 'Mijoz kartasi shu yerda chiqadi').replace('class="empty"', 'class="empty" style="margin:auto"'); };

// ---------------------------------------------------------------- sound and real time
function tone(f, d, at, vol) { try { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.value = vol || 0.08; o.connect(g); g.connect(a.destination); setTimeout(() => { o.start(); setTimeout(() => { o.stop(); a.close(); }, d); }, at || 0); } catch (e) {} }
const beep = () => tone(880, 160);
const siren = () => [0, 350, 700].forEach((d, i) => tone(i % 2 ? 660 : 990, 260, d, 0.12));
function live() {
  if (WS) try { WS.close(); } catch (e) {}
  WS = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/staff/live?token=' + encodeURIComponent(T));
  WS.onopen = () => { $('live').className = 'dot'; WS._p = setInterval(() => { try { WS.send('ping'); } catch (e) {} }, 25000); };
  WS.onclose = () => { $('live').className = 'dot off'; clearInterval(WS._p); if (T) setTimeout(live, 3000); };
  WS.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch (x) { return; }
    if (m.t === 'safety') { if (m.ev === 'new') siren(); loadAlerts(); return; }
    if (m.t !== 'support') return;
    if (m.ev === 'new') beep();
    loadQueue();
    if (CUR && m.id === CUR) openChat(CUR, true);
  };
}
setInterval(() => { if (T) { loadQueue(); loadAlerts(); } }, 30000);
// an alert nobody took yet rings every 10 s on every operator's page
setInterval(() => { if (T && AN) siren(); }, 10000);
const title = () => { document.title = (AN ? '🚨' + AN + ' ' : '') + (QN ? '(' + QN + ') ' : '') + 'Milliy Support'; };

// ---------------------------------------------------------------- the queue
function loadQueue() {
  api('GET', 'chats').then((j) => { CHATS = j.chats; QN = CHATS.filter((c) => c.status === 'waiting').length; title(); drawQueue(); }).catch(() => {});
}
function drawQueue() {
  const segs = [['all', 'Hammasi', CHATS.length], ['waiting', 'Kutmoqda', QN], ['operator', 'Javob berilgan', CHATS.length - QN]];
  $('seg').innerHTML = segs.map((s) => '<button class="chip' + (FILTER === s[0] ? ' on' : '') + '" data-f="' + s[0] + '">' + s[1] + (s[2] ? ' <b>' + s[2] + '</b>' : '') + '</button>').join('');
  document.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { FILTER = b.dataset.f; drawQueue(); }; });
  const list = CHATS.filter((c) => FILTER === 'all' || c.status === FILTER);
  $('queue').innerHTML = list.length
    ? list.map((c) => {
        const nm = c.name || '+' + c.phone, w = c.status === 'waiting';
        return '<div class="q' + (c.id === CUR ? ' sel' : '') + '" data-c="' + c.id + '"><div class="av' + (w ? '' : ' g') + '">' + esc(ini(c.name || '#')) + '</div><div class="bd"><div class="t"><span class="n">' + esc(nm) + appPill(c.app) + '</span><span class="ago">' + ago(c.updated_at) + '</span></div>'
          + '<div class="tp">' + esc(c.topic || 'Murojaat') + '</div><div class="t"><span class="ls" style="flex:1">' + esc(c.last || '') + '</span>' + (w ? '<span class="wd" title="Kutmoqda"></span>' : '') + '</div></div></div>';
      }).join('')
    : empty('inbox', FILTER === 'waiting' ? 'Kutayotgan mijoz yo‘q' : 'Navbat bo‘sh');
  document.querySelectorAll('.q[data-c]').forEach((el) => { el.onclick = () => openChat(+el.dataset.c); });
}

// ---------------------------------------------------------------- urgent: SOS and RideCheck
const KIND = { sos: ['sos', 'SOS'], ridecheck: ['timer', 'RideCheck: javob yo‘q'] };
function loadAlerts() {
  api('GET', 'alerts').then((j) => {
    AN = j.alerts.filter((a) => a.status === 'open').length; title();
    $('alerts').innerHTML = j.alerts.length
      ? '<div class="lbl" style="padding:12px 18px 0;color:var(--err)">Shoshilinch · ' + j.alerts.length + '</div>' + j.alerts.map((a) =>
          '<div class="al' + (a.status === 'open' ? ' op' : ' tk') + '" data-a="' + a.id + '"><div class="ic">' + ic(KIND[a.kind][0], 1) + '</div><div class="bd"><div style="display:flex;gap:8px;align-items:center"><span class="n" style="flex:1">' + KIND[a.kind][1] + '</span><span style="font-size:12px;color:var(--t3)">' + ago(a.created_at) + '</span></div>'
          + '<div class="r"><b>' + esc(a.passenger || '+' + a.passenger_phone) + '</b> · ' + a.number + '</div><div class="r">' + (a.status === 'open' ? '<span style="color:var(--err);font-weight:700">Hech kim olmadi</span>' : esc(a.staff || '') + ' ko‘ryapti') + '</div></div></div>').join('') + '<div style="height:8px"></div>'
      : '';
    document.querySelectorAll('[data-a]').forEach((el) => { el.onclick = () => openAlert(+el.dataset.a); });
  }).catch(() => {});
}
function openAlert(id) {
  api('GET', 'alerts/' + id).then((j) => {
    const a = j.alert, mine = a.status === 'taken' && a.staff_id === ME.id;
    const place = a.last ? '<a target="_blank" rel="noopener" href="https://yandex.uz/maps/?pt=' + a.last.lng + ',' + a.last.lat + '&z=17&l=map">Xaritada ochish</a> · ' + ago(a.last.at) + ' oldin' : 'GPS yo‘q';
    modal('<div style="display:flex;gap:12px;align-items:center"><div class="al op" style="margin:0;padding:0;background:none"><div class="ic">' + ic(KIND[a.kind][0], 1) + '</div></div><div><div class="d" style="font-size:22px;font-weight:800;color:var(--err)">' + KIND[a.kind][1] + '</div><div style="color:var(--t2)">' + esc(a.detail) + ' · ' + dt(a.created_at) + '</div></div></div>'
      + '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px"><a class="btn a" href="tel:+' + esc(a.passenger_phone) + '">' + ic('call', 1) + 'Yo‘lovchiga</a><a class="btn s" href="' + (a.driver_phone ? 'tel:+' + esc(a.driver_phone) : '#') + '">' + ic('call') + 'Haydovchiga</a></div>'
      + '<div class="lbl" style="margin-top:16px">Yo‘lovchi</div>' + kv('Ism', esc(a.passenger || '—')) + kv('Telefon', tel(a.passenger_phone)) + kv('Kontaktlarga SMS', a.sms + ' ta')
      + '<div class="lbl" style="margin-top:12px">Haydovchi</div>' + kv('Ism', esc(a.driver || '—')) + kv('Telefon', tel(a.driver_phone)) + kv('Mashina', esc(a.car || '—'))
      + '<div class="lbl" style="margin-top:12px">Safar · ' + a.number + '</div>' + kv('Holat', esc(a.trip_status)) + kv('Qayerdan', esc(a.from || '—')) + kv('Qayerga', esc(a.to || 'manzilsiz')) + kv('Oxirgi joy', place) + kv('Jonli kuzatuv', '<a target="_blank" rel="noopener" href="' + esc(a.link) + '">Havolani ochish</a>')
      + '<div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">' + (a.status === 'resolved' || mine ? '' : '<button class="btn" id="atk">' + ic('front_hand') + 'Men olaman</button>') + '<button class="btn s" id="aus">' + ic('person') + 'Mijoz kartasi</button><button class="btn s" id="art">' + ic('route') + 'Safar va yo‘l</button></div>'
      + (a.status === 'resolved'
        ? '<div class="box" style="margin:16px 0 0">' + ic('task_alt') + '<div><b>Hal qilindi · ' + esc(a.staff || '') + '</b><div style="font-size:13px;color:var(--t2)">' + esc(a.note) + '</div></div></div>'
        : '<div class="lbl" style="margin-top:16px">Nima qilindi</div><textarea id="anote" class="in" style="margin-top:6px" placeholder="Masalan: yo‘lovchiga qo‘ng‘iroq qildim, hammasi joyida"></textarea><button class="btn a" id="ars" style="margin-top:8px;width:100%;height:46px">' + ic('task_alt') + 'Hal qilindi</button>'));
    if ($('atk')) $('atk').onclick = () => api('POST', 'alerts/' + id, { take: true }).then(() => { toast('Signal sizda', 'front_hand'); loadAlerts(); openAlert(id); }).catch((e) => toast(e.message, 'error'));
    if ($('ars')) $('ars').onclick = () => api('POST', 'alerts/' + id, { resolve: true, note: $('anote').value }).then(() => { closeModal(); toast('Signal yopildi', 'task_alt'); loadAlerts(); }).catch((e) => toast(e.message, 'error'));
    $('aus').onclick = () => { closeModal(); openUser(a.user_id); };
    $('art').onclick = () => ride(a.booking_id);
  }).catch((e) => toast(e.message, 'error'));
}

// ---------------------------------------------------------------- one chat
const who = (m) => (m.role === 'user' ? CHAT.chat.name || 'Mijoz' : m.role === 'operator' ? m.name : m.role === 'ai' ? 'Milliy AI' : 'Milliy');
function bubbles(msgs) {
  let out = '', day = '', prev = null;
  msgs.forEach((m) => {
    const d = dayOf(m.at);
    if (d !== day) { out += '<div class="day">' + d + '</div>'; day = d; prev = null; }
    const cont = prev && prev.role === m.role && prev.name === m.name && m.at - prev.at < 300 && m.role !== 'system';
    const head = cont || m.role === 'system' ? '' : '<span class="w">' + (m.role === 'ai' ? '<span class="pill o" style="height:18px">AI</span>' : '') + esc(who(m)) + '</span>';
    out += '<div class="m ' + m.role + (cont ? ' cont' : '') + '">' + head
      + (m.img ? '<img class="ph" data-img="' + m.id + '" alt="Rasm">' : '')
      + (m.text ? '<div class="b">' + esc(m.text) + '</div>' : '')
      + (m.role === 'system' ? '' : '<span class="tm">' + hm(m.at) + '</span>') + '</div>';
    prev = m;
  });
  return out;
}
function openChat(id, keep) {
  CUR = id;
  api('GET', 'chats/' + id).then((j) => {
    CHAT = j; const c = j.chat, l = j.lost;
    const draft = keep && $('ta') ? $('ta').value : '';
    const nm = c.name || '+' + c.phone;
    $('mid').innerHTML = '<div class="drop" id="drop">' + ic('add_photo_alternate') + '&nbsp;Rasmni shu yerga tashlang</div>'
      + '<div class="head"><div class="av">' + esc(ini(c.name || '#')) + '</div><div style="flex:1;min-width:0"><div class="d" style="font-size:18px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(nm) + '</div><div style="color:var(--t3);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + (APPL[c.app] ? '<b>' + APPL[c.app][1] + '</b> · ' : '') + (c.status === 'waiting' ? '<span style="color:var(--warn);font-weight:700">Kutmoqda</span> · ' : '') + esc(c.topic || 'Murojaat') + '</div></div>'
      + '<a class="ib" href="tel:+' + esc(c.phone) + '" title="Qo‘ng‘iroq">' + ic('call') + '</a><button class="btn s" id="cl">' + ic('check') + 'Yopish</button></div>'
      + (l ? '<div class="box">' + ic('backpack') + '<div style="flex:1"><b>Yo‘qolgan buyum · ' + esc(l.number) + '</b><div style="font-size:12.5px;color:var(--t2)">Haydovchi: ' + esc(l.driver || '—') + ' · ' + tel(l.driver_phone) + '</div><div style="font-size:12.5px;margin-top:4px">'
        + (l.driver_answer === 'returned' ? '<span class="pill k">Qaytardi</span>' : l.driver_answer === 'found' ? '<span class="pill k">Topdi · qaytaradi</span>' : l.driver_answer === 'not_found' ? '<span class="pill e">Topmadi</span>' : '<span class="pill w">Haydovchi hali javob bermadi</span>') + (l.driver_note ? ' «' + esc(l.driver_note) + '»' : '') + '</div></div>'
        + (l.driver_answer ? '' : '<button class="btn s" id="rm">' + ic('notifications_active') + 'Qayta so‘rash</button>') + '</div>' : '')
      + '<div class="msgs" id="ms">' + bubbles(j.messages) + '</div>'
      + '<div class="comp"><div class="tpl">' + TPL.map((t, i) => '<button class="chip" data-tp="' + i + '" title="' + esc(t) + '">' + esc(t.length > 34 ? t.slice(0, 32) + '…' : t) + '</button>').join('') + '</div>'
      + '<div class="pre" id="pre"><img id="prei" alt=""><div class="x">Rasm yuborishga tayyor · izoh yozishingiz mumkin</div><button class="ib" id="prex" title="Olib tashlash">' + ic('close') + '</button></div>'
      + '<div class="row2"><div class="inp"><button class="ib" id="att" title="Rasm biriktirish">' + ic('add_photo_alternate') + '</button><textarea id="ta" rows="1" placeholder="Javob yozing…  Enter — yuborish, Shift+Enter — yangi qator"></textarea></div><button class="send" id="sd" title="Yuborish">' + ic('arrow_upward') + '</button></div></div>';
    $('ms').querySelectorAll('img[data-img]').forEach(loadImg);
    $('ms').scrollTop = 1e9;
    const ta = $('ta'); ta.value = draft; grow();
    ta.oninput = grow;
    ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
    ta.onpaste = (e) => { const f = [...(e.clipboardData || {}).items || []].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); pick(f.getAsFile()); } };
    $('sd').onclick = send;
    $('att').onclick = () => $('file').click();
    $('prex').onclick = () => pick(null);
    if (PEND) showPend();
    document.querySelectorAll('[data-tp]').forEach((b) => { b.onclick = () => { ta.value = (ta.value ? ta.value.trim() + ' ' : '') + TPL[+b.dataset.tp]; grow(); ta.focus(); }; });
    $('cl').onclick = () => confirmBox('Suhbat yopilsinmi?', 'Mijoz yangi xabar yozsa, yangi murojaat ochiladi.', 'Yopish', () =>
      api('POST', 'chats/' + id, { close: true }).then(() => { CUR = null; pick(null); noChat(); toast('Suhbat yopildi', 'check'); loadQueue(); }).catch((e) => toast(e.message, 'error')));
    if ($('rm')) $('rm').onclick = () => api('POST', 'lost/' + l.id + '/remind', {}).then(() => toast('Haydovchiga qayta yuborildi', 'notifications_active')).catch((e) => toast(e.message, 'error'));
    drawQueue();
    if (!keep) TAB = c.app === 'driver' ? 'driver' : c.app === 'biznes' ? 'biz' : 'rides';
    if (!keep || !USER || USER.user.id !== c.user_id) openUser(c.user_id);
    else drawCard();
  }).catch((e) => toast(e.message, 'error'));
}
function grow() { const ta = $('ta'); if (!ta) return; ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; }
function loadImg(el) {
  const id = el.dataset.img;
  el.onclick = () => { if (IMG[id]) { $('lbi').src = IMG[id]; $('lb').style.display = 'flex'; } };
  if (IMG[id]) { el.src = IMG[id]; return; }
  fetch('/staff/api/images/' + id, { headers: { Authorization: 'Bearer ' + T } }).then((r) => { if (!r.ok) throw 0; return r.blob(); })
    .then((b) => { IMG[id] = URL.createObjectURL(b); el.src = IMG[id]; }).catch(() => el.classList.add('bad'));
}
$('lb').onclick = () => { $('lb').style.display = 'none'; };

// a photo to send: picked, pasted or dropped; made smaller here (1600 px, JPEG) before it goes
function pick(f) {
  if (PEND) URL.revokeObjectURL(PEND.url);
  PEND = null;
  if (f) {
    if (!/^image\\/(jpeg|png|webp)$/.test(f.type)) { toast('Faqat JPG, PNG yoki WEBP rasm', 'error'); return; }
    if (f.size > 20 * 1024 * 1024) { toast('Rasm juda katta', 'error'); return; }
    PEND = { file: f, url: URL.createObjectURL(f) };
  }
  showPend();
}
function showPend() { if (!$('pre')) return; $('pre').style.display = PEND ? 'flex' : 'none'; if (PEND) { $('prei').src = PEND.url; $('ta').focus(); } }
$('file').onchange = (e) => { pick(e.target.files[0]); e.target.value = ''; };
function shrink(file) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const k = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob((b) => (b ? ok(b) : no(new Error('Rasmni o‘qib bo‘lmadi'))), 'image/jpeg', 0.85); };
    im.onerror = () => { URL.revokeObjectURL(u); no(new Error('Bu rasm emas')); };
    im.src = u;
  });
}
let dragN = 0;
document.addEventListener('dragenter', (e) => { if (!CUR || !e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return; dragN++; if ($('drop')) $('drop').style.display = 'flex'; });
document.addEventListener('dragleave', () => { dragN = Math.max(0, dragN - 1); if (!dragN && $('drop')) $('drop').style.display = 'none'; });
document.addEventListener('dragover', (e) => { if (CUR) e.preventDefault(); });
document.addEventListener('drop', (e) => { e.preventDefault(); dragN = 0; if ($('drop')) $('drop').style.display = 'none'; const f = e.dataTransfer && e.dataTransfer.files[0]; if (CUR && f) pick(f); });

async function send() {
  const v = $('ta').value.trim();
  if (!v && !PEND) return;
  $('sd').disabled = true;
  try {
    if (PEND) {
      const blob = await shrink(PEND.file);
      const r = await fetch('/staff/api/chats/' + CUR + '/image?text=' + encodeURIComponent(v), { method: 'POST', headers: { 'Content-Type': 'image/jpeg', Authorization: 'Bearer ' + T }, body: blob });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) { logout(); return; }
      if (!r.ok) throw new Error((j.error && j.error.message) || 'Rasm yuborilmadi');
      IMG[j.id] = URL.createObjectURL(blob);
      pick(null);
    } else await api('POST', 'chats/' + CUR, { text: v });
    $('ta').value = '';
    openChat(CUR, true);
  } catch (e) { toast(e.message, 'error'); }
  if ($('sd')) $('sd').disabled = false;
}

// ---------------------------------------------------------------- the passenger's card
function openUser(uid) { api('GET', 'users/' + uid).then((j) => { USER = j; drawCard(); }).catch((e) => { $('card').innerHTML = empty('error', esc(e.message)); }); }
function stPill(s) { const m = { COMPLETED: ['k', 'Tugagan'], CANCELLED: ['e', 'Bekor'], IN_PROGRESS: ['o', 'Yo‘lda'], ACCEPTED: ['o', 'Qabul'], ARRIVED: ['o', 'Yetib keldi'], SEARCHING: ['w', 'Qidiruv'], DELIVERED: ['k', 'Yetkazildi'] }[s] || ['g', s]; return '<span class="pill ' + m[0] + '">' + esc(m[1]) + '</span>'; }
function drawCard() {
  const u = USER.user, s = USER.stats || {};
  if ((TAB === 'driver' && !USER.driver) || (TAB === 'biz' && !USER.business)) TAB = 'rides';
  const list = TAB === 'driver' ? driverTab(USER.driver) : TAB === 'biz' ? bizTab(USER.business) : TAB === 'rides'
    ? USER.rides.length ? USER.rides.map((r) => '<div class="row" data-r="' + r.id + '"><div class="r1"><b>' + esc(r.to_text || r.from_text || 'Safar') + '</b>' + stPill(r.status) + '</div><div class="r2">' + r.number + ' · ' + dt(r.created_at) + ' · ' + sum(r.final_fare || r.est_fare) + '</div>' + (r.driver ? '<div class="r2">' + esc(r.driver) + (r.plate ? ' · ' + esc(r.plate) : '') + '</div>' : '') + '</div>').join('') : empty('local_taxi', 'Safar yo‘q')
    : TAB === 'eats'
      ? USER.orders.length ? USER.orders.map((o) => '<div class="row" data-o="' + o.id + '"><div class="r1"><b>' + esc(o.restaurant) + '</b>' + stPill(o.status) + '</div><div class="r2">' + esc(o.number) + ' · ' + dt(o.created_at) + ' · ' + sum(o.total) + '</div><div class="r2">' + esc(o.items || '') + '</div></div>').join('') : empty('restaurant', 'Eats buyurtmasi yo‘q')
      : (USER.chats.length ? USER.chats.map((c) => '<div class="row" data-h="' + c.id + '"><div class="r1"><b>' + esc(c.topic || 'Suhbat') + '</b><span class="pill g">' + esc(c.status) + '</span></div><div class="r2">' + dt(c.created_at) + '</div></div>').join('') : empty('forum', 'Murojaat yo‘q'))
        + (USER.reports.length ? '<div class="card"><div class="lbl">Shikoyatlar va SOS</div>' + USER.reports.map((r) => '<div style="margin-top:8px">' + esc(r.text) + ' <span style="color:var(--t3);font-size:12px">' + dt(r.created_at) + '</span></div>').join('') + '</div>' : '');
  $('card').innerHTML = '<div class="card"><div style="display:flex;gap:14px;align-items:center"><div class="av l">' + esc(ini(u.name || '#')) + '</div><div style="min-width:0"><div class="d" style="font-size:21px;font-weight:800">' + esc(u.name || 'Ismsiz') + '</div><div style="color:var(--t2)">+' + esc(u.phone) + '</div><div style="display:flex;gap:6px;margin-top:4px;flex-wrap:wrap">'
    + (u.blocked ? '<span class="pill e">Bloklangan</span>' : '') + (u.pass_active ? '<span class="pill o">Milliy Pass</span>' : '') + '<span class="pill g">' + dt(u.created_at).slice(0, 10) + ' dan beri</span></div></div></div>'
    + '<div class="acts"><a class="btn a" href="tel:+' + esc(u.phone) + '">' + ic('call', 1) + 'Qo‘ng‘iroq</a><button class="btn s" id="cp">' + ic('content_copy') + 'Raqam</button></div>'
    + '<div class="stats"><div class="stat"><b>' + (s.rides || 0) + '</b><span>safar</span></div><div class="stat"><b>' + sum(s.spent || 0).replace(' so‘m', '') + '</b><span>so‘m sarflagan</span></div><div class="stat"><b>' + sum(u.wallet).replace(' so‘m', '') + '</b><span>hamyon</span></div></div>'
    + '<div style="margin-top:10px">' + kv('Lime', sum(u.laym)) + kv('Milliy Pass', u.pass_active ? 'faol · ' + dt(u.pass_until).slice(0, 10) : 'yo‘q') + '</div></div>'
    + '<div class="tabs">' + (USER.driver ? '<button class="chip' + (TAB === 'driver' ? ' on' : '') + '" data-t="driver">Haydovchi</button>' : '') + (USER.business ? '<button class="chip' + (TAB === 'biz' ? ' on' : '') + '" data-t="biz">Biznes</button>' : '') + '<button class="chip' + (TAB === 'rides' ? ' on' : '') + '" data-t="rides">Safarlar <b>' + USER.rides.length + '</b></button><button class="chip' + (TAB === 'eats' ? ' on' : '') + '" data-t="eats">Eats <b>' + USER.orders.length + '</b></button><button class="chip' + (TAB === 'chats' ? ' on' : '') + '" data-t="chats">Murojaatlar <b>' + USER.chats.length + '</b></button></div>'
    + '<div class="scroll">' + list + '</div>';
  $('cp').onclick = () => navigator.clipboard.writeText('+' + u.phone).then(() => toast('Raqam nusxalandi', 'content_copy'));
  document.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => { TAB = b.dataset.t; drawCard(); }; });
  document.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => ride(+b.dataset.r); });
  document.querySelectorAll('[data-o]').forEach((b) => { b.onclick = () => order(+b.dataset.o); });
  document.querySelectorAll('[data-h]').forEach((b) => { b.onclick = () => openChat(+b.dataset.h); });
}

// the same phone as a driver: why orders come or not, the car, the money, the subscription, the classes, the documents, the trips
const day = (t) => (t ? dt(t).slice(0, 10) : '—');
function subLine(x, owner) {
  if (!x) return '—';
  if (owner === false) return 'kerak emas';
  if (x.required === false) return 'o‘chirilgan';
  return x.active ? '<span style="color:var(--ok)">faol · ' + day(x.until) + ' gacha</span>' : '<span style="color:var(--err)">' + (x.until ? 'tugagan · ' + day(x.until) : 'olinmagan') + '</span>';
}
function pays(list) {
  if (!list || !list.length) return '<div style="color:var(--t3);font-size:12.5px;margin-top:6px">To‘lov yo‘q</div>';
  return list.slice(0, 6).map((p) => '<div class="r2" style="margin-top:4px">' + esc(p.plan) + ' · ' + sum(p.amount) + ' · ' + dt(p.updated_at || p.created_at) + ' · ' + (p.status === 'paid' ? 'to‘langan' : p.status === 'cancelled' ? 'bekor' : 'kutilmoqda') + '</div>').join('');
}
function driverTab(c) {
  const d = c.driver, st = c.stats;
  const car = [d.car.make && d.car.model ? d.car.make + ' ' + d.car.model : d.car.name, d.car.color, d.car.plate].filter(Boolean).join(' · ');
  return '<div class="card"><div style="display:flex;gap:6px;flex-wrap:wrap">'
    + (d.blocked ? '<span class="pill e">Bloklangan</span>' : '') + (!d.verified ? '<span class="pill w">Tasdiqlanmagan · ' + esc(d.app_status || 'ariza yo‘q') + '</span>' : '<span class="pill k">Tasdiqlangan</span>')
    + (c.sub && c.sub.required && !c.sub.active ? '<span class="pill e">Obuna tugagan</span>' : '') + '<span class="pill g">' + esc(d.status) + '</span></div>'
    + '<div style="margin-top:10px">' + kv('Mashina', esc(car || '—')) + kv('Balans', sum(d.balance)) + kv('Obuna', subLine(c.sub)) + kv('Reyting', d.rating ? d.rating + ' (' + d.rating_count + ')' : '—')
    + kv('Safarlar', st.trips + ' · bugun ' + sum(st.today)) + kv('Qabul qilish', st.acceptance_pct != null ? st.acceptance_pct + '%' : '—') + kv('Oxirgi safar', st.last_trip_at ? dt(st.last_trip_at) : '—') + (d.app_note ? kv('Ariza izohi', esc(d.app_note)) : '') + '</div>'
    + '<div class="lbl" style="margin-top:10px">Obuna to‘lovlari</div>' + pays(c.sub && c.sub.payments) + '</div>'
    + (c.classes.length ? '<div class="card"><div class="lbl">Sinflar</div>' + c.classes.map((k) => '<div class="r2" style="margin-top:6px">' + esc(k.kind) + (k.car ? ' · ' + esc(k.car) : '') + ' · ' + (k.status === 'approved' ? 'tasdiqlangan' : k.status === 'rejected' ? 'rad etilgan' : 'kutilmoqda') + (k.note ? ' · ' + esc(k.note) : '') + '</div>').join('') + '</div>' : '')
    + (d.docs.length ? '<div class="card"><div class="lbl">Hujjatlar</div>' + d.docs.map((x) => '<div class="r2" style="margin-top:6px">' + (x.ok ? '✓ ' : '• ') + esc(x.label) + ' · ' + esc(x.detail) + '</div>').join('') + '</div>' : '')
    + (c.reports.length ? '<div class="card"><div class="lbl">Shikoyatlar va SOS</div>' + c.reports.map((r) => '<div style="margin-top:8px">' + esc(r.text) + ' <span style="color:var(--t3);font-size:12px">' + dt(r.created_at) + '</span></div>').join('') + '</div>' : '')
    + '<div class="lbl" style="margin:10px 0 4px">Oxirgi safarlar (haydovchi sifatida)</div>'
    + (c.rides.length ? c.rides.map((r) => '<div class="row" data-r="' + r.id + '"><div class="r1"><b>' + esc(r.to_text || r.from_text || 'Safar') + '</b>' + stPill(r.status) + '</div><div class="r2">' + r.number + ' · ' + dt(r.created_at) + ' · ' + sum(r.final_fare || r.est_fare) + (r.passenger ? ' · ' + esc(r.passenger) : '') + '</div></div>').join('') : empty('local_taxi', 'Safar yo‘q'));
}
// the same phone as an owner: the restaurants, halls and studios, seen by the customers or not, and both subscriptions
function bizTab(b) {
  const rs = b.restaurants.map((r) => {
    const p = r.review === 'pending' ? ['w', 'Tekshiruvda'] : r.review === 'rejected' ? ['e', 'Qaytarilgan'] : !r.active ? ['e', 'O‘chirilgan'] : r.open ? ['k', 'Ochiq'] : ['g', 'Pauza'];
    return '<div class="row"><div class="r1"><b>' + esc(r.name) + '</b><span class="pill ' + p[0] + '">' + p[1] + '</span></div><div class="r2">Restoran · ' + esc(r.address || '') + ' · ' + r.orders + ' buyurtma' + (r.active ? ', ' + r.active + ' jarayonda' : '') + '</div>' + (r.review_note ? '<div class="r2">Sabab: ' + esc(r.review_note) + '</div>' : '') + '</div>';
  });
  const ps = b.places.map((v) => {
    const p = v.review === 'pending' ? ['w', 'Tekshiruvda'] : v.review === 'rejected' ? ['e', 'Qaytarilgan'] : v.enabled ? ['k', 'Faol'] : ['g', 'Yashirin'];
    return '<div class="row"><div class="r1"><b>' + esc(v.name) + '</b><span class="pill ' + p[0] + '">' + p[1] + '</span></div><div class="r2">' + (v.section === 'studio' ? 'Studiya' : 'To‘yxona') + ' · ' + esc([v.region, v.district, v.address].filter(Boolean).join(', ')) + '</div>' + (v.review_note ? '<div class="r2">Sabab: ' + esc(v.review_note) + '</div>' : '') + '</div>';
  });
  return '<div class="card">' + (b.eats_sub ? kv('Eats obunasi', subLine(b.eats_sub)) : '') + (b.biz_sub ? kv('Biznes obunasi', subLine(b.biz_sub)) : '') + kv('Hamyon', sum(b.wallet))
    + (b.eats_sub ? '<div class="lbl" style="margin-top:10px">Eats obuna to‘lovlari</div>' + pays(b.eats_sub.payments) : '')
    + (b.biz_sub ? '<div class="lbl" style="margin-top:10px">Biznes obuna to‘lovlari</div>' + pays(b.biz_sub.payments) : '') + '</div>'
    + rs.join('') + ps.join('');
}

// ---------------------------------------------------------------- sheets
function modal(html) { $('msh').innerHTML = html + '<div style="text-align:right;margin-top:16px"><button class="btn s" id="mclose">Yopish</button></div>'; $('modal').style.display = 'flex'; $('mclose').onclick = closeModal; }
function closeModal() { $('modal').style.display = 'none'; }
$('modal').onclick = (e) => { if (e.target.id === 'modal') closeModal(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeModal(); $('lb').style.display = 'none'; } });
function confirmBox(head, text, yes, fn) {
  $('msh').innerHTML = '<div class="d" style="font-size:22px;font-weight:800">' + esc(head) + '</div><div style="color:var(--t2);margin-top:6px">' + esc(text) + '</div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:20px"><button class="btn s" id="cno">Bekor</button><button class="btn" id="cyes">' + esc(yes) + '</button></div>';
  $('modal').style.display = 'flex'; $('cno').onclick = closeModal; $('cyes').onclick = () => { closeModal(); fn(); };
}
function road(r) {
  let pts = (r.track || []).slice();
  if (pts.length < 2) { if (r.from && r.to) pts = [[r.from.lat, r.from.lng], [r.to.lat, r.to.lng]]; else return '<div class="map"><div class="note">Yo‘l nuqtalari yo‘q</div></div>'; }
  const k = Math.cos((pts[0][0] * Math.PI) / 180), xs = pts.map((p) => p[1] * k), ys = pts.map((p) => -p[0]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), sc = Math.min(500 / Math.max(x1 - x0, 1e-9), 190 / Math.max(y1 - y0, 1e-9));
  const P = pts.map((p, i) => [(xs[i] - (x0 + x1) / 2) * sc + 260, (ys[i] - (y0 + y1) / 2) * sc + 115]), d = 'M' + P.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L'), a = P[0], b = P[P.length - 1];
  return '<div class="map"><svg viewBox="0 0 520 230"><path d="' + d + '" stroke="#fff" stroke-width="9" fill="none" stroke-linejoin="round" stroke-linecap="round"/><path d="' + d + '" stroke="#111" stroke-width="5" fill="none" stroke-linejoin="round" stroke-linecap="round"/><circle cx="' + a[0] + '" cy="' + a[1] + '" r="7" fill="#fff" stroke="#111" stroke-width="3"/><rect x="' + (b[0] - 6) + '" y="' + (b[1] - 6) + '" width="12" height="12" fill="#111"/></svg><div class="note">' + ((r.track || []).length >= 2 ? 'Haqiqiy yo‘l · ' + r.track.length + ' GPS nuqta' : 'Boshlanish va manzil (GPS yo‘q)') + ' · Yandex xaritasi kalit qo‘yilgach</div></div>';
}
function ride(id) {
  api('GET', 'rides/' + id).then((j) => {
    const r = j.ride;
    modal('<div class="d" style="font-size:24px;font-weight:800;display:flex;gap:10px;align-items:center">' + r.number + ' ' + stPill(r.status) + '</div><div style="color:var(--t2);margin-top:4px">' + esc(r.from.text || '') + ' → ' + esc(r.to ? r.to.text : 'manzilsiz') + '</div>' + road(r)
      + '<div class="lbl">Haydovchi</div>' + kv('Ism', esc(r.driver || '—')) + kv('Telefon', tel(r.driver_phone)) + kv('Mashina', esc((r.car || '') + ' ' + (r.plate || '')))
      + '<div class="lbl" style="margin-top:12px">Vaqtlar</div>' + kv('Buyurtma', dt(r.created_at)) + kv('Qabul', dt(r.accepted_at)) + kv('Yetib keldi', dt(r.arrived_at)) + kv('Boshlandi', dt(r.started_at)) + kv('Tugadi', dt(r.finished_at))
      + '<div class="lbl" style="margin-top:12px">Chek</div>' + kv('Taxminiy narx', sum(r.est_fare)) + kv('Yakuniy narx', sum(r.final_fare)) + (r.discount ? kv('Chegirma', '−' + sum(r.discount)) : '') + (r.laym_used ? kv('Lime', '−' + sum(r.laym_used)) : '') + (r.tip ? kv('Choy puli', sum(r.tip)) : '') + (r.cancel_fee ? kv('Bekor qilish to‘lovi', sum(r.cancel_fee)) : '') + kv('To‘lov', esc(r.payment_method || '—')) + kv('Masofa', r.distance_m ? (r.distance_m / 1000).toFixed(1) + ' km' : '—') + (r.surge && r.surge !== 1 ? kv('Surge', '×' + r.surge) : '')
      + (r.rating ? kv('Baho', r.rating + '★ ' + esc(r.rating_comment || '')) : '') + (r.sos_at ? kv('SOS', dt(r.sos_at)) : '') + (r.ridecheck ? kv('RideCheck', esc(r.ridecheck.kind + ' · ' + (r.ridecheck.answer || 'javobsiz'))) : ''));
  }).catch((e) => toast(e.message, 'error'));
}
function order(id) {
  api('GET', 'orders/' + id).then((j) => {
    const o = j.order;
    modal('<div class="d" style="font-size:24px;font-weight:800;display:flex;gap:10px;align-items:center">' + esc(o.number) + ' ' + stPill(o.status) + '</div><div style="color:var(--t2);margin-top:4px">' + esc(o.restaurant) + ' · ' + tel(o.restaurant_phone) + '</div>'
      + '<div class="lbl" style="margin-top:16px">Taomlar</div>' + o.items.map((i) => kv(i.qty + ' × ' + esc(i.name) + (i.options ? ' <span style="color:var(--t3)">(' + esc(i.options) + ')</span>' : ''), sum(i.unit_price * i.qty))).join('')
      + '<div class="lbl" style="margin-top:12px">Hisob</div>' + kv('Taomlar', sum(o.subtotal)) + kv('Yetkazish', sum(o.delivery_fee)) + (o.service_fee ? kv('Xizmat', sum(o.service_fee)) : '') + (o.discount ? kv('Chegirma', '−' + sum(o.discount)) : '') + (o.tip ? kv('Choy puli', sum(o.tip)) : '') + kv('<b style="color:var(--t1)">Jami</b>', sum(o.total))
      + '<div class="lbl" style="margin-top:12px">Yetkazish</div>' + kv('Manzil', esc(o.address || '—')) + kv('Vaqt', dt(o.created_at)) + (o.cancel_reason ? kv('Bekor qilish sababi', esc(o.cancel_reason)) : ''));
  }).catch((e) => toast(e.message, 'error'));
}
function search() {
  const q = $('sq').value.trim();
  if (q.length < 3) return toast('Kamida 3 belgi yozing', 'search');
  api('GET', 'users?q=' + encodeURIComponent(q)).then((j) => {
    if (!j.users.length) return toast('Topilmadi', 'search_off');
    if (j.users.length === 1) return openUser(j.users[0].id);
    modal('<div class="d" style="font-size:22px;font-weight:800">Topilganlar · ' + j.users.length + '</div><div style="margin:10px -8px 0">' + j.users.map((u) => '<div class="row" data-u="' + u.id + '" style="display:flex;gap:12px;align-items:center"><div class="av">' + esc(ini(u.name || '#')) + '</div><div><b>' + esc(u.name || 'Ismsiz') + '</b><div class="r2">+' + esc(u.phone) + '</div></div></div>').join('') + '</div>');
    document.querySelectorAll('[data-u]').forEach((b) => { b.onclick = () => { closeModal(); openUser(+b.dataset.u); }; });
  }).catch((e) => toast(e.message, 'error'));
}
$('sq').onkeydown = (e) => { if (e.key === 'Enter') search(); };
if (T) start();
</script></body></html>`;
