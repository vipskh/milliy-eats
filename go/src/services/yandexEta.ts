import { seconds } from '@/lib/yandexTime';
import { mapkitAnswered } from '@/lib/mapkitKey';

type Pt = { lat: number; lng: number };
export type YandexDrive = { seconds: number | null; meters: number | null };

const kept = new Map<string, { r: YandexDrive; at: number }>();

/**
 * Yandex's driving road between two points: the time with traffic and the metres. A car's "4 min" on a class card and the distance
 * (km) under a place in the search come from this, as on Yandex's maps. A pair is asked once and kept for a minute; nulls without
 * MapKit (Expo Go) or when Yandex does not answer in 6 s, and the guess stays.
 */
const asking = new Map<string, Promise<YandexDrive>>();

export function yandexDrive(from: Pt, to: Pt): Promise<YandexDrive> {
  const key = from.lat.toFixed(4) + ',' + from.lng.toFixed(4) + '>' + to.lat.toFixed(4) + ',' + to.lng.toFixed(4);
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < 60_000) return Promise.resolve(hit.r);
  // the same pair asked again while its answer is on the way (one driver nearest for several classes): one request to Yandex
  const going = asking.get(key);
  if (going) return going;
  const p = ask(from, to, key).finally(() => asking.delete(key));
  asking.set(key, p);
  return p;
}

async function ask(from: Pt, to: Pt, key: string): Promise<YandexDrive> {
  let r: YandexDrive = { seconds: null, meters: null };
  try {
    const Y = require('react-native-yamap-plus') as typeof import('react-native-yamap-plus');
    const res = await Promise.race([
      Y.Transport.findDrivingRoutes([
        { lat: from.lat, lon: from.lng },
        { lat: to.lat, lon: to.lng },
      ]),
      new Promise<null>((ok) => setTimeout(() => ok(null), 6000)),
    ]);
    if (res) mapkitAnswered(res.status === 'success');
    const route = res && res.status === 'success' ? res.routes[0] : null;
    const info = route?.sections[0]?.routeInfo;
    if (info) r = { seconds: seconds(info.timeWithTraffic) ?? seconds(info.time), meters: info.distance ?? null };
  } catch {
    // a refused request (MapKit rejects): it counts against the key
    mapkitAnswered(false);
    r = { seconds: null, meters: null };
  }
  kept.set(key, { r, at: Date.now() });
  return r;
}

/** Only the time (a class card's minutes). */
export const yandexDriveSeconds = async (from: Pt, to: Pt) => (await yandexDrive(from, to)).seconds;
