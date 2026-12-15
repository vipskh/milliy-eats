// Address search for the apps: the passenger types an address (search) or moves the pin on the map (reverse). The geocoder is one
// place (GEOCODER_URL; the public OpenStreetMap Nominatim by default), asked through this server so that it can be swapped for another
// one without touching the apps, and so that its answers are kept (cache) and one user cannot flood it.
import { fail, now } from './lib.js';

const DEFAULT_URL = 'https://nominatim.openstreetmap.org';
const SEARCH_TTL = 7 * 86400;
const REVERSE_TTL = 30 * 86400;
const PER_MINUTE = 90;
// Tashkent: results near the user (or near it) come first, the whole country is still searched
const TASHKENT = { lat: 41.3111, lng: 69.2797 };

// Yandex Geocoder (GEOCODER_PROVIDER=yandex + the secret YANDEX_GEOCODER_KEY). NOTE the terms: under Yandex's free licence its results may
// only be shown on a Yandex map, and nothing that tracks vehicles is allowed; using it for address search in an app with another map
// needs the commercial licence. Off unless configured.
const YANDEX_URL = 'https://geocode-maps.yandex.ru';
const useYandex = (env) => env.GEOCODER_PROVIDER === 'yandex' && !!env.YANDEX_GEOCODER_KEY;
const UZ_BBOX = '55.9,37.1~73.2,45.6';   // Uzbekistan: results stay in the country

const base = (env) => (env.GEOCODER_URL || DEFAULT_URL).replace(/\/+$/, '');

async function cached(env, key, ttl, fetcher) {
  const row = await env.DB.prepare('SELECT v, at FROM geo_cache WHERE k = ?').bind(key).first();
  if (row && now() - row.at < ttl) return JSON.parse(row.v);
  const value = await fetcher();
  if (value) await env.DB.prepare('INSERT INTO geo_cache (k, v, at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, at = excluded.at').bind(key, JSON.stringify(value), now()).run();
  return value;
}

async function ask(env, path) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    // Nominatim's usage policy wants an identifying User-Agent
    const res = await fetch(base(env) + path, { headers: { 'User-Agent': 'milliy-taxi-server/1.0', Accept: 'application/json' }, signal: ctl.signal });
    if (!res.ok) throw new Error('geocoder ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** "Amir Temur ko'chasi 15" from an OSM place: the street and number, else the name, else the neighbourhood. */
function shortName(it) {
  const a = it.address || {};
  const street = a.road || a.pedestrian || a.footway || a.path || '';
  const named = it.name || a.amenity || a.shop || a.tourism || a.building || '';
  if (named && !/^\d+$/.test(named)) return street && a.house_number && named === street ? `${street} ${a.house_number}` : named;
  if (street) return a.house_number ? `${street} ${a.house_number}` : street;
  return a.neighbourhood || a.suburb || a.city_district || a.city || String(it.display_name || '').split(',')[0] || '';
}
/** The rest of the address, without the country and the postcode. */
function longName(it) {
  const parts = String(it.display_name || '').split(',').map((s) => s.trim()).filter(Boolean);
  return parts.filter((p) => !/^\d{5,6}$/.test(p) && !/^(O‘zbekiston|Oʻzbekiston|Uzbekistan|Узбекистан)$/i.test(p)).slice(0, 4).join(', ');
}
/** A Yandex GeoObject as the apps' place: the street and number as the name, the town and the rest as the address. */
export function yandexPlace(o) {
  const meta = o?.metaDataProperty?.GeocoderMetaData;
  const [lng, lat] = String(o?.Point?.pos ?? '').split(' ').map(Number);
  const rest = String(o?.description ?? '').split(',').map((s) => s.trim()).filter((s) => s && !/^(Узбекистан|Uzbekistan|O‘zbekiston)$/i.test(s));
  const name = String(o?.name ?? '').trim();
  return { id: 'ya' + (meta?.text ? [...meta.text].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) : Math.round(lat * 1e5) + '_' + Math.round(lng * 1e5)), name, addr: [name, ...rest].slice(0, 4).join(', '), lat, lng };
}
/**
 * Where the phone approximately is, from its network address: for a phone whose GPS is off or refused (as Yandex Go still finds you).
 * Cloudflare puts the address's city on the request (`request.cf`), so no other service is asked and nothing is stored.
 * found: false when the request carries no place (a local test server, a private network).
 */
