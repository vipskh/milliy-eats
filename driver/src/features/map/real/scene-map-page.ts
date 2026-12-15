// The web page behind the real map (RealMap.tsx puts it in a WebView): MapLibre GL drawing OpenStreetMap data (map-style.ts),
// the pickup and the drop-off as marks with labels, the route on real roads (the API's /route, an OSRM server) and the taxi,
// driving along that route. Derived from Xurmo's own delivery and taxi maps (taxi/src/map). Pure: it only builds the page's text.
//
// The app tells the page what to show with window.setScene(scene), whenever the ride changes:
//   mode   'home' | 'choose' | 'pickup' | 'finding' | 'arriving' | 'trip'  (the ride phases of the app)
//   pickup, dest, driver   [lng, lat] or null (driver: where the car starts in 'arriving' and 'trip')
//   labels { pickup, dest, driver }  texts on the marks ('' = none)
//   pad    the height in px of the ride sheet over the bottom of the map: the map is framed above it
// and moves the car with window.moveDriver(lat, lng). The page reports { type: 'ready' } when the map is up, and
// { type: 'route', mode, coords, distance, duration } for every road it draws (coords: [[lng, lat], ...]).
import { MAPLIBRE_CSS, MAPLIBRE_JS } from './maplibre-assets';
import { MAP_STYLE } from './map-style';

export type LngLat = [number, number];
export type Scene = {
  mode: 'home' | 'choose' | 'pickup' | 'finding' | 'arriving' | 'trip';
  /** A stop on the way (Add stop): the road goes through it. */
  via?: LngLat | null;
  pickup: LngLat;
  dest: LngLat | null;
  driver: LngLat | null;
  labels: { pickup: string; dest: string; driver: string };
  pad: number;
};

// a script inside a page must not contain the closing tag of its own element
const MAPLIBRE_JS_SAFE = MAPLIBRE_JS.replace(/<\/script/gi, '<\\/script');

const STYLE_CSS = `
html,body,#map{height:100%;margin:0;background:#f1eee8}.maplibregl-ctrl-attrib{display:none}
.mk{position:relative;width:18px;height:18px}
.dot{width:18px;height:18px;border-radius:50%;background:#1DB954;border:4px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45);box-sizing:border-box}
.dot.sq{border-radius:3px;background:#111}
.dot.me{background:#2F6BFF}
.lbl{position:absolute;left:50%;bottom:26px;transform:translateX(-50%);white-space:nowrap;background:#fff;color:#111;font:600 12px system-ui,sans-serif;padding:5px 9px;border-radius:8px;box-shadow:0 1px 5px rgba(0,0,0,.3)}
.pulse{position:absolute;left:-12px;top:-12px;width:42px;height:42px;border-radius:50%;background:rgba(29,185,84,.35);animation:pulse 1.6s ease-out infinite}
@keyframes pulse{0%{transform:scale(.3);opacity:.8}100%{transform:scale(2.4);opacity:0}}
`;

