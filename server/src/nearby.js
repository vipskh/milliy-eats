// The cars the passenger sees moving on his map, as in Yandex Go: the online drivers near a point. Only where they are and which way they
// face, its class (the map draws a yellow, white or black car), with a short anonymous mark (so the map can follow one car from poll to
// poll): no name, no phone, no real id.
import { fail, haversine, now, sha256hex } from './lib.js';
import { freeNear, nearFilter } from './live.js';
import { loadSettings } from './lib.js';

const KM = 3.5;
const MAX = 25;

/** The short anonymous mark of a driver's car (the same on the map's polls and on its socket). */
export const carMark = async (env, userId) => (await sha256hex(userId + ':' + (env.TOKEN_SECRET ?? ''))).slice(0, 10);

export async function nearbyCars(env, user, lat, lng) {
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) fail(400, 'bad_point', 'Joylashuv noto‘g‘ri');
  const s = await loadSettings(env.DB);
  const t = now();
  const dLat = KM / 111.32;
  const dLng = KM / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  // the places from the city cell (src/live.js), the rows only for who the drivers are; the nearest MAX within KM
  const nf = nearFilter(await freeNear(lat, lng, KM, s), '', t - s.driver_fresh_s, { minLat: lat - dLat, maxLat: lat + dLat, minLng: lng - dLng, maxLng: lng + dLng });
  const { results } = await env.DB.prepare(
    `SELECT user_id, lat, lng, heading, car_model_id FROM drivers
     WHERE status = 'online' AND verified = 1 AND blocked = 0 AND user_id != ? AND ${nf.sql}
       AND (${s.driver_subs ? 1 : 0} = 0 OR sub_until > ${t | 0})`)
    .bind(user.id, ...nf.binds).all();
  const placed = results
    .map((r) => ({ r, at: nf.at(r) }))
    .map((x) => ({ ...x, m: haversine(lat, lng, x.at.lat, x.at.lng) }))
    .filter((x) => x.m <= KM * 1000)
    .sort((a, b) => a.m - b.m)
    .slice(0, MAX);
  const cars = await Promise.all(placed.map(async ({ r, at }) => ({
    id: await carMark(env, r.user_id),
    lat: Math.round(at.lat * 1e5) / 1e5,
    lng: Math.round(at.lng * 1e5) / 1e5,
    heading: Number.isFinite(at.heading) ? Math.round(at.heading) : null,
    car: r.car_model_id || null,
  })));
  return { cars };
}
