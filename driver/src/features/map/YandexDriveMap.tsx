import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTopPad } from '@/components/ui/layout';
import { IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useT } from '@/lib/i18n';
import { seconds } from '@/lib/yandexTime';
import { useApp } from '@/store/app';
import { useDrive, type Phase } from '@/store/drive';
import { useTheme } from '@/theme/ThemeProvider';

// the library is loaded only in a native build (DriveMap decides): in Expo Go its native modules are missing and loading it throws
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Y = require('react-native-yamap-plus') as typeof import('react-native-yamap-plus');

export type P = { lat: number; lon: number };
// the passenger app's cars (its MapKitMap carArt, the same pictures): yellow for go and comfort, white for comfort+, black for black and
// premier, the taxi mark for the other classes; as tall as there (48)
const CAR_YELLOW = require('../../../assets/map/car-yellow.png');
const CAR_WHITE = require('../../../assets/map/car-white.png');
const CAR_BLACK = require('../../../assets/map/car-black.png');
const TAXI = require('../../../assets/map/taxi.png');
function carArt(cls: string | null | undefined) {
  if (cls === 'go' || cls === 'comfort') return { src: CAR_YELLOW, h: 320 };
  if (cls === 'comfort_plus') return { src: CAR_WHITE, h: 320 };
  if (cls === 'black' || cls === 'premier') return { src: CAR_BLACK, h: 320 };
  return { src: TAXI, h: 176 };
}
const CAR_PX = 48;
export const PICKUP = require('../../../assets/map/pickup.png');
export const DEST = require('../../../assets/map/dest.png');
const VIA = require('../../../assets/map/via.png');

const DEFAULT: P = { lat: 41.3111, lon: 69.2797 };

/**
 * The map's look, as on the passenger's map: Yandex's own places (shops, buildings' names) and bus and metro stops are shown;
 * light-blue water, muted greenery, white roads with a grey edge, dark labels with a white halo. Light, so the map stays in day colours.
 */
export const MAP_STYLE = JSON.stringify([
  { tags: 'water', stylers: { color: '#a3c7df' } },
  { tags: 'vegetation', stylers: { saturation: -0.5 } },
  { tags: 'road', types: 'polyline', stylers: { color: '#ffffff' } },
  { tags: 'road', elements: 'geometry.outline', stylers: { color: '#c0c0c0' } },
  { elements: 'label.text.fill', stylers: { color: '#212121' } },
  { elements: 'label.text.outline', stylers: { color: '#ffffff', weight: 2.0 } },
]);

/** The road is asked again when the car has left it by this much (metres), as a navigator does, but not more often than REROUTE_GAP_MS. */
const OFF_ROUTE_M = 50;
const REROUTE_GAP_MS = 10000;
const metres = (a: P, b: P) => Math.hypot((b.lat - a.lat) * 111320, (b.lon - a.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180));
/** Metres from a point to the nearest part of a line (a flat projection around the point: fine for a few kilometres). */
function offLine(p: P, line: P[]) {
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180);
  const ky = 111320;
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const ax = (line[i - 1].lon - p.lon) * kx, ay = (line[i - 1].lat - p.lat) * ky;
    const bx = (line[i].lon - p.lon) * kx, by = (line[i].lat - p.lat) * ky;
    const dx = bx - ax, dy = by - ay;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
const bearing = (a: P, b: P) => {
  const r = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
};
const mode = (p: Phase) => (p === 'offer' ? 'choose' : p === 'pickup' || p === 'waiting' ? 'arriving' : p === 'trip' ? 'trip' : 'home');

/** A road by Yandex: its points, metres, seconds with traffic, and the traffic of each segment (`jams[i]` is pts[i] -> pts[i + 1]). */
type Road = { pts: P[]; distance: number; duration: number; jams: number[] | null };

/** The traffic of a road colour by colour, as Yandex shows it (from MapKit's jam segments, see patches/): UNKNOWN, BLOCKED, FREE, LIGHT, HARD, VERY_HARD. */
const JAM_COLOR = ['#8A8A8A', '#8B1A1A', '#2EBD59', '#F2B01E', '#E8412C', '#B3151B'];

/** Metres along a line (a flat projection: fine for a road). */
function lengthM(line: P[]) {
  let m = 0;
  for (let i = 1; i < line.length; i++) m += metres(line[i - 1], line[i]);
  return m;
}

