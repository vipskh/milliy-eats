/**
 * The map page: Yandex Maps JavaScript API 3.0 (a vector map) in a WebView, for every map of the apps. One page, driven by the app with
 * `window.setScene(scene)` (what the ride is doing: home / choose / pickup / finding / arriving / trip / pick) and
 * `window.moveDriver(lat, lng)` (where the car is). It tells the app `ready`, `center` (the place under the pin after the person moved the
 * map) and `error` (the page could not start: a key Yandex does not accept, no network).
 *
 * The Yandex key must be one for "JavaScript API" with an HTTP Referer restriction naming the address the page is given (MAP_ORIGIN).
 * Yandex's own logo and copyright stay on the map: the free licence does not allow tracking vehicles in real time, the commercial one does.
 */
export type LngLat = [number, number];
export type Scene = {
  mode: 'home' | 'choose' | 'pickup' | 'finding' | 'arriving' | 'trip' | 'pick';
  pickup: LngLat;
  dest: LngLat | null;
  via: LngLat | null;
  driver: LngLat | null;
  labels: { pickup: string; dest: string; driver: string };
  /** The height (px) of the sheet over the bottom of the map: things are framed and centred in what is left above it. */
  pad: number;
  /** Changes whenever the map has to go back to the pickup (the recenter button, a searched address). */
  focus: number;
};

/** What is hidden on the map: the points of interest (shops, organisations) and the transport stops. */
const HIDE = ['poi', 'transit'];

const CAR_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 48"><rect x="2" y="1.5" width="20" height="45" rx="9" fill="#FFC400" stroke="#9A7400" stroke-width="1"/>' +
  '<rect x="5" y="10" width="14" height="8" rx="3" fill="#2B2B2B"/><rect x="5.5" y="19" width="13" height="10" rx="2" fill="#FFD84D"/><rect x="5" y="30" width="14" height="7" rx="3" fill="#2B2B2B"/>' +
  '<rect x="4.5" y="3" width="4" height="2" rx="1" fill="#fff"/><rect x="15.5" y="3" width="4" height="2" rx="1" fill="#fff"/>' +
  '<rect x="4.5" y="43" width="4" height="2" rx="1" fill="#E53935"/><rect x="15.5" y="43" width="4" height="2" rx="1" fill="#E53935"/></svg>';

const CSS = `
html,body,#map{height:100%;margin:0;background:#f1eee8}
.m{position:relative;width:0;height:0}
.dot{position:absolute;left:-9px;top:-9px;width:18px;height:18px;border-radius:50%;border:4px solid #fff;box-sizing:border-box;box-shadow:0 1px 4px rgba(0,0,0,.45)}
.sq{position:absolute;left:-8px;top:-8px;width:16px;height:16px;border-radius:3px;border:3px solid #fff;box-sizing:border-box;background:#111;box-shadow:0 1px 4px rgba(0,0,0,.45)}
.pulse{position:absolute;left:-21px;top:-21px;width:42px;height:42px;border-radius:50%;animation:pulse 1.6s ease-out infinite}
@keyframes pulse{0%{transform:scale(.3);opacity:.8}100%{transform:scale(2.4);opacity:0}}
.lbl{position:absolute;left:0;bottom:16px;transform:translateX(-50%);white-space:nowrap;background:#fff;color:#111;font:600 12px system-ui,sans-serif;padding:5px 9px;border-radius:8px;box-shadow:0 1px 5px rgba(0,0,0,.3)}
.car{position:absolute;left:-12px;top:-24px;width:24px;height:48px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
.car img{width:24px;height:48px;display:block}
.mpin{position:absolute;left:0;top:0}
.mpin i{position:absolute;left:-15px;top:-46px;width:30px;height:30px;border-radius:50%;background:#111;border:4px solid #fff;box-sizing:border-box;box-shadow:0 2px 6px rgba(0,0,0,.35)}
.mpin b{position:absolute;left:-4px;top:-35px;width:8px;height:8px;border-radius:50%;background:#C6F432}
.mpin s{position:absolute;left:-1.5px;top:-17px;width:3px;height:16px;background:#111}
.mpin u{position:absolute;left:-5px;top:-3px;width:10px;height:5px;border-radius:50%;background:rgba(0,0,0,.3)}
#pin{position:absolute;left:50%;top:50%;width:0;height:0;z-index:1000;pointer-events:none;display:none}
#pin i{position:absolute;left:-15px;top:-46px;width:30px;height:30px;border-radius:50%;background:#111;border:4px solid #fff;box-sizing:border-box;box-shadow:0 2px 6px rgba(0,0,0,.35)}
#pin b{position:absolute;left:-4px;top:-35px;width:8px;height:8px;border-radius:50%;background:#C6F432}
#pin s{position:absolute;left:-1.5px;top:-17px;width:3px;height:16px;background:#111}
#pin u{position:absolute;left:-5px;top:-3px;width:10px;height:5px;border-radius:50%;background:rgba(0,0,0,.3)}
`;

