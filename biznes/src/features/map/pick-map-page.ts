// The web page behind the "place on the map" screen: the same MapLibre map and OpenStreetMap style as the driver's map, with nothing
// on it. The pin is drawn by the app over the middle of the map; the page only says where the middle is after every move
// ({t:'center', lat, lng}) and that a move started ({t:'move'}). window.goTo(lng, lat) moves the map there.
import { MAPLIBRE_CSS, MAPLIBRE_JS } from './maplibre-assets';
import { MAP_STYLE } from './map-style';

const MAPLIBRE_JS_SAFE = MAPLIBRE_JS.replace(/<\/script/gi, '<\\/script');

const SCRIPT = `
var map = new maplibregl.Map({ container: 'map', style: CONFIG.style, center: CONFIG.center, zoom: CONFIG.zoom, attributionControl: false, dragRotate: false, pitchWithRotate: false })
map.touchZoomRotate.disableRotation()
function post(p) { var t = JSON.stringify(p); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(t) }
function centre() { var c = map.getCenter(); post({ t: 'center', lat: c.lat, lng: c.lng }) }
map.on('movestart', function () { post({ t: 'move' }) })
map.on('moveend', centre)
map.on('load', centre)
window.goTo = function (lng, lat) { map.easeTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 16), duration: 600 }) }
`;

export function pickMapPage(center: [number, number], zoom: number): string {
  const config = { style: MAP_STYLE, center, zoom };
  return `<!doctype html><html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>${MAPLIBRE_CSS}</style>
<style>html,body,#map{height:100%;margin:0;background:#f1eee8}.maplibregl-ctrl-attrib{display:none}</style>
</head><body><div id="map"></div>
<script>${MAPLIBRE_JS_SAFE}</script>
<script>var CONFIG = ${JSON.stringify(config)};${SCRIPT}</script></body></html>`;
}
