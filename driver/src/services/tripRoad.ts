import { yandexOn } from '@/features/map/DriveMap';
import { seconds } from '@/lib/yandexTime';

type Pt = { lat: number; lng: number };

/**
 * The road of the trip in hand, kept on the phone for a trip without a destination: where it started, a point every ~300 m, and the
 * metres driven. At the finish Yandex's road from the start to here (by way of a few of those points when the driver went round)
 * is sent with `taxi.finish`; the server checks it against its taximeter and prices by it, or by the taximeter when it is not believable.
 */
let trip: { id: number; start: Pt; crumbs: Pt[]; meters: number; last: Pt } | null = null;

const metres = (a: Pt, b: Pt) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(h));
};

/** The trip started here (the taximeter on the server starts from the same position). */
export function tripBegin(id: number, at: Pt) {
  trip = { id, start: { lat: at.lat, lng: at.lng }, crumbs: [], meters: 0, last: { lat: at.lat, lng: at.lng } };
}

/**
 * A new GPS position on the trip. After the app was restarted in the middle of a trip the start is not known: the pickup stands in for
 * it (`from`). Steps under 15 m are not counted, so standing still does not add metres.
 */
export function tripStep(id: number, at: Pt, from: Pt) {
  if (!trip || trip.id !== id) tripBegin(id, from);
  const t = trip!;
  const d = metres(t.last, at);
  if (d < 15) return;
  t.meters += d;
  t.last = { lat: at.lat, lng: at.lng };
  const prev = t.crumbs.length ? t.crumbs[t.crumbs.length - 1] : t.start;
  if (metres(prev, at) >= 300) {
    t.crumbs.push(t.last);
    // a long trip: every other point is dropped, the shape stays
    if (t.crumbs.length > 200) t.crumbs = t.crumbs.filter((_, i) => i % 2 === 1);
  }
}

export function tripForget() {
  trip = null;
}

/** Yandex's driving road through the points (metres, seconds with traffic); null without MapKit or when it does not answer in 6 s. */
async function yandexRoad(pts: Pt[]): Promise<{ distance_m: number; duration_s: number } | null> {
  if (!yandexOn) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Y = require('react-native-yamap-plus') as typeof import('react-native-yamap-plus');
    const res = await Promise.race([
      Y.Transport.findDrivingRoutes(pts.map((p) => ({ lat: p.lat, lon: p.lng }))),
      new Promise<null>((ok) => setTimeout(() => ok(null), 6000)),
    ]);
    const info = res && res.status === 'success' ? res.routes[0]?.sections[0]?.routeInfo : null;
    const distance = info?.distance;
    const duration = info ? (seconds(info.timeWithTraffic) ?? seconds(info.time)) : null;
    return distance && duration ? { distance_m: Math.round(distance), duration_s: duration } : null;
  } catch {
    return null;
  }
}

/**
 * The road to send with the finish of trip `id` ending at `end`: Yandex's start -> end; when the driver drove more than 1.3x that
 * (went round), once more by way of up to 6 of the kept points. null when there is nothing to send (the server then uses the taximeter).
 */
export async function tripRoute(id: number, end: Pt): Promise<{ distance_m: number; duration_s: number } | null> {
  const t = trip;
  if (!t || t.id !== id) return null;
  const direct = await yandexRoad([t.start, end]);
  if (!direct || t.meters <= direct.distance_m * 1.3 || !t.crumbs.length) return direct;
  const n = Math.min(6, t.crumbs.length);
  const via = Array.from({ length: n }, (_, i) => t.crumbs[Math.floor(((i + 1) * t.crumbs.length) / (n + 1))]);
  return (await yandexRoad([t.start, ...via, end])) ?? direct;
}