/** The road cut into runs of one colour (a run takes its last point from the next: no gaps); null when there is no traffic for it. */
function jamRuns(pts: P[], jams: number[] | null): { pts: P[]; color: string }[] | null {
  if (!jams || jams.length !== pts.length - 1 || !jams.length) return null;
  const out: { pts: P[]; color: string; m: number }[] = [];
  let from = 0;
  for (let i = 1; i <= jams.length; i++) {
    if (i === jams.length || jams[i] !== jams[from]) {
      const part = pts.slice(from, i + 1);
      out.push({ pts: part, color: JAM_COLOR[jams[from]] ?? '#2F6BFF', m: lengthM(part) });
      from = i;
    }
  }
  // a run shorter than 120 m takes its neighbour's colour (Yandex cuts the traffic into very many small pieces, and every Polyline is a
  // native object: hundreds of them draw slowly), and never more than 30 runs: the shortest goes into its neighbour first
  const absorb = (i: number) => {
    const into = i > 0 ? i - 1 : i + 1;
    const a = out[Math.min(i, into)];
    const b = out[Math.max(i, into)];
    const keep = into === i - 1 ? a : b; // the neighbour's colour stays
    out.splice(Math.min(i, into), 2, { pts: [...a.pts, ...b.pts.slice(1)], color: keep.color, m: a.m + b.m });
  };
  for (let i = 0; i < out.length && out.length > 1; ) {
    if (out[i].m < 120) absorb(i);
    else i++;
  }
  while (out.length > 30) {
    let k = 0;
    for (let i = 1; i < out.length; i++) if (out[i].m < out[k].m) k = i;
    absorb(k);
  }
  return out;
}

/** The road by Yandex's driving router (its roads, the time with traffic); null when it gives none (no other road is drawn). */
export async function road(stops: P[]): Promise<Road | null> {
  try {
    const res = await Promise.race([
      Y.Transport.findDrivingRoutes(stops),
      new Promise<null>((ok) => setTimeout(() => ok(null), 8000)),
    ]);
    const r = res && res.status === 'success' ? res.routes[0] : null;
    if (!r || !r.sections.length) return null;
    // the points of the sections one after another, as Yandex gives them (its traffic counts its segments); only where one section ends
    // and the next begins is the shared point counted once
    const pts: P[] = [];
    for (const sec of r.sections) {
      sec.points.forEach((p, i) => {
        const last = pts[pts.length - 1];
        if (i === 0 && last && last.lat === p.lat && last.lon === p.lon) return;
        pts.push({ lat: p.lat, lon: p.lon });
      });
    }
    if (pts.length < 2) return null;
    const info = r.sections[0].routeInfo;
    const distance = info.distance ?? r.sections.reduce((a, s) => a + (s.sectionInfo.distance ?? 0), 0);
    const duration = seconds(info.timeWithTraffic) ?? seconds(info.time) ?? distance / (30 / 3.6);
    // one piece per segment; when the counts differ (points Yandex repeats), the pieces are spread over the segments
    const given = (r.sections[0] as unknown as { jams?: number[] }).jams;
    const n = pts.length - 1;
    const jams = given && given.length ? (given.length === n ? given : Array.from({ length: n }, (_, i) => given[Math.min(given.length - 1, Math.floor((i * given.length) / n))])) : null;
    return { pts, distance, duration, jams };
  } catch {
    // MapKit refuses (a key not accepted, its limit used up, no road) by rejecting: no line
    return null;
  }
}

/** "850 m" / "1,4 km". */
const dist = (m: number, km: string) => (m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' ' + km);
const clock = (t: number) => {
  const d = new Date(t);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};

/**
 * The driver's map on Yandex MapKit (a native build), like a navigator: the driver is a blue car turned to where he drives. While
 * waiting the map shows him from above; an offer is framed whole (pickup, stop, destination and the road); on the way to the passenger
 * and on the trip the camera follows the car, turned to its heading and tilted, with the road ahead drawn. The panel covers the bottom
 * `pad` px, so the map keeps its focus above it.
 */