const SCRIPT = `
var S = CONFIG.scene
var map = new maplibregl.Map({ container: 'map', style: CONFIG.style, center: S.pickup, zoom: 15, pitch: 0, attributionControl: false, dragRotate: false, pitchWithRotate: false })
map.touchZoomRotate.disableRotation()

function post(p) {
  var text = JSON.stringify(p)
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text)
  else if (window.parent !== window) window.parent.postMessage(text, '*')
}

// ---- marks: a dot for the pickup (a blue one when it is only "you are here"), a dark square for the drop-off, labels on both
function el(html) { var d = document.createElement('div'); d.className = 'mk'; d.innerHTML = html; return d }
var pickupEl = el('<div class="pulse"></div><div class="dot"></div><div class="lbl"></div>')
var dropEl = el('<div class="dot sq"></div><div class="lbl"></div>')
var pickupMark = new maplibregl.Marker({ element: pickupEl })
var dropMark = new maplibregl.Marker({ element: dropEl })
var viaMark = new maplibregl.Marker({ element: el('<div class="dot" style="background:#8A929C"></div>') })
var viaPassed = false
function setLabel(node, text) { var l = node.querySelector('.lbl'); l.textContent = text || ''; l.style.display = text ? 'block' : 'none' }
function marks() {
  var m = S.mode
  var me = m === 'home'
  pickupEl.querySelector('.dot').className = me ? 'dot me' : 'dot'
  var pulse = pickupEl.querySelector('.pulse')
  pulse.style.display = m === 'finding' || me ? 'block' : 'none'
  pulse.style.background = me ? 'rgba(47,107,255,.3)' : 'rgba(29,185,84,.35)'
  setLabel(pickupEl, S.labels.pickup)
  pickupMark.setLngLat(S.pickup).addTo(map)
  if (S.dest && (m === 'choose' || m === 'arriving' || m === 'trip')) { setLabel(dropEl, S.labels.dest); dropMark.setLngLat(S.dest).addTo(map) } else dropMark.remove()
  if (S.via && (m === 'choose' || m === 'trip') && !viaPassed) viaMark.setLngLat(S.via).addTo(map); else viaMark.remove()
  // the pickup mark goes once the passenger is in the car
  if (m === 'trip') pickupMark.remove()
}

// ---- the car: a taxi from above, nose up, turned to the way it goes; it grows a little with the map
var CAR_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 48"><rect x="2" y="1.5" width="20" height="45" rx="9" fill="#FFC400" stroke="#9A7400" stroke-width="1"/>'
  + '<rect x="5" y="10" width="14" height="8" rx="3" fill="#2B2B2B"/><rect x="5.5" y="19" width="13" height="10" rx="2" fill="#FFD84D"/><rect x="5" y="30" width="14" height="7" rx="3" fill="#2B2B2B"/>'
  + '<rect x="4.5" y="3" width="4" height="2" rx="1" fill="#fff"/><rect x="15.5" y="3" width="4" height="2" rx="1" fill="#fff"/>'
  + '<rect x="4.5" y="43" width="4" height="2" rx="1" fill="#E53935"/><rect x="15.5" y="43" width="4" height="2" rx="1" fill="#E53935"/></svg>'
var img = document.createElement('img')
img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(CAR_SVG)
img.style.cssText = 'display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))'
var car = new maplibregl.Marker({ element: img, rotationAlignment: 'map', pitchAlignment: 'map' })
// the car's label does not turn with the car, so it is a mark of its own that follows it
var carLabelEl = el('<div class="lbl" style="bottom:34px"></div>')
carLabelEl.style.width = '0px'; carLabelEl.style.height = '0px'
var carLabel = new maplibregl.Marker({ element: carLabelEl })
function sizeCar() {
  var h = Math.min(96, Math.max(28, 44 * Math.pow(2, (map.getZoom() - 15) * 0.6)))
  img.style.height = h + 'px'
  img.style.width = (h / 2) + 'px'
}
map.on('zoom', sizeCar)
sizeCar()
var heading = 0
function turn(to) {
  // the short way round: from 350 to 10 degrees is 20 degrees, not 340
  heading += ((to - heading + 540) % 360) - 180
  car.setRotation(heading)
}

// ---- geometry, in metres on a flat plane around the point (good for a town)
function metres(a, b) {
  var k = 111320, dy = (b[1] - a[1]) * k, dx = (b[0] - a[0]) * k * Math.cos(a[1] * Math.PI / 180)
  return Math.sqrt(dx * dx + dy * dy)
}
function bearing(a, b) {
  var r = Math.PI / 180, dl = (b[0] - a[0]) * r
  var y = Math.sin(dl) * Math.cos(b[1] * r)
  var x = Math.cos(a[1] * r) * Math.sin(b[1] * r) - Math.sin(a[1] * r) * Math.cos(b[1] * r) * Math.cos(dl)
  return (Math.atan2(y, x) / r + 360) % 360
}
// where on the route a point is: the nearest spot on the line, how far it is from it and the segment it is on
function nearest(coords, p) {
  var best = null, k = 111320, cos = Math.cos(p[1] * Math.PI / 180)
  for (var i = 1; i < coords.length; i++) {
    var a = coords[i - 1], b = coords[i]
    var ax = (a[0] - p[0]) * k * cos, ay = (a[1] - p[1]) * k, bx = (b[0] - p[0]) * k * cos, by = (b[1] - p[1]) * k
    var dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy
    var t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0
    var px = ax + dx * t, py = ay + dy * t, d = Math.sqrt(px * px + py * py)
    if (!best || d < best.d) best = { d: d, seg: i, t: t, point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
  }
  return best
}

// ---- the roads
var route = null          // the road being driven: { coords, distance, duration }
var planned = null        // the planned trip, faint, while the car is on its way to the pickup
var progress = null       // where the car is on the route: { seg, point }
var asked = 0, askedPlanned = 0, ready = false
function stops() {
  var s = []
  var via = S.via && !viaPassed ? S.via : null
  if (S.mode === 'choose') { s.push(S.pickup); if (via) s.push(via); if (S.dest) s.push(S.dest) }
  else if (S.mode === 'arriving') { if (driverPos) s.push(driverPos); s.push(S.pickup) }
  else if (S.mode === 'trip') { if (driverPos) s.push(driverPos); if (via) s.push(via); if (S.dest) s.push(S.dest) }
  return s
}
map.on('load', function () {
  map.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  map.addSource('planned', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  map.addSource('straight', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  map.addLayer({ id: 'planned-line', type: 'line', source: 'planned', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#9AA0A6', 'line-width': 4, 'line-dasharray': [1.2, 1.6] } }, 'boundary')
  map.addLayer({ id: 'route-case', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 9 } }, 'boundary')
  map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#111', 'line-width': 5 } }, 'boundary')
  map.addLayer({ id: 'straight-line', type: 'line', source: 'straight', paint: { 'line-color': '#111', 'line-width': 3, 'line-opacity': 0.7, 'line-dasharray': [2, 2] } }, 'boundary')
  ready = true
  map.on('error', function (e) { post({ type: 'log', msg: 'map error ' + (e && e.error && e.error.message) }) })
  post({ type: 'ready' })
  applyScene(null)
})
function draw() {
  if (!ready) return
  var remaining = route ? route.coords : []
  if (route && progress) remaining = [progress.point].concat(route.coords.slice(progress.seg))
  map.getSource('route').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: remaining.length > 1 ? remaining : [[0, 0], [0, 0]] } })
  map.getSource('planned').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: planned ? planned.coords : [[0, 0], [0, 0]] } })
  var s = stops()
  map.getSource('straight').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: !route && s.length > 1 ? s : [[0, 0], [0, 0]] } })
}
// the map framed above the ride sheet
function frame() {
  var m = S.mode, padding = { top: 90, left: 40, right: 40, bottom: S.pad + 40 }
  // a trip with no destination: the map stays on the car
  if (m === 'trip' && !S.dest) { map.easeTo({ center: driverPos || S.pickup, zoom: 16, padding: { top: 0, left: 0, right: 0, bottom: S.pad }, duration: 700 }); return }
  if (m === 'home' || m === 'pickup' || m === 'finding') {
    map.easeTo({ center: S.pickup, zoom: m === 'home' ? 15.4 : m === 'pickup' ? 17 : 16.2, padding: { top: 0, left: 0, right: 0, bottom: S.pad }, duration: 700 })
    return
  }
  var pts = []
  if (route) pts = pts.concat(route.coords)
  else pts = pts.concat(stops())
  if (planned) pts = pts.concat(planned.coords)
  if (S.pickup && m !== 'trip') pts.push(S.pickup)
  if (S.dest) pts.push(S.dest)
  if (driverPos) pts.push(driverPos)
  if (pts.length < 2) return
  var b = new maplibregl.LngLatBounds(pts[0], pts[0])
  pts.forEach(function (p) { b.extend(p) })
  // TEMPORARY: why is the framing off?
  post({ type: 'log', msg: 'frame ' + m + ' pts ' + pts.length + ' route ' + (route ? route.coords.length : 0) + ' planned ' + (planned ? planned.coords.length : 0) + ' bounds ' + b.toArray().join(',') + ' pad ' + S.pad + ' box ' + map.getContainer().clientWidth + 'x' + map.getContainer().clientHeight + ' zoom ' + map.getZoom().toFixed(1) })
  try { map.fitBounds(b, { padding: padding, maxZoom: 16, duration: 700 }) } catch (e) { post({ type: 'log', msg: 'fitBounds failed ' + e }) }
}
// the answer to a request for the road through some stops: { coords, distance, duration }, or null when there is none
function routeRequest(s) {
  if (s.length < 2) return Promise.resolve(null)
  // six decimals are about ten centimetres; a phone's GPS gives fifteen
  return fetch(CONFIG.routeBase + s.map(function (p) { return p[0].toFixed(6) + ',' + p[1].toFixed(6) }).join(';'))
    .then(function (r) { return r.json() })
    .then(function (j) {
      if (!j || j.code !== 'Ok') return null
      var r = j.routes[0]
      return { coords: r.geometry.coordinates, distance: r.distance, duration: r.duration }
    })
    .catch(function () { return null })
}
function loadRoute(andFrame) {
  var s = stops(), mine = ++asked, mode = S.mode
  loadPlanned()
  if (s.length < 2) { route = null; progress = null; draw(); if (andFrame) frame(); return }
  routeRequest(s).then(function (found) {
    if (mine !== asked) return
    route = found
    progress = null
    shownSeg = null
    if (route && driverPos) {
      progress = nearest(route.coords, driverPos)
      // put the car on the road, facing the way the route goes
      if (progress.d <= 60) place(progress.point, bearing(route.coords[progress.seg - 1], route.coords[progress.seg]), progress.seg)
    }
    draw()
    post({ type: 'route', mode: mode, coords: route ? route.coords : null, distance: route ? route.distance : null, duration: route ? route.duration : null })
    if (andFrame) frame()
  })
}
function loadPlanned() {
  var mine = ++askedPlanned
  if (S.mode !== 'arriving' || !S.dest) { planned = null; draw(); return }
  routeRequest(S.via ? [S.pickup, S.via, S.dest] : [S.pickup, S.dest]).then(function (found) {
    if (mine !== askedPlanned) return
    planned = found
    draw()
    if (found) frame()
  })
}

// ---- the car: kept on the route line while it is close to it, gliding along the road to each new position
var glide = null, shown = null, shownSeg = null, carOn = false, driverPos = null
function place(p, to, seg) {
  shown = p
  shownSeg = seg === undefined ? null : seg
  car.setLngLat(p)
  carLabel.setLngLat(p)
  if (!carOn) { car.addTo(map); carLabel.addTo(map); carOn = true }
  if (to !== null) turn(to)
}
function hideCar() {
  if (glide) { cancelAnimationFrame(glide); glide = null }
  car.remove(); carLabel.remove(); carOn = false; shown = null; shownSeg = null; driverPos = null
}
// the heading eases round instead of snapping, so a corner is a smooth curve: the gap closes by two thirds every 0.2 s
function easeTo(to, ms) {
  var diff = ((to - heading + 540) % 360) - 180
  heading += diff * (1 - Math.exp(-ms / 200))
  car.setRotation(heading)
  return Math.abs(diff)
}
// called from the app with every new position of the car
window.moveDriver = function (lat, lng) {
  var raw = [lng, lat], target = raw, seg = null, n = null
  if (S.via && !viaPassed && metres(raw, S.via) < 120) { viaPassed = true; viaMark.remove() }
  if (S.mode === 'trip' && !S.dest && ready) map.easeTo({ center: raw, duration: 900 })
  if (route && (S.mode === 'arriving' || S.mode === 'trip')) {
    n = nearest(route.coords, raw)
    if (n.d <= 60) { target = n.point; seg = n.seg }
  }
  var from = shown
  driverPos = raw
  // a fix a few metres behind the car on the same road is the GPS wavering, not the car going back
  if (from && seg !== null && shownSeg !== null && metres(from, target) < 25 &&
      (seg < shownSeg || (seg === shownSeg && metres(route.coords[seg - 1], target) < metres(route.coords[seg - 1], from)))) return
  if (n && seg !== null) progress = n
  if (!from) { place(target, seg !== null ? bearing(route.coords[seg - 1], route.coords[seg]) : null, seg); draw(); return }
  if (glide) { cancelAnimationFrame(glide); glide = null }
  // the way there: along the road, through every corner between the two, never across one; every piece of it has its own heading
  var way = [from], segs = [], heads = []
  if (seg !== null && shownSeg !== null && seg >= shownSeg) {
    for (var i = shownSeg; i < seg; i++) way.push(route.coords[i])
    way.push(target)
    for (var j = 0; j < way.length - 1; j++) { segs.push(shownSeg + j); heads.push(bearing(route.coords[shownSeg + j - 1], route.coords[shownSeg + j])) }
  } else {
    way.push(target)
    segs.push(seg)
    heads.push(seg !== null ? bearing(route.coords[seg - 1], route.coords[seg]) : (metres(from, target) > 4 ? bearing(from, target) : null))
  }
  var cum = [0]
  for (var k = 1; k < way.length; k++) cum.push(cum[k - 1] + metres(way[k - 1], way[k]))
  var total = cum[cum.length - 1], aim = heads[heads.length - 1]
  if (total < 1) { draw(); return }
  var start = null, last = null
  function step(now) {
    if (start === null) { start = now; last = now }
    var d = Math.min(1, (now - start) / 900) * total, q = 1
    while (q < cum.length - 1 && cum[q] < d) q++
    var a = way[q - 1], b = way[q], u = (d - cum[q - 1]) / ((cum[q] - cum[q - 1]) || 1)
    shown = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]
    shownSeg = segs[q - 1]
    car.setLngLat(shown)
    carLabel.setLngLat(shown)
    // the heading of the piece of road it is on: it starts to turn when it reaches the corner, not before
    var left = heads[q - 1] !== null ? easeTo(heads[q - 1], now - last) : 0
    last = now
    if (d < total) { glide = requestAnimationFrame(step); return }
    draw()
    // the turn at the last corner may still be on its way
    glide = aim !== null && left > 1 ? requestAnimationFrame(settle) : null
  }
  function settle(now) {
    glide = easeTo(aim, now - last) > 1 ? requestAnimationFrame(settle) : null
    last = now
  }
  glide = requestAnimationFrame(step)
}

// ---- the ride moved on (or only its labels changed)
function applyScene(next) {
  var prev = S
  if (next) S = next
  var modeChanged = !next || prev.mode !== S.mode
  var placesChanged = !next || prev.pickup[0] !== S.pickup[0] || prev.pickup[1] !== S.pickup[1] || String(prev.dest) !== String(S.dest) || String(prev.via) !== String(S.via)
  marks()
  var label = S.labels.driver
  var l = carLabelEl.querySelector('.lbl')
  l.textContent = label || ''
  l.style.display = label ? 'block' : 'none'
  if (modeChanged) {
    if (S.mode === 'arriving' || S.mode === 'trip') {
      hideCar()
      driverPos = S.driver
      if (S.driver) place(S.driver, null)
    } else hideCar()
    route = null; progress = null; planned = null
    draw()
    if (S.mode === 'choose' || S.mode === 'arriving' || S.mode === 'trip') loadRoute(true)
    else { loadPlanned(); frame() }
  } else if (placesChanged) {
    route = null; progress = null
    draw()
    loadRoute(true)
  } else if (next && Math.abs(prev.pad - S.pad) > 24) frame()
}
window.setScene = function (next) { if (ready) applyScene(next); else S = next }
`;

/** The page's text. `routeBase` is the API's /route address, ending with a slash. */
export function sceneMapPage(scene: Scene, routeBase: string): string {
  const config = { style: MAP_STYLE, routeBase, scene };
  return `<!doctype html><html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>${MAPLIBRE_CSS}</style>
<style>${STYLE_CSS}</style>
</head><body><div id="map"></div>
<script>${MAPLIBRE_JS_SAFE}</script>
<script>var CONFIG = ${JSON.stringify(config)};${SCRIPT}</script></body></html>`;
}