const SCRIPT = `
var S = CONFIG.scene, PAD = S.pad || 0, map = null, Y = null, ready = false
var marks = { pickup: null, dest: null, via: null, car: null }, routeFeat = null
var asked = 0, lastAsk = 0, carPos = null, heading = 0, glide = null, acting = false, still = false, lastFocus = S.focus
var pinEl = document.getElementById('pin'), carInner = null
function post(p) { var s = JSON.stringify(p); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s) }
function html(s) { var d = document.createElement('div'); d.innerHTML = s; return d.firstChild }
function isPin() { return S.mode === 'pickup' || S.mode === 'pick' }
function margin() { return isPin() ? [0, 0, PAD, 0] : [70, 30, PAD + 20, 30] }
function layout() {
  var m = margin()
  try { map.update({ margin: m }) } catch (e) { try { map.setMargin(m) } catch (e2) {} }
  // the pin stands in the middle of what is left inside the margins
  pinEl.style.display = isPin() ? 'block' : 'none'
  pinEl.style.top = Math.round((m[0] + (window.innerHeight - m[2])) / 2) + 'px'
}
function drop(name) { if (marks[name]) { try { map.removeChild(marks[name]) } catch (e) {} marks[name] = null } }
function put(name, p, inner) {
  drop(name)
  if (!p) return
  marks[name] = new Y.YMapMarker({ coordinates: p }, html('<div class="m">' + inner + '</div>'))
  map.addChild(marks[name])
}
function lbl(t) { return t ? '<div class="lbl">' + t + '</div>' : '' }
function dot(color, pulse, label) { return (pulse ? '<div class="pulse" style="background:' + pulse + '"></div>' : '') + '<div class="dot" style="background:' + color + '"></div>' + lbl(label) }
function bearing(a, b) { var r = Math.PI / 180, dl = (b[0] - a[0]) * r, y = Math.sin(dl) * Math.cos(b[1] * r), x = Math.cos(a[1] * r) * Math.sin(b[1] * r) - Math.sin(a[1] * r) * Math.cos(b[1] * r) * Math.cos(dl); return (Math.atan2(y, x) / r + 360) % 360 }
function showCar(p) {
  if (!p) { drop('car'); carPos = null; return }
  if (!marks.car) {
    var e = html('<div class="m"><div class="car"><img src="' + CONFIG.car + '"></div></div>')
    carInner = e.querySelector('.car')
    marks.car = new Y.YMapMarker({ coordinates: p }, e)
    map.addChild(marks.car)
  }
  carPos = p
}
// the car glides to each new position (the phone reports every few seconds), turned the way it goes
function moveCar(p) {
  if (!carPos || !marks.car) { showCar(p); return }
  var from = carPos, to = p
  if (Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]) > 1e-7) { heading = bearing(from, to); if (carInner) carInner.style.transform = 'rotate(' + heading + 'deg)' }
  if (glide) cancelAnimationFrame(glide)
  var t0 = null
  function step(now) {
    if (t0 === null) t0 = now
    var u = Math.min(1, (now - t0) / 900)
    marks.car.update({ coordinates: [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u] })
    if (u < 1) glide = requestAnimationFrame(step); else carPos = to
  }
  glide = requestAnimationFrame(step)
}
function stops() {
  var s = []
  if (S.mode === 'choose') { s.push(S.pickup); if (S.via) s.push(S.via); if (S.dest) s.push(S.dest) }
  else if (S.mode === 'arriving') { if (carPos) s.push(carPos); s.push(S.pickup) }
  else if (S.mode === 'trip') { if (carPos) s.push(carPos); if (S.via) s.push(S.via); if (S.dest) s.push(S.dest) }
  return s
}
function clearRoute() { if (routeFeat) { try { map.removeChild(routeFeat) } catch (e) {} routeFeat = null } }
function drawRoute(coords) {
  clearRoute()
  routeFeat = new Y.YMapFeature({ geometry: { type: 'LineString', coordinates: coords }, style: { stroke: [{ color: '#FFFFFF', width: 7 }, { color: '#1A1A1A', width: 4 }] } })
  map.addChild(routeFeat)
}
function go(loc, ms) { loc.duration = ms; still = true; map.setLocation(loc) }
function fit(extra) {
  var pts = stops().concat(extra || [])
  if (pts.length < 2) { go({ center: S.pickup, zoom: 16 }, 400); return }
  var x0 = 180, x1 = -180, y0 = 90, y1 = -90
  pts.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]) })
  go({ bounds: [[x0, y0], [x1, y1]] }, 400)
}
function loadRoute(andFit) {
  var s = stops(), mine = ++asked; lastAsk = Date.now()
  if (s.length < 2) { clearRoute(); if (andFit) fit(); return }
  fetch(CONFIG.routeBase + s.map(function (p) { return p[0].toFixed(6) + ',' + p[1].toFixed(6) }).join(';')).then(function (r) { return r.json() }).then(function (j) {
    if (mine !== asked) return
    if (j && j.code === 'Ok') { var c = j.routes[0].geometry.coordinates; drawRoute(c); if (andFit) fit(c) } else if (andFit) fit()
  }).catch(function () { if (andFit) fit() })
}
function apply(next, first) {
  var prev = S; S = next
  if (typeof next.pad === 'number') PAD = next.pad
  layout()
  var m = S.mode
  // the pickup: "you are here" on the home map is the Milliy pin (as in the owner app), the pickup dot while a driver is sought or coming;
  // in the two pin modes the pin is the place
  put('pickup', m === 'home' ? S.pickup : (m === 'choose' || m === 'finding' || m === 'arriving') ? S.pickup : null, m === 'home' ? '<div class="mpin"><u></u><s></s><i></i><b></b></div>' + lbl(S.labels.pickup) : dot('#1DB954', m === 'finding' ? 'rgba(29,185,84,.35)' : '', S.labels.pickup))
  put('dest', S.dest && (m === 'choose' || m === 'arriving' || m === 'trip') ? S.dest : null, '<div class="sq"></div>' + lbl(S.labels.dest))
  put('via', S.via && (m === 'choose' || m === 'trip') ? S.via : null, dot('#8A929C', '', ''))
  var modeChanged = first || prev.mode !== m
  if (m === 'arriving' || m === 'trip') { if (modeChanged || !carPos) showCar(S.driver) } else showCar(null)
  if (m === 'choose' || m === 'arriving' || m === 'trip') {
    if (modeChanged || String(prev.dest) !== String(S.dest) || String(prev.via) !== String(S.via) || String(prev.pickup) !== String(S.pickup)) loadRoute(true)
  } else {
    clearRoute()
    var focusChanged = S.focus !== lastFocus
    if (modeChanged || focusChanged || String(prev.pickup) !== String(S.pickup) && !isPin()) go({ center: S.pickup, zoom: m === 'home' ? 15.4 : isPin() ? 17 : 16.2 }, first ? 0 : 500)
  }
  lastFocus = S.focus
}
window.setScene = function (next) { if (ready) apply(next, false); else S = next }
// the car is at a new position: it glides there, and the road ahead is asked for again now and then
window.moveDriver = function (lat, lng) {
  if (!ready) return
  var p = [lng, lat]
  if (!marks.car) showCar(p); else moveCar(p)
  if ((S.mode === 'arriving' || S.mode === 'trip') && Date.now() - lastAsk > 15000) { var keep = carPos; carPos = p; loadRoute(false); carPos = keep }
  if (S.mode === 'trip' && !S.dest) go({ center: p, zoom: 16 }, 900)
}
;(async function () {
  try {
    await ymaps3.ready
    Y = ymaps3
    map = new Y.YMap(document.getElementById('map'), { location: { center: S.pickup, zoom: isPin() ? 17 : 15 }, margin: margin(), behaviors: ['drag', 'pinchZoom', 'dblClick'], mode: 'vector' }, [
      new Y.YMapDefaultSchemeLayer({ customization: [{ tags: { any: CONFIG.hide }, stylers: [{ visibility: 'off' }] }] }),
      new Y.YMapDefaultFeaturesLayer({})
    ])
    // after the person moved the map (not after the app did) the place under the pin is reported
    map.addChild(new Y.YMapListener({ layer: 'any', onUpdate: function (e) {
      if (e.mapInAction) { if (!still) acting = true; return }
      if (still) { still = false; acting = false; return }
      if (acting) { acting = false; if (isPin()) post({ type: 'center', lat: e.location.center[1], lng: e.location.center[0] }) }
    } }))
    ready = true
    apply(S, true)
    post({ type: 'ready' })
  } catch (e) { post({ type: 'error', message: String((e && e.message) || e) }) }
})()
window.addEventListener('error', function (ev) { post({ type: 'error', message: String(ev.message || 'script error') }) })
`;

/** The page's text. `routeBase` is the route server's /route address (OSRM), ending with a slash. */
export function yandex3Page(key: string, scene: Scene, routeBase: string): string {
  const cfg = JSON.stringify({ scene, routeBase, hide: HIDE, car: 'data:image/svg+xml;utf8,' + encodeURIComponent(CAR_SVG) });
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>${CSS}</style>
<script src="https://api-maps.yandex.ru/v3/?apikey=${encodeURIComponent(key)}&lang=ru_RU"></script>
</head><body><div id="map"></div><div id="pin"><u></u><s></s><i></i><b></b></div>
<script>var CONFIG = ${cfg};${SCRIPT}</script></body></html>`;
}