export function ipPlace(req) {
  const cf = req.cf || {};
  const lat = Number(cf.latitude);
  const lng = Number(cf.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { found: false };
  return { found: true, lat, lng, city: String(cf.city || ''), country: String(cf.country || ''), accuracy_m: 5000 };
}

export const yandexPlaces = (j) => (j?.response?.GeoObjectCollection?.featureMember ?? []).map((m) => yandexPlace(m.GeoObject)).filter((p) => p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng));

/** The language of Yandex's answer for the app's one: Uzbek (Latin), Russian or English. */
export const yandexLang = (lang) => (lang === 'ru' ? 'ru_RU' : lang === 'en' ? 'en_US' : 'uz_UZ');

async function askYandex(env, query, lang = 'uz_UZ') {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    const res = await fetch((env.GEOCODER_URL || YANDEX_URL).replace(/\/+$/, '') + '/1.x/?format=json&lang=' + lang + '&apikey=' + encodeURIComponent(env.YANDEX_GEOCODER_KEY) + '&' + query, { signal: ctl.signal });
    if (!res.ok) throw new Error('yandex ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const place = (it) => ({ id: 'osm' + (it.place_id ?? it.osm_id), name: shortName(it), addr: longName(it), lat: Number(it.lat), lng: Number(it.lon) });

/** Up to 8 places for what the user typed. `near` (lat, lng) makes the closer ones come first. */
export async function search(env, userId, q, near, lang = 'uz_UZ') {
  const text = String(q ?? '').trim().replace(/\s+/g, ' ').slice(0, 100);
  if (text.length < 2) return [];
  const c = near && Number.isFinite(near.lat) && Number.isFinite(near.lng) ? near : TASHKENT;
  const d = 0.35;   // about 35 km: the area the results are weighted towards
  const view = `${(c.lng - d).toFixed(3)},${(c.lat + d).toFixed(3)},${(c.lng + d).toFixed(3)},${(c.lat - d).toFixed(3)}`;
  const key = 's:' + text.toLowerCase() + ':' + c.lat.toFixed(2) + ',' + c.lng.toFixed(2);
  const items = await cached(env, (useYandex(env) ? 'y' : '') + key, SEARCH_TTL, async () => {
    await limit(env, userId);
    if (useYandex(env)) return yandexPlaces(await askYandex(env, `geocode=${encodeURIComponent(text)}&results=8&ll=${c.lng},${c.lat}&spn=0.7,0.7&rspn=0&bbox=${UZ_BBOX}`, lang));
    const list = await ask(env, `/search?q=${encodeURIComponent(text)}&format=jsonv2&addressdetails=1&limit=8&countrycodes=uz&accept-language=uz,ru&viewbox=${view}&bounded=0`);
    return Array.isArray(list) ? list.map(place).filter((p) => p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng)) : [];
  });
  return items || [];
}

/** The address of a point on the map. */
export async function reverse(env, userId, lat, lng, lang = 'uz_UZ') {
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) fail(400, 'bad_point', 'Nuqta noto‘g‘ri');
  const key = `r:${lat.toFixed(4)},${lng.toFixed(4)}`;
  const it = await cached(env, (useYandex(env) ? 'y' : '') + key, REVERSE_TTL, async () => {
    await limit(env, userId);
    if (useYandex(env)) return yandexPlaces(await askYandex(env, `geocode=${lng},${lat}&sco=longlat&kind=house&results=1`, lang))[0] ?? null;
    const j = await ask(env, `/reverse?lat=${lat}&lon=${lng}&format=jsonv2&addressdetails=1&zoom=18&accept-language=uz,ru`);
    return j && !j.error ? place({ ...j, lat: j.lat ?? lat, lon: j.lon ?? lng }) : null;
  });
  return it || { id: 'pin', name: '', addr: '', lat, lng };
}

async function limit(env, userId) {
  const t = now();
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM geo_log WHERE user_id = ? AND at >= ?').bind(userId, t - 60).first();
  if (n.n >= PER_MINUTE) fail(429, 'too_many', 'Juda ko‘p qidiruv: bir daqiqadan keyin urinib ko‘ring');
  await env.DB.batch([env.DB.prepare('INSERT INTO geo_log (user_id, at) VALUES (?, ?)').bind(userId, t), env.DB.prepare('DELETE FROM geo_log WHERE at < ?').bind(t - 3600)]);
}
