// Shared helpers: responses and errors, phone numbers, distance, signed tokens, settings.
const enc = new TextEncoder();

export class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
export const fail = (status, code, message, extra) => { throw new HttpError(status, code, message, extra); };
export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
export const errorResponse = (e) => json({ error: { code: e.code, message: e.message, ...(e.extra || {}) } }, e.status);

export const now = () => Math.floor(Date.now() / 1000);

/** "+998 90 123-45-67", "901234567" and "998901234567" all become "998901234567"; anything else is null. */
export function normPhone(raw) {
  const d = String(raw ?? '').replace(/\D/g, '');
  if (d.length === 9) return '998' + d;
  return /^998\d{9}$/.test(d) ? d : null;
}

/** Metres between two points on the Earth. */
export function haversine(aLat, aLng, bLat, bLng) {
  const r = Math.PI / 180;
  const dLat = (bLat - aLat) * r;
  const dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

export const validPoint = (p) =>
  p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat >= -90 && p.lat <= 90 && p.lng >= -180 && p.lng <= 180;

// ---------------------------------------------------------------- hashing and tokens
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function sha256hex(text) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(text))); }

/** Compares two secrets without leaking where they differ. */
export async function safeEqual(a, b) {
  const [x, y] = await Promise.all([sha256hex(String(a)), sha256hex(String(b))]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uText = (s) => b64u(enc.encode(s));
const fromB64uText = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

export const TOKEN_TTL = 90 * 24 * 3600;
export async function signToken(env, claims) {
  const body = b64uText(JSON.stringify({ ...claims, exp: now() + TOKEN_TTL }));
  return body + '.' + (await hmac(env.TOKEN_SECRET, body));
}
/** The claims of a token, or null when it is forged or expired. */
export async function verifyToken(env, token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig || !env.TOKEN_SECRET) return null;
  if (!(await safeEqual(sig, await hmac(env.TOKEN_SECRET, body)))) return null;
  try {
    const claims = JSON.parse(fromB64uText(body));
    return claims.exp > now() ? claims : null;
  } catch { return null; }
}

// ---------------------------------------------------------------- settings
export async function loadSettings(db) {
  const { results } = await db.prepare('SELECT key, value FROM settings').all();
  const s = Object.fromEntries(results.map((r) => [r.key, r.value]));
  return {
    dispatch_radius_km: Number(s.dispatch_radius_km) || 5,
    offer_seconds: Number(s.offer_seconds) || 20,
    search_timeout_s: Number(s.search_timeout_s) || 150,
    driver_fresh_s: Number(s.driver_fresh_s) || 90,
    round_to: Number(s.round_to) || 500,
    otp_gap_s: Number(s.otp_gap_s) || 60,
    otp_per_hour: Number(s.otp_per_hour) || 5,
    fixed_price: s.fixed_price === undefined ? 1 : Number(s.fixed_price) ? 1 : 0,
    cancel_fee: s.cancel_fee === undefined ? 5000 : Math.max(0, Number(s.cancel_fee) || 0),
    cancel_free_s: s.cancel_free_s === undefined ? 120 : Math.max(0, Number(s.cancel_free_s) || 0),
    free_wait_s: s.free_wait_s === undefined ? 180 : Math.max(0, Number(s.free_wait_s) || 0),
    min_balance: s.min_balance === undefined ? -30000 : Math.min(0, Number(s.min_balance) || 0),
    schedule_lead_s: s.schedule_lead_s === undefined ? 900 : Math.max(60, Number(s.schedule_lead_s) || 900),
    hall_sub_price: s.hall_sub_price === undefined ? 300000 : Math.max(0, Number(s.hall_sub_price) || 0),
    hall_trial_days: s.hall_trial_days === undefined ? 14 : Math.max(0, Number(s.hall_trial_days) || 0),
    studio_sub_price: s.studio_sub_price === undefined ? 149000 : Math.max(0, Number(s.studio_sub_price) || 0),
    studio_trial_days: s.studio_trial_days === undefined ? 14 : Math.max(0, Number(s.studio_trial_days) || 0),
    // Milliy Biznes: the owner's one month for all his places (bizsub.js); until set, the hall's price and free days
    biz_sub_price: s.biz_sub_price === undefined ? (s.hall_sub_price === undefined ? 300000 : Math.max(0, Number(s.hall_sub_price) || 0)) : Math.max(0, Number(s.biz_sub_price) || 0),
    biz_trial_days: s.biz_trial_days === undefined ? (s.hall_trial_days === undefined ? 14 : Math.max(0, Number(s.hall_trial_days) || 0)) : Math.max(0, Number(s.biz_trial_days) || 0),
    laym_pct: s.laym_pct === undefined ? 10 : Math.min(100, Math.max(0, Number(s.laym_pct) || 0)),
    laym_max_pct: s.laym_max_pct === undefined ? 99 : Math.min(100, Math.max(0, Number(s.laym_max_pct) || 0)),
    laym_welcome: s.laym_welcome === undefined ? 0 : Math.max(0, Number(s.laym_welcome) || 0),
    pass_price: s.pass_price === undefined ? 29000 : Math.max(1000, Number(s.pass_price) || 29000),
    pass_days: s.pass_days === undefined ? 30 : Math.max(1, Number(s.pass_days) || 30),
    pass_wait_s: s.pass_wait_s === undefined ? 900 : Math.max(0, Number(s.pass_wait_s) || 0),
    pass_wait_now_s: s.pass_wait_now_s === undefined ? 300 : Math.max(0, Number(s.pass_wait_now_s) || 0),
    driver_subs: s.driver_subs === undefined ? 0 : Number(s.driver_subs) ? 1 : 0,
    driver_sub_day: s.driver_sub_day === undefined ? 15000 : Math.max(1000, Number(s.driver_sub_day) || 15000),
    driver_sub_week: s.driver_sub_week === undefined ? 80000 : Math.max(1000, Number(s.driver_sub_week) || 80000),
    driver_sub_month: s.driver_sub_month === undefined ? 299900 : Math.max(1000, Number(s.driver_sub_month) || 299900),
    driver_trial_days: s.driver_trial_days === undefined ? 7 : Math.max(0, Number(s.driver_trial_days) || 0),
    // restaurants: a subscription instead of a commission (eatssub.js); on by default, the prices the admin's to set
    eats_subs: s.eats_subs === undefined ? 1 : Number(s.eats_subs) ? 1 : 0,
    eats_sub_week: s.eats_sub_week === undefined ? 80000 : Math.max(1000, Number(s.eats_sub_week) || 80000),
    eats_sub_month: s.eats_sub_month === undefined ? 299900 : Math.max(1000, Number(s.eats_sub_month) || 299900),
    eats_trial_days: s.eats_trial_days === undefined ? 14 : Math.max(0, Number(s.eats_trial_days) || 0),
    // RideCheck (src/ridecheck.js): on unless the admin switches it off
    ridecheck_on: s.ridecheck_on === undefined ? 1 : Number(s.ridecheck_on) ? 1 : 0,
    // the least years of driving to apply (Yandex Pro: 3); 0 asks for none
    driver_min_experience: s.driver_min_experience === undefined ? 3 : Math.max(0, Number(s.driver_min_experience) || 0),
    pass_year_price: s.pass_year_price === undefined ? 279000 : Math.max(1000, Number(s.pass_year_price) || 279000),
    pass_year_days: s.pass_year_days === undefined ? 365 : Math.max(1, Number(s.pass_year_days) || 365),
    schedule_markup_pct: s.schedule_markup_pct === undefined ? 20 : Math.min(200, Math.max(0, Number(s.schedule_markup_pct) || 0)),
    // null: the car model's per_min_wait
    wait_per_min: s.wait_per_min === undefined ? null : Math.max(0, Number(s.wait_per_min) || 0),
    wait_per_min_ahead: s.wait_per_min_ahead === undefined ? null : Math.max(0, Number(s.wait_per_min_ahead) || 0),
    // prices that follow demand (surge.js): off until the app shows the coefficient
    surge_on: Number(s.surge_on) ? 1 : 0,
    surge_max: Math.min(5, Math.max(1, Number(s.surge_max) || 2)),
    // below 1: cheaper while free drivers are more than the people waiting (1 = never cheaper); surge_k_down is how fast it goes down,
    // surge_min_supply the free drivers it takes for the whole of it (none near: never cheaper); surge_step the steps it moves in
    surge_min: s.surge_min === undefined ? 1 : Math.min(1, Math.max(0.1, Number(s.surge_min) || 1)),
    surge_k_down: s.surge_k_down === undefined ? 0.5 : Math.min(1, Math.max(0, Number(s.surge_k_down) || 0)),
    surge_min_supply: Math.max(1, Number(s.surge_min_supply) || 5),
    surge_step: Math.min(0.5, Math.max(0.01, Number(s.surge_step) || 0.1)),
    surge_k: Math.max(0, Number(s.surge_k) || 0.4),
    surge_radius_km: Math.max(0.5, Number(s.surge_radius_km) || 3),
    pin_ttl_s: Math.max(1, Number(s.pin_ttl_s) || 600),
    surge_hold_s: Math.max(1, Number(s.surge_hold_s) || 60),
    surge_lock_s: Math.max(1, Number(s.surge_lock_s) || 300),
    quote_log: s.quote_log === undefined ? 1 : (Number(s.quote_log) ? 1 : 0),
    cells_live: s.cells_live === undefined ? 1 : (Number(s.cells_live) ? 1 : 0),
    meter_live: s.meter_live === undefined ? 1 : (Number(s.meter_live) ? 1 : 0),
    sms_gateway: Number(s.sms_gateway) ? 1 : 0,
    sms_hour_max: Math.max(1, Number(s.sms_hour_max) || 60),
    sms_day_max: Math.max(1, Number(s.sms_day_max) || 300),
    surge_min_demand: Math.max(1, Number(s.surge_min_demand) || 5),
    surge_prior: s.surge_prior === undefined ? 2 : Math.max(0, Number(s.surge_prior) || 0),
    // order chaining: a driver near the end of a trip is offered the next order from near its destination
    chain_on: Number(s.chain_on) ? 1 : 0,
    // Komfort / Komfort+ drivers may take a lower taxi class when none of its own is free (Yandex Go's way); 0 turns it off
    class_up: s.class_up === undefined ? 1 : Number(s.class_up) ? 1 : 0,
    chain_near_m: Math.max(100, Number(s.chain_near_m) || 1500),
    chain_radius_km: Math.max(0.2, Number(s.chain_radius_km) || 2),
  };
}

/**
 * The regions of Uzbekistan with their districts and cities, where a hall can be (the owner picks the region, then one of its places; the
 * passenger filters by them). `center` opens the owner's map there.
 */
export const REGIONS = [
  { name: 'Toshkent shahri', center: [69.2797, 41.3111], places: ['Bektemir', 'Chilonzor', 'Mirobod', 'Mirzo Ulug‘bek', 'Olmazor', 'Sergeli', 'Shayxontohur', 'Uchtepa', 'Yakkasaroy', 'Yashnobod', 'Yangihayot', 'Yunusobod'] },
  { name: 'Toshkent viloyati', center: [69.35, 41.04], places: ['Angren', 'Bekobod', 'Bo‘ka', 'Bo‘stonliq', 'Chinoz', 'Chirchiq', 'Nurafshon', 'Ohangaron', 'Olmaliq', 'Oqqo‘rg‘on', 'O‘rtachirchiq', 'Parkent', 'Piskent', 'Qibray', 'Quyichirchiq', 'Toshkent tumani', 'Yangiyo‘l', 'Yuqorichirchiq', 'Zangiota'] },
  { name: 'Andijon viloyati', center: [72.3442, 40.7821], places: ['Andijon shahri', 'Andijon tumani', 'Asaka', 'Baliqchi', 'Bo‘ston', 'Buloqboshi', 'Izboskan', 'Jalaquduq', 'Marhamat', 'Oltinko‘l', 'Paxtaobod', 'Qo‘rg‘ontepa', 'Shahrixon', 'Ulug‘nor', 'Xo‘jaobod', 'Xonobod'] },
  { name: 'Buxoro viloyati', center: [64.4286, 39.7747], places: ['Buxoro shahri', 'Buxoro tumani', 'G‘ijduvon', 'Jondor', 'Kogon', 'Olot', 'Peshku', 'Qorako‘l', 'Qorovulbozor', 'Romitan', 'Shofirkon', 'Vobkent'] },
  { name: 'Farg‘ona viloyati', center: [71.7843, 40.3864], places: ['Farg‘ona shahri', 'Farg‘ona tumani', 'Bag‘dod', 'Beshariq', 'Buvayda', 'Dang‘ara', 'Furqat', 'Marg‘ilon', 'Oltiariq', 'O‘zbekiston', 'Qo‘qon', 'Qo‘shtepa', 'Quva', 'Quvasoy', 'Rishton', 'So‘x', 'Toshloq', 'Uchko‘prik', 'Yozyovon'] },
  { name: 'Jizzax viloyati', center: [67.8422, 40.1158], places: ['Jizzax shahri', 'Arnasoy', 'Baxmal', 'Do‘stlik', 'Forish', 'G‘allaorol', 'Mirzacho‘l', 'Paxtakor', 'Sharof Rashidov', 'Yangiobod', 'Zafarobod', 'Zarbdor', 'Zomin'] },
  { name: 'Xorazm viloyati', center: [60.6333, 41.55], places: ['Urganch shahri', 'Urganch tumani', 'Bog‘ot', 'Gurlan', 'Hazorasp', 'Qo‘shko‘pir', 'Shovot', 'Tuproqqal’a', 'Xiva', 'Xonqa', 'Yangiariq', 'Yangibozor'] },
  { name: 'Namangan viloyati', center: [71.6726, 40.9983], places: ['Namangan shahri', 'Namangan tumani', 'Chortoq', 'Chust', 'Davlatobod', 'Kosonsoy', 'Mingbuloq', 'Norin', 'Pop', 'To‘raqo‘rg‘on', 'Uchqo‘rg‘on', 'Uychi', 'Yangiqo‘rg‘on'] },
  { name: 'Navoiy viloyati', center: [65.3792, 40.0844], places: ['Navoiy shahri', 'Karmana', 'Konimex', 'Navbahor', 'Nurota', 'Qiziltepa', 'Tomdi', 'Uchquduq', 'Xatirchi', 'Zarafshon'] },
  { name: 'Qashqadaryo viloyati', center: [65.7891, 38.8606], places: ['Qarshi shahri', 'Qarshi tumani', 'Chiroqchi', 'Dehqonobod', 'G‘uzor', 'Kasbi', 'Kitob', 'Koson', 'Ko‘kdala', 'Mirishkor', 'Muborak', 'Nishon', 'Qamashi', 'Shahrisabz', 'Yakkabog‘'] },
  { name: 'Samarqand viloyati', center: [66.9597, 39.6542], places: ['Samarqand shahri', 'Samarqand tumani', 'Bulung‘ur', 'Ishtixon', 'Jomboy', 'Kattaqo‘rg‘on', 'Narpay', 'Nurobod', 'Oqdaryo', 'Pastdarg‘om', 'Paxtachi', 'Payariq', 'Qo‘shrabot', 'Toyloq', 'Urgut'] },
  { name: 'Sirdaryo viloyati', center: [68.7842, 40.4897], places: ['Guliston', 'Boyovut', 'Mirzaobod', 'Oqoltin', 'Sardoba', 'Sayxunobod', 'Shirin', 'Sirdaryo', 'Xovos', 'Yangiyer'] },
  { name: 'Surxondaryo viloyati', center: [67.2783, 37.2242], places: ['Termiz shahri', 'Termiz tumani', 'Angor', 'Bandixon', 'Boysun', 'Denov', 'Jarqo‘rg‘on', 'Muzrabot', 'Oltinsoy', 'Qiziriq', 'Qumqo‘rg‘on', 'Sariosiyo', 'Sherobod', 'Sho‘rchi', 'Uzun'] },
  { name: 'Qoraqalpog‘iston', center: [59.6166, 42.4601], places: ['Nukus', 'Amudaryo', 'Beruniy', 'Bo‘zatov', 'Chimboy', 'Ellikqal’a', 'Kegeyli', 'Mo‘ynoq', 'Nukus tumani', 'Qanliko‘l', 'Qo‘ng‘irot', 'Qorao‘zak', 'Shumanay', 'Taxiatosh', 'Taxtako‘pir', 'To‘rtko‘l', 'Xo‘jayli'] },
];

/** Studio: its two groups and what a studio in each does (the owner picks one; the passenger filters by them). */
export const STUDIO_CATS = [
  {
    id: 'photo', label: { en: 'Photo and video', uz: 'Foto va video', ru: 'Фото и видео' },
    subs: [
      { id: 'photographer', label: { en: 'Photographer', uz: 'Fotograf', ru: 'Фотограф' } },
      { id: 'videographer', label: { en: 'Videographer', uz: 'Videograf', ru: 'Видеограф' } },
      { id: 'photo_studio', label: { en: 'Photo studio', uz: 'Fotostudiya', ru: 'Фотостудия' } },
      { id: 'drone', label: { en: 'Drone shooting', uz: 'Dron bilan suratga olish', ru: 'Съёмка с дрона' } },
    ],
  },
  {
    id: 'wedding', label: { en: 'Wedding services', uz: 'To‘y xizmatlari', ru: 'Свадебные услуги' },
    subs: [
      { id: 'toastmaster', label: { en: 'Toastmaster', uz: 'Tamada', ru: 'Тамада' } },
      { id: 'decor', label: { en: 'Decoration', uz: 'Bezak', ru: 'Оформление' } },
      { id: 'cake', label: { en: 'Cakes', uz: 'Tort', ru: 'Торты' } },
      { id: 'karnay', label: { en: 'Karnay-surnay', uz: 'Karnay-surnay', ru: 'Карнай-сурнай' } },
      { id: 'music', label: { en: 'Singers and DJ', uz: 'Xonanda va DJ', ru: 'Певцы и диджей' } },
      { id: 'cortege', label: { en: 'Wedding cars', uz: 'Kortej', ru: 'Кортеж' } },
    ],
  },
];

/** What the price of a hall can include (the owner ticks them; the hall page lists them). */
export const HALL_SERVICES = [
  { id: 'food', label: { en: 'Food', uz: 'Ovqat', ru: 'Еда' } },
  { id: 'drinks', label: { en: 'Drinks', uz: 'Ichimlik', ru: 'Напитки' } },
  { id: 'waiters', label: { en: 'Waiters', uz: 'Ofitsiantlar', ru: 'Официанты' } },
  { id: 'stage', label: { en: 'Stage', uz: 'Sahna', ru: 'Сцена' } },
  { id: 'sound_light', label: { en: 'Sound and light', uz: 'Ovoz va yoritgich', ru: 'Звук и свет' } },
  { id: 'decor', label: { en: 'Decoration', uz: 'Bezak', ru: 'Оформление' } },
  { id: 'parking', label: { en: 'Parking', uz: 'Avtoturargoh', ru: 'Парковка' } },
  { id: 'bride_room', label: { en: 'Bride room', uz: 'Kuyov-kelin xonasi', ru: 'Комната невесты' } },
  { id: 'ac', label: { en: 'Air conditioning', uz: 'Konditsioner', ru: 'Кондиционер' } },
];

/** What a passenger can ask of the driver (free). extra: the cards on the class page; special: the "What do we tell the driver?" switches. */
export const ORDER_OPTIONS = [
  { id: 'pets', kind: 'extra', label: { en: 'With a pet', uz: 'Jonivor bilan', ru: 'С питомцем' } },
  { id: 'own_door', kind: 'extra', only: ['black', 'premier'], label: { en: 'I open the door myself', uz: 'Eshikni o‘zim ochaman', ru: 'Дверь открою сам' } },
  { id: 'find_help', kind: 'special', label: { en: 'Help me find the car', uz: 'Mashina topishda yordam bering', ru: 'Помогите найти машину' } },
  { id: 'text_only', kind: 'special', label: { en: 'I communicate by text', uz: 'Matn orqali muloqot qilaman', ru: 'Общаюсь текстом' } },
  { id: 'hear_only', kind: 'special', label: { en: 'I cannot speak, but I can hear you', uz: 'Gapirmayman, ammo sizni eshitaman', ru: 'Не говорю, но слышу вас' } },
  { id: 'wheelchair', kind: 'special', label: { en: 'I am in a wheelchair', uz: 'Nogironlar aravachasidaman', ru: 'Я на инвалидной коляске' } },
];
