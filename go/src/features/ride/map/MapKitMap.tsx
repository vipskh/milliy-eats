import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Image, PixelRatio, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { Icon } from '@/components/ui/icon';
import { T } from '@/components/ui/text';
import { useTheme } from '@/theme/ThemeProvider';
import { fmtT } from '@/lib/format';
import { setYandexRoute, useRide } from '@/store/ride';
import { useNowMinutes, useRideQuote } from '../useRideLayout';
import { YANDEX_ETA } from '@/lib/pricing';
import { seconds } from '@/lib/yandexTime';
import { mapkitAnswered } from '@/lib/mapkitKey';
import { taxi, taxiOn } from '@/services/taxi';
import { watchCars } from '@/services/live';
import type { LngLat, Scene } from './yandex3-page';

// the library is loaded only in a native build (YandexMap decides): in Expo Go its native modules are missing and loading it throws
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Y = require('react-native-yamap-plus') as typeof import('react-native-yamap-plus');

export type P = { lat: number; lon: number };
export const PIN = require('../../../../assets/map/milliy-pin.png');
const TAXI = require('../../../../assets/map/taxi.png');
// the cars by class, drawn from above (160 x 320, the old taxi mark 96 x 176: the scale is made to give the same size on the map)
const CAR_YELLOW = require('../../../../assets/map/car-yellow.png');
const CAR_WHITE = require('../../../../assets/map/car-white.png');
const CAR_BLACK = require('../../../../assets/map/car-black.png');
/** A car's picture by its class (and its height in pixels): Go and Komfort yellow, Komfort+ white, Business and Premier black; any other
 * class the taxi mark. */
export function carArt(cls: string | null | undefined) {
  if (cls === 'go' || cls === 'comfort') return { src: CAR_YELLOW, h: 320 };
  if (cls === 'comfort_plus') return { src: CAR_WHITE, h: 320 };
  if (cls === 'black' || cls === 'premier') return { src: CAR_BLACK, h: 320 };
  return { src: TAXI, h: 176 };
}
/** How tall a car is drawn (pixels of the picture): the same at every zoom, as tall as the pickup dot (96 x 0.5 = 48). */
export const CAR_PX = 48;
export const VIA = require('../../../../assets/map/via.png');

/** The map's look: Yandex's own places (shops, buildings' names) and bus and metro stops are shown; light-blue water, muted greenery, white roads with a grey edge. */
export const MAP_STYLE = JSON.stringify([
  { tags: 'water', stylers: { color: '#a3c7df' } },
  { tags: 'vegetation', stylers: { saturation: -0.5 } },
  { tags: 'road', types: 'polyline', stylers: { color: '#ffffff' } },
  { tags: 'road', elements: 'geometry.outline', stylers: { color: '#c0c0c0' } },
  { elements: 'label.text.fill', stylers: { color: '#212121' } },
  { elements: 'label.text.outline', stylers: { color: '#ffffff', weight: 2.0 } },
]);