export function YandexDriveMap({ pad }: { pad: number }) {
  const { c } = useTheme();
  const t = useT();
  const top = useTopPad(6);
  // the driver's switches on the map: traffic (on by default) and 3D (tilted, buildings standing) / 2D (flat, from above)
  const [traffic, setTraffic] = useState(true);
  const [d3, setD3] = useState(true);
  const map = useRef<import('react-native-yamap-plus').YamapRef>(null);
  const carRef = useRef<import('react-native-yamap-plus').MarkerRef>(null);
  const phase = useDrive((s) => s.phase);
  const offer = useDrive((s) => s.offer);
  const active = useDrive((s) => s.active);
  // his car: the class of the order in hand, else his own
  const myClass = useDrive((s) => s.active?.car.id ?? s.me?.driver.car_model_id ?? null);
  const art = carArt(myClass);
  const lat = useDrive((s) => s.pos?.lat ?? null);
  const lng = useDrive((s) => s.pos?.lng ?? null);
  const gpsHeading = useDrive((s) => s.pos?.heading ?? null);
  const me: P | null = lat != null && lng != null ? { lat, lon: lng } : null;
  const m = mode(phase);
  const b = phase === 'offer' ? offer : active;
  const pt = (x: { lat: number; lng: number } | null | undefined): P | null => (x ? { lat: x.lat, lon: x.lng } : null);
  const pickup = m === 'home' || !b ? null : pt(b.from);
  const dest = m === 'home' || m === 'arriving' || !b ? null : pt(b.to);
  const via = m === 'home' || m === 'arriving' || !b ? null : pt(b.via);
  const sceneKey = m + ':' + (b?.id ?? 0);
  const navigating = (m === 'arriving' || m === 'trip') && !!me;

  // the car's heading: the GPS one when it has it, else the way it last moved (a few metres at least), else the last known
  const heading = useRef(0);
  const prev = useRef<P | null>(null);
  if (me) {
    if (gpsHeading != null) heading.current = gpsHeading;
    else if (prev.current && metres(prev.current, me) > 4) heading.current = bearing(prev.current, me);
    if (!prev.current || metres(prev.current, me) > 4) prev.current = me;
  }
  useEffect(() => {
    carRef.current?.animatedRotateTo(heading.current, 300);
  }, [lat, lng, gpsHeading]);

  // the stops of the road: offered trip pickup -> (stop) -> destination; to the passenger car -> pickup; the trip car -> (stop) -> destination
  const stopsOf = (car: P | null): P[] => {
    if (m === 'choose' && pickup) return [pickup, ...(via ? [via] : []), ...(dest ? [dest] : [])];
    if (m === 'arriving' && car && pickup) return [car, pickup];
    if (m === 'trip' && car && dest) return [car, ...(via ? [via] : []), dest];
    return [];
  };

  // the road: asked once per scene, and again when the car has left it by OFF_ROUTE_M (or there is none yet), at most every
  // REROUTE_GAP_MS. A reply that comes after the scene changed is dropped; a GPS fix in between does not cancel it.
  const [route, setRoute] = useState<Road | null>(null);
  const line = route?.pts ?? null;
  const asked = useRef<{ key: string; at: number; n: number }>({ key: '', at: 0, n: 0 });
  useEffect(() => {
    const a = asked.current;
    const newScene = a.key !== sceneKey;
    if (!newScene) {
      // only the roads that start at the car are asked again: the offer's road does not move
      if (!navigating || !me || Date.now() - a.at < REROUTE_GAP_MS) return;
      if (line && offLine(me, line) <= OFF_ROUTE_M) return;
    }
    if (newScene) setRoute(null);
    const stops = stopsOf(me);
    a.key = sceneKey;
    a.at = Date.now();
    const n = ++a.n;
    if (stops.length < 2) return;
    void road(stops).then((r) => {
      if (asked.current.n === n && asked.current.key === sceneKey && r) setRoute(r);
    });
  }, [sceneKey, lat, lng, pickup?.lat, dest?.lat]); // eslint-disable-line react-hooks/exhaustive-deps

  // traffic on the roads (Yandex's layer), whenever it is switched and once the map is there
  useEffect(() => {
    map.current?.setTrafficVisible(traffic);
  }, [traffic]);

  // the camera: a navigator while driving to the passenger and on the trip (turned to the heading; tilted in 3D); the whole offer
  // framed; "you are here" (tilted a little in 3D)
  const framed = useRef('');
  useEffect(() => {
    const at = me ?? DEFAULT;
    if (navigating) {
      map.current?.setCenter(at, useApp.getState().navZoom, heading.current, d3 ? 50 : 0, framed.current === sceneKey ? 0.9 : 0.6);
      framed.current = sceneKey;
      return;
    }
    if (m === 'home') {
      map.current?.setCenter(at, 16.5, 0, d3 ? 35 : 0, 0.6);
      framed.current = sceneKey;
      return;
    }
    if (framed.current === sceneKey) return;
    const pts = [...stopsOf(null), ...(line ?? [])];
    if (pts.length >= 2) {
      map.current?.fitMarkers(pts, 0.6);
      framed.current = sceneKey;
    }
  }, [sceneKey, line, m, lat, lng, navigating, d3]); // eslint-disable-line react-hooks/exhaustive-deps

  // what is left: metres from the point of the road nearest the car to its end, the time at the road's own pace, and how far along
  const left = useMemo(() => {
    if (!route || !navigating || !me || route.pts.length < 2) return null;
    const cum = [0];
    for (let i = 1; i < route.pts.length; i++) cum.push(cum[i - 1] + metres(route.pts[i - 1], route.pts[i]));
    const total = cum[cum.length - 1] || 1;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < route.pts.length; i++) {
      const d = metres(me, route.pts[i]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const m = Math.max(0, total - cum[best]);
    const s = (route.duration * m) / total;
    return { m, min: Math.max(1, Math.round(s / 60)), at: Date.now() + s * 1000, done: Math.min(1, Math.max(0, cum[best] / total)) };
  }, [route, navigating, lat, lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // on the way the road behind the car is not needed: it is drawn from the point of the road nearest to the car
  // (the car -> the next point takes the traffic of the segment it is on), then cut into runs of one traffic colour
  const shown = useMemo(() => {
    if (!line) return null;
    const jams = route?.jams ?? null;
    let best = -1;
    if (navigating && me) {
      let bestD = Infinity;
      for (let i = 0; i < line.length; i++) {
        const d = metres(me, line[i]);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      if (bestD >= 80) best = -1;
    }
    const pts = best < 0 ? line : [me!, ...line.slice(best + 1)];
    const segs = best < 0 ? jams : jams && jams.slice(best);
    return { pts, runs: jamRuns(pts, segs) };
  }, [line, navigating, lat, lng]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={StyleSheet.absoluteFill}>
      <Y.Yamap
        ref={map}
        style={{ flex: 1 }}
        mapStyle={MAP_STYLE}
        initialRegion={{ ...(me ?? DEFAULT), zoom: 15 }}
        focusInsets={{ bottom: pad + (left ? 80 : 0), top: 80 }}
        logoPosition={{ horizontal: 'right', vertical: 'top' }}
        logoPadding={{ horizontal: 12, vertical: 90 }}
        onMapLoaded={() => map.current?.setTrafficVisible(traffic)}
        onCameraPositionChangeEnd={(e: { nativeEvent: { zoom: number; reason: string; finished: boolean } }) => {
          // the driver pinched the map while driving: that zoom is his from now on
          if (navigating && e.nativeEvent.finished && e.nativeEvent.reason === 'GESTURES') useApp.getState().setNavZoom(e.nativeEvent.zoom);
        }}>
        {shown?.runs
          ? shown.runs.map((r, i) => <Y.Polyline key={i} points={r.pts} strokeColor={r.color} strokeWidth={6} outlineColor="#FFFFFF" outlineWidth={2} zIndex={1} />)
          : shown && shown.pts.length >= 2
            ? <Y.Polyline points={shown.pts} strokeColor="#2F6BFF" strokeWidth={6} outlineColor="#FFFFFF" outlineWidth={2} zIndex={1} />
            : null}
        {pickup ? <Y.Marker point={pickup} source={PICKUP} scale={0.5} anchor={{ x: 0.5, y: 0.5 }} zIndex={3} /> : null}
        {via ? <Y.Marker point={via} source={VIA} scale={0.5} anchor={{ x: 0.5, y: 0.5 }} zIndex={2} /> : null}
        {dest ? <Y.Marker point={dest} source={DEST} scale={0.5} anchor={{ x: 0.5, y: 0.5 }} zIndex={3} /> : null}
        {me ? <Y.Marker ref={carRef} point={me} source={art.src} scale={CAR_PX / art.h} rotated anchor={{ x: 0.5, y: 0.5 }} zIndex={4} /> : null}
      </Y.Yamap>
      {left ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom: pad + 12, paddingTop: 10, paddingBottom: 12, paddingHorizontal: 16, borderRadius: 18, backgroundColor: c.bg, boxShadow: c.shadow, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T w="b6" s={15} tnum>
              {dist(left.m, t('km'))}
            </T>
            <T w="d8" s={17} tnum>
              {clock(left.at)}
            </T>
            <T w="b6" s={15} tnum>
              {left.min + ' ' + t('min')}
            </T>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surface2, overflow: 'hidden' }}>
            <View style={{ width: `${Math.round(left.done * 100)}%`, height: 6, borderRadius: 3, backgroundColor: '#2F6BFF' }} />
          </View>
        </View>
      ) : null}
      {/* the switches, on the right under the top bar */}
      <View style={{ position: 'absolute', right: 16, top: top + 60, gap: 10 }}>
        <IconButton icon="traffic" label="Traffic" variant="bg" iconSize={22} onPress={() => setTraffic((v) => !v)} style={traffic ? { backgroundColor: c.accent } : undefined} />
        <Press
          onPress={() => setD3((v) => !v)}
          scale={0.92}
          accessibilityRole="button"
          accessibilityLabel={d3 ? '2D' : '3D'}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.bg, boxShadow: c.shadow, alignItems: 'center', justifyContent: 'center' }}>
          <T w="d8" s={14}>
            {d3 ? '2D' : '3D'}
          </T>
        </Press>
      </View>
    </View>
  );
}
