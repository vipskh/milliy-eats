// @ts-nocheck (plain JavaScript copied from the Xurmo delivery app)
// The map style of the Xurmo apps: OpenStreetMap data from OpenFreeMap's free vector tiles in a light, warm palette.
// Taken as it is from app/src/delivery/order-map-page.js, so the taxi map looks like the delivery map.
// The web page behind the order map (components/OrderMap.js puts it in a WebView): MapLibre GL drawing OpenStreetMap
// data from OpenFreeMap's free vector tiles in a light, warm palette (close to 2GIS), the restaurant and the customer
// as two dots, the route on real roads (the API's /route, our own OSRM server) and the courier as the delivery
// scooter (courier-marker.js), driving along that route. Without a route (the server is asleep or down) a straight
// dashed line joins the stops, as before.
// Pure: it only builds the page's text, so it can be opened in any browser to look at it.

const COLORS = {
  land: '#F1EEE8', grass: '#DCE8CC', park: '#CFE4BE', wood: '#CADFB7', water: '#BBDCF1', building: '#EDE8DF', buildingLine: '#DCD5C9', residential: '#E3ECD8', bus: '#3D8BFF',
  industrial: '#E9E5DE', commercial: '#F0E7DA', cemetery: '#D6E3CA', school: '#F2E9E2', pitch: '#D9E8C8',
  roadCase: '#D8D1C6', road: '#FFFFFF', mainCase: '#E3C77A', main: '#FDEBB0', path: '#CBC4B8',
  text: '#3B3B3B', textSoft: '#6B6B6B', halo: '#FFFFFF', waterText: '#5F93B8'
}

const NAME = ['coalesce', ['get', 'name:uz'], ['get', 'name:latin'], ['get', 'name']]
const grow = (...stops) => ['interpolate', ['exponential', 1.4], ['zoom'], ...stops]
const classes = (list) => ['in', ['get', 'class'], ['literal', list]]
const road = (id, list, color, width) => ({
  id,
  type: 'line',
  source: 'omt',
  'source-layer': 'transportation',
  filter: ['all', classes(list), ['!=', ['get', 'brunnel'], 'tunnel']],
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': color, 'line-width': width }
})
const fill = (id, layer, filter, color, extra = {}) => ({
  id,
  type: 'fill',
  source: 'omt',
  'source-layer': layer,
  ...(filter ? { filter } : {}),
  paint: { 'fill-color': color, ...extra }
})

const MAIN = ['motorway', 'trunk', 'primary']
const MID = ['secondary', 'tertiary']
const SMALL = ['minor', 'service', 'busway']