/** The taxi's road is asked again when it has left it by this much (metres), as a navigator does, at most every REROUTE_GAP_MS. */
const OFF_ROUTE_M = 50;
const REROUTE_GAP_MS = 10000;
/** Metres from a point to the nearest part of a line (a flat projection around the point: fine for a few kilometres). */
function offLine(p: { lat: number; lon: number }, line: { lat: number; lon: number }[]) {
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
/** The cars near on the map: as far as GET /v1/nearby looks (3.5 km), and at most as many as it gives. */
const NEAR_CARS_M = 3500;
const MAX_CARS = 25;
const LABEL_GAP = 6;   // dp between the pin's tip and its label
const SHOT_PAD = 24;   // dp around the pill in its picture: room for Milliy's shadow (0 6px 24px)

/** Milliy's label (MapMarkers.tsx): a black pill (the light theme's inverse), white 600 12.5 text, Milliy's shadow; the pickup's with a chevron. */
function Pill({ text, chevron }: { text: string; chevron: boolean }) {
  const { c } = useTheme();
  return (
    <View
      style={{
        height: 32,
        paddingLeft: 12,
        paddingRight: chevron ? 6 : 12,
        borderRadius: 10,
        backgroundColor: c.inv,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        boxShadow: c.shadow,
      }}>
      <T w={chevron ? 'b6' : 'b7'} s={12.5} color={c.invInk} numberOfLines={1} allowFontScaling={false}>
        {text}
      </T>
      {chevron ? <Icon name="chevron_right" size={16} color={c.invInk} /> : null}
    </View>
  );
}

type Shot = { uri: string; h: number };
/**
 * A pin's label made into a picture for MapKit, as the pin itself is: drawn off the screen, taken as a PNG (react-native-view-shot), then
 * set as a marker above its pin, so the map itself moves it with the pin (it never lags behind or freezes while the map moves). `onShot`
 * gets the file and the picture's height in dp; again each time the text changes.
 */
function LabelShot({ text, chevron, onShot }: { text: string; chevron: boolean; onShot: (s: Shot) => void }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [h, setH] = useState(0);
  const cb = useRef(onShot);
  useEffect(() => {
    cb.current = onShot;
  });
  useEffect(() => {
    if (!text || !h) return;
    let off = false;
    const t = setTimeout(() => {
      captureRef(ref as never, { format: 'png', result: 'tmpfile' })
        .then((uri) => {
          if (!off) cb.current({ uri, h });
        })
        .catch(() => {});
    }, 60);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [text, h]);
  if (!text) return null;
  return (
    <View
      ref={ref}
      collapsable={false}
      pointerEvents="none"
      style={{ position: 'absolute', left: -3000, top: 0, padding: SHOT_PAD, alignItems: 'center' }}
      onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      <Pill text={text} chevron={chevron} />
    </View>
  );
}

/**
 * The label's anchor: its picture's bottom edge LABEL_GAP above the pin's tip, minus the shadow's room. MapKit draws pictures pixel for
 * pixel, the pin's (104 high at 0.45) and the label's (taken at the screen's density) alike, so the offset is counted in pixels.
 */
const labelAnchor = (h: number) => {
  const k = PixelRatio.get();
  return { x: 0.5, y: 1 + (104 * 0.45 + (LABEL_GAP - SHOT_PAD) * k) / (h * k) };
};

const metres = (a: P, b: P) => Math.hypot((b.lat - a.lat) * 111320, (b.lon - a.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180));
export const bearing = (a: P, b: P) => {
  const r = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
};
const toP = (p: LngLat): P => ({ lat: p[1], lon: p[0] });

/** Yandex's road (its roads, with traffic): the road's points, km and minutes, or null when Yandex gives none (no other road is drawn). */
/**
 * Yandex gives its times as text in the phone's language ("1 ч 12 мин", "12 min", "1 soat 5 daq"): seconds, or null when it cannot be
 * read.
 */

/** A road: its points, and (from Yandex) its metres and seconds with traffic, which the fare can use. */
type Road = { pts: P[]; distance?: number; duration?: number; jams?: number[] };

/** The traffic of a road colour by colour, as Yandex shows it (from MapKit's jam segments, see patches/): UNKNOWN, BLOCKED, FREE, LIGHT, HARD, VERY_HARD. */
const JAM_COLOR = ['#8A8A8A', '#8B1A1A', '#2EBD59', '#F2B01E', '#E8412C', '#B3151B'];

/** The road cut into runs of one colour (a run takes its last point from the next: no gaps); null when the traffic does not fit the points. */
function jamRuns(pts: P[], given: number[] | null | undefined): { pts: P[]; color: string }[] | null {
  const n = pts.length - 1;
  if (!given || given.length < 1 || n < 1) return null;
  // Yandex gives one piece per segment of its line; when the counts differ (points it repeats), the pieces are spread over the segments
  const jams = given.length === n ? given : Array.from({ length: n }, (_, i) => given[Math.min(given.length - 1, Math.floor((i * given.length) / n))]);
  const out: { pts: P[]; color: string; m: number }[] = [];
  let from = 0;
  for (let i = 1; i <= jams.length; i++) {
    if (i === jams.length || jams[i] !== jams[from]) {
      const part = pts.slice(from, i + 1);
      out.push({ pts: part, color: JAM_COLOR[jams[from]] ?? '#111111', m: lengthM(part) });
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
    const merged = { pts: [...a.pts, ...b.pts.slice(1)], color: keep.color, m: a.m + b.m };
    out.splice(Math.min(i, into), 2, merged);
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

/** Metres along a line (a flat projection: fine for a road). */
function lengthM(line: P[]) {
  let m = 0;
  for (let i = 1; i < line.length; i++) {
    const dy = (line[i].lat - line[i - 1].lat) * 111320;
    const dx = (line[i].lon - line[i - 1].lon) * 111320 * Math.cos((line[i].lat * Math.PI) / 180);
    m += Math.sqrt(dx * dx + dy * dy);
  }
  return m;
}

export async function road(stops: P[]): Promise<Road | null> {
  try {
    const t0 = Date.now();
    const res = await Promise.race([Y.Transport.findDrivingRoutes(stops), new Promise<null>((ok) => setTimeout(() => ok(null), 8000))]);
    console.log('route: Yandex answered in', Date.now() - t0, 'ms', res ? res.status : 'no answer');
    if (res) mapkitAnswered(res.status === 'success');
    const r = res && res.status === 'success' ? res.routes[0] : null;
    // the points of the sections one after another, as Yandex gives them (its traffic counts its segments); only where one section ends
    // and the next begins is the shared point counted once
    const pts: P[] = [];
    for (const sec of r ? r.sections : []) {
      sec.points.forEach((p, i) => {
        const last = pts[pts.length - 1];
        if (i === 0 && last && last.lat === p.lat && last.lon === p.lon) return;
        pts.push({ lat: p.lat, lon: p.lon });
      });
    }
    if (r && pts.length >= 2) {
      const info = r.sections[0].routeInfo;
      const distance = info.distance ?? r.sections.reduce((a, s) => a + (s.sectionInfo.distance ?? 0), 0);
      const duration = seconds(info.timeWithTraffic) ?? seconds(info.time) ?? undefined;
      const jams = (r.sections[0] as unknown as { jams?: number[] }).jams;
      console.log('route:', pts.length, 'points,', jams?.length ?? 0, 'traffic pieces');
      return { pts, distance: distance || undefined, duration, jams };
    }
  } catch (e) {
    // MapKit reports a refused request (a key not accepted, its limit used up, no road) by rejecting, not with status "error"
    console.log('route: Yandex refused', e instanceof Error ? e.message : String(e));
    mapkitAnswered(false);
    // no line: OpenStreetMap's road is not drawn (it can differ from the road the price comes from)
  }
  return null;
}

/**
 * The passenger's map on Yandex MapKit (a native build with its key), in place of the web map, with the same phases: the Milliy pin on
 * the home screen; the pickup, stop, destination and the road while choosing; a pin in the middle to move for the pickup (and for "set
 * on map", which reports where it stands); the taxi coming, live from the driver's phone, turned to where it goes, with its road to the
 * pickup; then the trip. The sheet covers the bottom `sheetH` px: the map keeps its focus above it.
 */
export function MapKitMap({ ph, sheetH, start, onCenter }: { ph: Scene['mode']; sheetH: number; start?: LngLat; onCenter?: (lat: number, lng: number) => void }) {
  const map = useRef<import('react-native-yamap-plus').YamapRef>(null);
  const taxiRef = useRef<import('react-native-yamap-plus').MarkerRef>(null);

  // ---- the cars moving near, as on Yandex Go's map: asked every 6 s while the passenger looks at the home, the choosing or the searching;
  // a car that is still there glides to its new place and turns to where it goes, one that is not is gone, a new one appears
  const [cars, setCars] = useState<{ id: string; lat: number; lon: number; heading: number | null; car: string | null }[]>([]);
  // the class of the car coming (its picture)
  const myCar = carArt(useRide((s) => s.booking?.car.id ?? null));
  const carRefs = useRef(new Map<string, import('react-native-yamap-plus').MarkerRef>());
  const carTurned = useRef(new Set<string>());
  const dest = useRide((s) => s.dest);
  const pickupFocus = useRide((s) => s.pickupFocus);
  // the pickup from the store (the GPS fix, a moved pin, a searched place), so the map follows it when it changes
  const pickLat = useRide((s) => s.pickup.lat);
  const pickLng = useRide((s) => s.pickup.lng);
  const stopLat = useRide((s) => (s.booking ? (s.booking.via?.lat ?? null) : s.stop ? (s.stopPlace?.lat ?? null) : null));
  const stopLng = useRide((s) => (s.booking ? (s.booking.via?.lng ?? null) : s.stop ? (s.stopPlace?.lng ?? null) : null));
  const liveLat = useRide((s) => s.booking?.driver?.lat ?? null);
  const liveLng = useRide((s) => s.booking?.driver?.lng ?? null);
  const bookingId = useRide((s) => s.booking?.id ?? 0);
  // the times on the pins, as Milliy's own map has them (MilliyMap -> MapMarkers): "Pickup 14:32 ›" while choosing, "Arrive 14:50" at the
  // destination (Milliy also shows the place's name above it: left out, the user's choice)
  const { c } = useTheme();
  const { v: rideV, minutes: rideMin } = useRideQuote();
  const nowMin = useNowMinutes();
  const tripT = useRide((s) => s.tripT);
  const pickupLabel = ph === 'choose' ? 'Pickup ' + fmtT(nowMin + rideV.eta) : '';
  // the trip: Yandex's time left on the road (from the last route asked, counted down since): the passenger's arrival time
  const [tripLeft, setTripLeft] = useState<{ s: number; at: number } | null>(null);
  const leftMin = (() => {
    if (ph !== 'trip') return rideV.eta + rideMin;
    // a real trip: what Yandex says is left; the demo: its own progress
    if (taxiOn && tripLeft) return Math.max(1, Math.ceil((tripLeft.s - (Date.now() - tripLeft.at) / 1000) / 60));
    return Math.max(1, Math.ceil((1 - tripT) * rideMin));
  })();
  const destLabel = ph === 'choose' || ph === 'trip' ? 'Arrive ' + fmtT(nowMin + leftMin) : '';
  const [pickupShot, setPickupShot] = useState<Shot | null>(null);
  const [destShot, setDestShot] = useState<Shot | null>(null);
  // Milliy's labels, its own code (MilliyMap -> MapMarkers.tsx): real views over the map at the points' places on the screen (Milliy's
  // MapAnchor), not pictures in the map (a picture lost the white text and drew a square shadow); they follow the map as it moves.
  const [h, setH] = useState(0);

  const pickup: P = start ? toP(start) : { lat: pickLat, lon: pickLng };
  const to: P | null = dest && dest.lat != null && dest.lng != null ? { lat: dest.lat, lon: dest.lng } : null;
  const via: P | null = stopLat != null && stopLng != null ? { lat: stopLat, lon: stopLng } : null;
  const live: P | null = liveLat != null && liveLng != null ? { lat: liveLat, lon: liveLng } : null;
  const pinMode = ph === 'pickup' || ph === 'pick';
  const carMode = ph === 'arriving' || ph === 'trip';
  const car = carMode ? (live ?? pickup) : null;
  // while choosing, the pickup is part of the scene: move the pin and the road is asked again (it was the old road kept before)
  const sceneKey = ph + ':' + bookingId + ':' + (to ? to.lat.toFixed(5) + to.lon.toFixed(5) : '') + ':' + (via ? via.lat.toFixed(5) : '') + (ph === 'choose' ? ':' + pickup.lat.toFixed(4) + pickup.lon.toFixed(4) : '');

  // ---- the taxi: placed when its scene starts, then glides to each new position and turns to where it goes
  const [carAt, setCarAt] = useState<P | null>(car);
  const carShown = useRef<P | null>(car);
  const carScene = useRef('');
  useEffect(() => {
    if (!car) {
      carShown.current = null;
      setCarAt(null);
      return;
    }
    const prev = carShown.current;
    if (!prev || carScene.current !== sceneKey) {
      carScene.current = sceneKey;
      carShown.current = car;
      setCarAt(car);
      return;
    }
    if (metres(prev, car) < 2) return;
    taxiRef.current?.animatedRotateTo(bearing(prev, car), 400);
    // the driver reports every second over his socket (every 3 s when it is down): one second's glide, so the car keeps moving
    taxiRef.current?.animatedMoveTo(car, 1000);
    carShown.current = car;
  }, [car?.lat, car?.lon, sceneKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const carsOn = taxiOn && (ph === 'home' || ph === 'choose' || ph === 'finding');
  const carsKey = pickup.lat.toFixed(3) + ',' + pickup.lon.toFixed(3);
  // the cars near come over a socket (services/live.ts watchCars) the moment their drivers report; GET /v1/nearby gives the first
  // picture and stays as a safety net: every 60 s (30 s while searching) with the socket up, every 6 s without it
  const pickupNow = useRef(pickup);
  const phNow = useRef(ph);
  useEffect(() => {
    pickupNow.current = pickup;
    phNow.current = ph;
  });
  const carsWatch = useRef<ReturnType<typeof watchCars> | null>(null);
  const carsUp = useRef(false);
  const moveCar = (c: { id: string; lat: number; lng: number; heading: number | null }) => {
    const ref = carRefs.current.get(c.id);
    if (!ref) return;
    // a free car reports every 5 s: it glides the whole way to its new place, so it keeps moving between reports
    ref.animatedMoveTo({ lat: c.lat, lon: c.lng }, 5000);
    if (c.heading != null) ref.animatedRotateTo(c.heading, 500);
  };
  useEffect(() => {
    if (!carsOn) {
      setCars([]);
      return;
    }
    const w = watchCars(
      { lat: pickupNow.current.lat, lng: pickupNow.current.lon },
      {
        up: (up) => {
          carsUp.current = up;
        },
        note: (n) => {
          if (n.t === 'gone') {
            setCars((prev) => (prev.some((c) => c.id === n.id) ? prev.filter((c) => c.id !== n.id) : prev));
            return;
          }
          if (n.t !== 'car') return;
          // the server sends a little further than the map shows, so a car that drives off is taken off
          const far = metres(pickupNow.current, { lat: n.lat, lon: n.lng }) > NEAR_CARS_M;
          moveCar(n);
          setCars((prev) => {
            const has = prev.some((c) => c.id === n.id);
            if (far) return has ? prev.filter((c) => c.id !== n.id) : prev;
            if (has || prev.length >= MAX_CARS) return prev;
            return [...prev, { id: n.id, lat: n.lat, lon: n.lng, heading: n.heading, car: n.car ?? null }];
          });
        },
      },
    );
    carsWatch.current = w;
    return () => {
      w.stop();
      carsWatch.current = null;
      carsUp.current = false;
    };
  }, [carsOn]);
  useEffect(() => {
    if (!carsOn) return;
    carsWatch.current?.move({ lat: pickup.lat, lng: pickup.lon });
    let off = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      try {
        const { cars: list } = await taxi.nearby(pickup.lat, pickup.lon);
        if (off) return;
        const ids = new Set(list.map((c) => c.id));
        for (const c of list) moveCar(c);
        setCars((prev) => {
          const keep = prev.filter((c) => ids.has(c.id));
          const known = new Set(keep.map((c) => c.id));
          const added = list.filter((c) => !known.has(c.id)).map((c) => ({ id: c.id, lat: c.lat, lon: c.lng, heading: c.heading, car: c.car ?? null }));
          return keep.length === prev.length && !added.length ? prev : [...keep, ...added];
        });
      } catch {
        // the next poll tries again
      }
      if (off) return;
      timer = setTimeout(() => void poll(), carsUp.current ? (phNow.current === 'finding' ? 30000 : 60000) : 6000);
    };
    void poll();
    return () => {
      off = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carsOn, carsKey]);

  // ---- the road: once per scene, and again when the taxi has left it by OFF_ROUTE_M (or there is none yet), at most every REROUTE_GAP_MS
  const stops = (): P[] => {
    if (ph === 'choose') return to ? [pickup, ...(via ? [via] : []), to] : [];
    if (ph === 'arriving' && car) return [car, pickup];
    if (ph === 'trip' && car && to) return [car, ...(via ? [via] : []), to];
    return [];
  };
  const [line, setLine] = useState<P[] | null>(null);
  const [jams, setJams] = useState<number[] | null>(null);
  const asked = useRef<{ key: string; at: number; n: number }>({ key: '', at: 0, n: 0 });
  useEffect(() => {
    const a = asked.current;
    const newScene = a.key !== sceneKey;
    if (!newScene) {
      if (!car || Date.now() - a.at < REROUTE_GAP_MS) return;
      if (line && offLine(car, line) <= OFF_ROUTE_M) return;
    }
    if (newScene) {
      setLine(null);
      setJams(null);
    }
    const s = stops();
    a.key = sceneKey;
    a.at = Date.now();
    const n = ++a.n;
    if (s.length < 2) return;
    void road(s).then((r) => {
      if (asked.current.n === n && asked.current.key === sceneKey && r) {
        setLine(r.pts);
        setJams(r.jams ?? null);
      }
      // the trip: Yandex's time left to the destination is the arrival time on its label
      if (r && ph === 'trip' && r.duration) setTripLeft({ s: r.duration, at: Date.now() });
      // the driver is coming: Yandex's time from his car to the pickup is what the passenger is told
      if (r && ph === 'arriving' && r.duration && bookingId) Object.assign(YANDEX_ETA, { s: r.duration, at: Date.now(), bookingId: Number(bookingId) });
      // choosing: Yandex's km and minutes price the trip (the server checks they are believable)
      if (r && ph === 'choose' && to && r.distance && r.duration)
        setYandexRoute({ lat: pickup.lat, lng: pickup.lon }, { lat: to.lat, lng: to.lon }, via ? { lat: via.lat, lng: via.lon } : null, { distance_m: Math.round(r.distance), duration_s: Math.round(r.duration) });
    });
  }, [sceneKey, car?.lat, car?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the camera: the pickup (home, the pin modes, searching), the whole road (choosing), the taxi and where it goes (coming, the trip)
  const placed = useRef('');
  /** The scene (phase and booking) in which the person last moved the camera by hand. */
  const touched = useRef('');
  // a new scene (another phase or booking) is fitted again
  useEffect(() => {
    touched.current = '';
  }, [ph, bookingId]);
  useEffect(() => {
    const key = ph + ':' + pickupFocus;
    if (ph === 'home' || pinMode || ph === 'finding') {
      // in the pin modes the map moves only when it is asked to (the person moves it; the pickup follows the pin)
      if (pinMode && placed.current === key) return;
      console.log('map: center', ph, pickup.lat + ',' + pickup.lon, !!map.current);
      map.current?.setCenter(pickup, ph === 'home' ? 15.4 : pinMode ? 17 : 16.2, 0, 0, placed.current ? 0.5 : 0);
      placed.current = key;
      return;
    }
    // the person moved or zoomed the map in this scene: the taxi's next place does not pull the camera back (it zoomed out by itself)
    if (touched.current === ph + ':' + bookingId) return;
    const pts = [...stops(), ...(line ?? [])];
    if (pts.length >= 2) map.current?.fitMarkers(pts, 0.6);
    placed.current = key;
  }, [ph, pickupFocus, line, carMode ? car?.lat : 0, pinMode ? 0 : pickup.lat]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- in the pin modes, where the pin stands after the person moved the map
  const onMoved = (e: { nativeEvent: { point: { lat: number; lon: number }; reason: string; finished: boolean } }) => {
    if (e.nativeEvent.reason === 'GESTURES') touched.current = ph + ':' + bookingId;
    if (!pinMode || !e.nativeEvent.finished || e.nativeEvent.reason !== 'GESTURES') return;
    const { lat, lon } = e.nativeEvent.point;
    if (onCenter) onCenter(lat, lon);
    else if (useRide.getState().ph === 'pickup') useRide.getState().setPickup({ lat, lng: lon });
  };

  const showLine = ph === 'choose' || carMode;
  const shownLine = useMemo(() => (showLine ? line : null), [showLine, line]);
  const runs = useMemo(() => {
    const r = shownLine ? jamRuns(shownLine, jams) : null;
    if (shownLine) console.log('route: drawn,', shownLine.length, 'points,', r ? r.length + ' coloured runs of ' + (jams?.length ?? 0) + ' pieces' : 'one line');
    return r;
  }, [shownLine, jams]);

  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      <Y.Yamap
        ref={map}
        style={{ flex: 1 }}
        mapStyle={MAP_STYLE}
        initialRegion={{ ...pickup, zoom: 15 }}
        focusInsets={{ bottom: sheetH, top: 70 }}
        rotateGesturesDisabled
        logoPosition={{ horizontal: 'right', vertical: 'bottom' }}
        logoPadding={{ horizontal: 12, vertical: sheetH + 8 }}
        onCameraPositionChangeEnd={onMoved}>
        {runs
          ? runs.map((r, i) => <Y.Polyline key={i} points={r.pts} strokeColor={r.color} strokeWidth={5} outlineColor="#FFFFFF" outlineWidth={1.5} zIndex={1} />)
          : shownLine && shownLine.length >= 2
            ? <Y.Polyline points={shownLine} strokeColor="#111111" strokeWidth={5} outlineColor="#FFFFFF" outlineWidth={1.5} zIndex={1} />
            : null}
        {/* the pickup is the same Milliy pin in every phase (the destination too) */}
        {ph === 'home' || ph === 'choose' || ph === 'finding' || ph === 'arriving' ? (
          <Y.Marker point={pickup} source={PIN} scale={0.45} anchor={{ x: 0.5, y: 1 }} zIndex={3} />
        ) : null}
        {/* the destination: the same Milliy pin as the pickup (it was a square) */}
        {to && (ph === 'choose' || ph === 'trip') ? <Y.Marker point={to} source={PIN} scale={0.45} anchor={{ x: 0.5, y: 1 }} zIndex={3} /> : null}
        {via && (ph === 'choose' || ph === 'trip') ? <Y.Marker point={via} source={VIA} scale={0.5} anchor={{ x: 0.5, y: 0.5 }} zIndex={2} /> : null}
        {/* the labels: pictures above the pins, drawn and moved by the map itself, as the pins are */}
        {pickupLabel && pickupShot ? <Y.Marker key={pickupShot.uri} point={pickup} source={{ uri: pickupShot.uri }} scale={1} anchor={labelAnchor(pickupShot.h)} zIndex={5} /> : null}
        {to && destLabel && destShot ? <Y.Marker key={destShot.uri} point={to} source={{ uri: destShot.uri }} scale={1} anchor={labelAnchor(destShot.h)} zIndex={5} /> : null}
        {carsOn
          ? cars.map((c) => (
              <Y.Marker
                key={c.id}
                ref={(r) => {
                  if (!r) {
                    carRefs.current.delete(c.id);
                    return;
                  }
                  carRefs.current.set(c.id, r);
                  if (!carTurned.current.has(c.id) && c.heading != null) {
                    carTurned.current.add(c.id);
                    r.animatedRotateTo(c.heading, 0);
                  }
                }}
                point={{ lat: c.lat, lon: c.lon }}
                source={carArt(c.car).src}
                scale={CAR_PX / carArt(c.car).h}
                rotated
                anchor={{ x: 0.5, y: 0.5 }}
                zIndex={2}
              />
            ))
          : null}
        {carAt ? <Y.Marker ref={taxiRef} point={carAt} source={myCar.src} scale={CAR_PX / myCar.h} rotated anchor={{ x: 0.5, y: 0.5 }} zIndex={4} /> : null}
      </Y.Yamap>
      {/* the labels drawn off the screen, to be taken as pictures for the map */}
      <LabelShot text={pickupLabel} chevron onShot={setPickupShot} />
      <LabelShot text={destLabel} chevron={false} onShot={setDestShot} />
      {/* the pin to move: its tip in the middle of what the sheet leaves of the map, where MapKit keeps the camera's target */}
      {pinMode && h ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 70, height: h - sheetH - 70, alignItems: 'center', justifyContent: 'center' }}>
          <Image source={PIN} style={{ width: 36, height: 52, transform: [{ translateY: -26 }] }} />
        </View>
      ) : null}
    </View>
  );
}