const STYLE = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  light: { anchor: 'viewport', color: '#ffffff', intensity: 0.3, position: [1.15, 200, 45] },
  sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': COLORS.land } },
    fill('residential', 'landuse', ['==', ['get', 'class'], 'residential'], COLORS.residential),
    fill('grass', 'landcover', classes(['grass', 'farmland']), COLORS.grass, { 'fill-opacity': 0.7 }),
    fill('wood', 'landcover', ['==', ['get', 'class'], 'wood'], COLORS.wood, { 'fill-opacity': 0.8 }),
    fill('industrial', 'landuse', classes(['industrial', 'railway', 'garages']), COLORS.industrial),
    fill('commercial', 'landuse', classes(['commercial', 'retail']), COLORS.commercial),
    fill('school', 'landuse', classes(['school', 'hospital', 'kindergarten', 'university']), COLORS.school),
    fill('pitch', 'landuse', classes(['pitch', 'playground', 'stadium', 'track']), COLORS.pitch),
    fill('cemetery', 'landuse', ['==', ['get', 'class'], 'cemetery'], COLORS.cemetery),
    fill('park', 'park', null, COLORS.park),
    fill('water', 'water', null, COLORS.water),
    { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': COLORS.water, 'line-width': grow(8, 0.6, 16, 3) } },
    { ...fill('building', 'building', null, COLORS.building, { 'fill-outline-color': COLORS.buildingLine }), minzoom: 14, maxzoom: 15 },
    {
      id: 'building-3d', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 15,
      paint: {
        'fill-extrusion-color': COLORS.building,
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 16, 0, 17.8, ['coalesce', ['get', 'render_height'], 6]],
        'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 16, 0, 17.8, ['coalesce', ['get', 'render_min_height'], 0]],
        'fill-extrusion-opacity': 0.95
      }
    },
    {
      id: 'path', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 15, filter: classes(['path', 'track', 'pedestrian']),
      paint: { 'line-color': COLORS.path, 'line-width': grow(15, 0.8, 19, 2), 'line-dasharray': [2, 1.5] }
    },
    road('road-small-case', SMALL, COLORS.roadCase, grow(13, 1.2, 17, 8, 20, 22)),
    road('road-mid-case', MID, COLORS.roadCase, grow(10, 1.2, 14, 4, 17, 11, 20, 28)),
    road('road-main-case', MAIN, COLORS.mainCase, grow(6, 0.8, 10, 2.5, 14, 6, 17, 14, 20, 32)),
    road('road-small', SMALL, COLORS.road, grow(13, 0.6, 17, 6, 20, 19)),
    road('road-mid', MID, COLORS.road, grow(10, 0.6, 14, 2.6, 17, 9, 20, 25)),
    road('road-main', MAIN, COLORS.main, grow(6, 0.4, 10, 1.6, 14, 4.4, 17, 12, 20, 29)),
    {
      id: 'boundary', type: 'line', source: 'omt', 'source-layer': 'boundary', filter: ['<=', ['get', 'admin_level'], 4],
      paint: { 'line-color': '#C7A6C9', 'line-width': 1, 'line-dasharray': [4, 2] }
    },
    {
      id: 'road-names', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 14.5,
      layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': ['Noto Sans Regular'], 'text-size': grow(14, 10, 18, 13) },
      paint: { 'text-color': COLORS.textSoft, 'text-halo-color': COLORS.halo, 'text-halo-width': 1.6 }
    },
    {
      id: 'housenumbers', type: 'symbol', source: 'omt', 'source-layer': 'housenumber', minzoom: 16,
      layout: { 'text-field': ['get', 'housenumber'], 'text-font': ['Noto Sans Regular'], 'text-size': grow(16, 9, 19, 13), 'text-allow-overlap': false },
      paint: { 'text-color': '#8E8A80', 'text-halo-color': COLORS.halo, 'text-halo-width': 1 }
    },
    {
      id: 'poi-bus', type: 'circle', source: 'omt', 'source-layer': 'poi', minzoom: 16, filter: ['==', ['get', 'class'], 'bus'],
      paint: { 'circle-radius': grow(16, 5, 19, 8), 'circle-color': COLORS.bus, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 }
    },
    {
      id: 'poi-dot', type: 'circle', source: 'omt', 'source-layer': 'poi', minzoom: 17,
      filter: ['all', ['has', 'name'], ['<=', ['get', 'rank'], 30], ['!=', ['get', 'class'], 'bus']],
      paint: { 'circle-radius': 4, 'circle-color': '#9AA0A6', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 }
    },
    {
      id: 'poi-names', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 17.5,
      filter: ['all', ['has', 'name'], ['<=', ['get', 'rank'], 30], ['!=', ['get', 'class'], 'bus']],
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.7], 'text-max-width': 8 },
      paint: { 'text-color': COLORS.text, 'text-halo-color': COLORS.halo, 'text-halo-width': 1.3 }
    },
    {
      id: 'water-names', type: 'symbol', source: 'omt', 'source-layer': 'water_name',
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Italic'], 'text-size': 12 },
      paint: { 'text-color': COLORS.waterText, 'text-halo-color': COLORS.halo, 'text-halo-width': 1.2 }
    },
    {
      id: 'place-small', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: classes(['village', 'suburb', 'neighbourhood', 'quarter', 'hamlet']),
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Regular'], 'text-size': grow(10, 11, 16, 15) },
      paint: { 'text-color': COLORS.textSoft, 'text-halo-color': COLORS.halo, 'text-halo-width': 1.5 }
    },
    {
      id: 'place-city', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: classes(['city', 'town']),
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Bold'], 'text-size': grow(5, 12, 12, 19) },
      paint: { 'text-color': COLORS.text, 'text-halo-color': COLORS.halo, 'text-halo-width': 1.8 }
    }
  ]
}

/** The map style, for the address map's page too. */
export const MAP_STYLE = STYLE
