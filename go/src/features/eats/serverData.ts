import type { IconName } from '@/components/ui/icon-glyphs';
import { applyServerCatalogue, type Diet, applyServerMenu, DISHES, EATS_OFFERS, RESTS, setServerReviews, SRV_OPTS, type Dish, type EatsOrder, type Restaurant } from '@/data/eats';
import type { SrvCuisine, SrvItem, SrvMenu, SrvOrder, SrvOrderStatus, SrvRestaurant } from '@/services/eatsApi';
import type { EatsFee } from '@/services/live';

/** The server's restaurant in the shape the Eats screens were built on (data/eats.ts). */
export function mapRestaurant(r: SrvRestaurant): Restaurant {
  const names = r.cuisines.map((c) => c.name_uz);
  return {
    id: String(r.id),
    name: r.name,
    cuisine: names.join(' · '),
    cat: names[0] ?? '',
    rating: r.rating ?? 0,
    reviews: r.review_count,
    tmin: r.time_min,
    tmax: r.time_max,
    time: r.time_min + '-' + r.time_max,
    fee: r.delivery_fee ?? 0,
    price: r.price_level,
    dist: (r.distance_m ?? 0) / 1000,
    img: r.image,
    promo: r.promo,
    diet: (r.diet ?? []).filter((d): d is Diet => DIETS.includes(d as Diet)),
    addr: r.address,
    hours: r.hours,
    logo: 'restaurant',
    logoImg: r.logo || undefined,
    minOrder: r.min_order,
    pickup: !!r.pickup,
  };
}

const DIETS: Diet[] = ['Vegetarian', 'Vegan', 'Gluten-free', 'Halal'];

/** The list of restaurants and the cuisines become what the Eats home shows. */
export function applyCatalogue(list: SrvRestaurant[], cuisines: SrvCuisine[]) {
  const cats: [string, IconName][] = [['All', 'restaurant'], ...cuisines.map((c): [string, IconName] => [c.name_uz, (c.icon as IconName) || 'restaurant'])];
  const offers = list
    .filter((r) => r.offers.length)
    .slice(0, 6)
    .map((r) => ({ t: r.offers[0].title, s: r.name, rid: String(r.id) }));
  applyServerCatalogue(list.map(mapRestaurant), cats, offers);
  for (const r of list) keepHours(r);
}

/** Each restaurant's switches, hours and working days, so a screen kept open closes it when its hours end (and opens it when they begin). */
const HOURS: Record<string, { accepting: boolean; opens: number; closes: number; days: number } | null> = {};
function keepHours(r: SrvRestaurant) {
  HOURS[String(r.id)] =
    r.accepting === undefined || r.opens_min === undefined || r.closes_min === undefined
      ? null
      : { accepting: r.accepting, opens: r.opens_min, closes: r.closes_min, days: r.work_days ?? 127 };
}

/**
 * Whether each restaurant takes orders now: the server's `open` worked out again from its hours and working days (Tashkent time), as
 * src/eats.js isOpenNow does — a day off stays closed (dimmed); a night past midnight belongs to the day it began.
 */
export function openNow(list: Record<string, boolean>): Record<string, boolean> {
  const at = Date.now() / 1000 + 5 * 3600;
  const m = Math.floor((at % 86400) / 60);
  // Monday 0 ... Sunday 6 (1 January 1970 was a Thursday)
  const day = (Math.floor(at / 86400) + 3) % 7;
  const works = (bits: number, d: number) => ((bits >> d) & 1) === 1;
  const out = { ...list };
  for (const [id, h] of Object.entries(HOURS)) {
    if (!h) continue;
    out[id] =
      h.accepting &&
      (h.opens <= h.closes ? works(h.days, day) && m >= h.opens && m < h.closes : m >= h.opens ? works(h.days, day) : m < h.closes && works(h.days, (day + 6) % 7));
  }
  return out;
}

/** Whether today (Tashkent) is not one of a restaurant's working days: it stays closed all day, whatever its hours. */
export function dayOffToday(id: string) {
  const h = HOURS[id];
  return !!h && ((h.days >> ((Math.floor((Date.now() / 1000 + 5 * 3600) / 86400) + 3) % 7)) & 1) === 0;
}

/** One restaurant's menu: its dishes (with the section as `sec`) and the sizes and extras the server lists for each. */
export function applyMenu(m: SrvMenu) {
  const rid = String(m.restaurant.id);
  const title = new Map(m.sections.map((s) => [s.id, s.title]));
  SECTIONS[rid] = m.sections;
  const dishes: Dish[] = m.items.filter((i) => i.is_available).map((i) => dishOf(rid, i, title));
  const opts: Record<string, { sizes: { id: number; label: string; delta: number }[]; extras: { id: number; label: string; price: number }[] }> = {};
  for (const i of m.items) {
    opts[String(i.id)] = {
      sizes: i.options.filter((o) => o.kind === 'size').map((o) => ({ id: o.id, label: o.title, delta: o.price_delta })),
      extras: i.options.filter((o) => o.kind === 'extra').map((o) => ({ id: o.id, label: o.title, price: o.price_delta })),
    };
  }
  applyServerMenu(rid, dishes, opts);
  setServerReviews(rid, m.reviews.map((v): [string, number, string, string] => [v.name, v.rating, v.text, when(v.at)]));
}

const STEP: Record<SrvOrderStatus, number> = { PLACED: 0, ACCEPTED: 1, READY: 1, ASSIGNED: 1, PICKED: 2, DELIVERED: 3, CANCELLED: 0 };
/** The tracking screen's step (0-3) for an order's status. */
export const stepOf = (s: SrvOrderStatus) => STEP[s];

const when = (at: number) => {
  const d = new Date(at * 1000);
  const t = new Date();
  if (d.toDateString() === t.toDateString()) return 'Today';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};

export function mapOrder(o: SrvOrder): EatsOrder {
  return {
    id: o.id,
    no: o.number,
    rest: o.restaurant.name,
    items: o.summary ?? (o.items ?? []).map((i) => i.name + (i.qty > 1 ? ' ×' + i.qty : '')).join(', '),
    total: o.total,
    date: when(o.created_at),
    status: o.status === 'DELIVERED' ? 'Delivered' : o.status === 'CANCELLED' ? 'Cancelled' : 'On the way',
    img: o.restaurant.image,
  };
}

// ---- Eats in real time (services/live.ts watchEats): the notes change the data in place, nothing is asked again

/** Each restaurant's sections in their order (the menu groups its dishes by them). */
const SECTIONS: Record<string, { id: number; title: string }[]> = {};

function dishOf(rid: string, i: SrvItem, title: Map<number, string>): Dish {
  return {
    id: String(i.id), rid, sec: (i.section_id !== null && title.get(i.section_id)) || 'Menu', name: i.name, price: i.price, img: i.image,
    desc: i.description, tag: i.tag, kcal: i.kcal ?? 0, flags: i.flags ?? '', secId: i.section_id, sort: i.sort,
  };
}

/** The restaurant's dishes again in the menu's order: their section's place, then their own, then their id (as the server sorts). */
function reorder(rid: string) {
  const at = new Map((SECTIONS[rid] ?? []).map((x, k) => [x.id, k]));
  const mine = DISHES.filter((d) => d.rid === rid);
  const key = (d: Dish) => [d.secId != null && at.has(d.secId) ? at.get(d.secId)! : 1e6, d.sort ?? 100, Number(d.id)];
  mine.sort((a, b) => {
    const x = key(a), y = key(b);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  for (let i = DISHES.length - 1; i >= 0; i--) if (DISHES[i].rid === rid) DISHES.splice(i, 1);
  DISHES.push(...mine);
}

const toRad = Math.PI / 180;
function meters(aLat: number, aLng: number, bLat: number, bLng: number) {
  const h = Math.sin(((bLat - aLat) * toRad) / 2) ** 2 + Math.cos(aLat * toRad) * Math.cos(bLat * toRad) * Math.sin(((bLng - aLng) * toRad) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/**
 * A restaurant's card from its cell, priced for this phone's point with the server's own numbers (src/eats.js card and deliveryFee): a
 * known one is replaced in place, a new one (just approved) is added, one now beyond the delivery radius is taken off. Returns whether
 * it is shown.
 */
export function applyCard(card: SrvRestaurant, fee: EatsFee, at: { lat: number; lng: number }) {
  const d = meters(card.lat, card.lng, at.lat, at.lng);
  const id = String(card.id);
  const i = RESTS.findIndex((r) => r.id === id);
  if (d > fee.max_km * 1000) {
    if (i >= 0) RESTS.splice(i, 1);
    return false;
  }
  const km = (d * fee.road_factor) / 1000;
  const raw = fee.base + Math.max(0, km - fee.included_km) * fee.per_km;
  const priced = Math.min(fee.max, fee.round_to > 0 ? Math.ceil(raw / fee.round_to) * fee.round_to : raw);
  const free = card.offers.some((o) => o.kind === 'free_delivery' && o.min_order === 0);
  const r = mapRestaurant({ ...card, distance_m: Math.round(d), delivery_fee: free ? 0 : priced });
  if (i >= 0) RESTS[i] = r;
  else RESTS.push(r);
  keepHours(card);
  // the deals strip on the Eats home follows the cards
  const k = EATS_OFFERS.findIndex((o) => o.rid === id);
  if (card.offers.length) {
    const o = { t: card.offers[0].title, s: card.name, rid: id };
    if (k >= 0) EATS_OFFERS[k] = o;
    else if (EATS_OFFERS.length < 6) EATS_OFFERS.push(o);
  } else if (k >= 0) EATS_OFFERS.splice(k, 1);
  return true;
}

/** A restaurant no longer shown: its card, deals and dishes go. */
export function dropRestaurant(rid: number) {
  const id = String(rid);
  for (const list of [RESTS, EATS_OFFERS] as { id?: string; rid?: string }[][]) {
    for (let i = list.length - 1; i >= 0; i--) if ((list[i].id ?? list[i].rid) === id) list.splice(i, 1);
  }
  for (let i = DISHES.length - 1; i >= 0; i--) if (DISHES[i].rid === id) DISHES.splice(i, 1);
  delete HOURS[id];
}

/** A dish added or changed: in its place in the menu, or off the menu while sold out (as the menu leaves sold-out dishes out). */
export function applyItem(rid: number, item: SrvItem, sections: { id: number; title: string }[]) {
  const id = String(rid);
  SECTIONS[id] = sections;
  const title = new Map(sections.map((x) => [x.id, x.title]));
  const k = DISHES.findIndex((d) => d.id === String(item.id));
  if (k >= 0) DISHES.splice(k, 1);
  SRV_OPTS[String(item.id)] = {
    sizes: item.options.filter((o) => o.kind === 'size').map((o) => ({ id: o.id, label: o.title, delta: o.price_delta })),
    extras: item.options.filter((o) => o.kind === 'extra').map((o) => ({ id: o.id, label: o.title, price: o.price_delta })),
  };
  if (item.is_available) DISHES.push(dishOf(id, item, title));
  reorder(id);
}

/** A dish deleted. */
export function dropItem(itemId: number) {
  const k = DISHES.findIndex((d) => d.id === String(itemId));
  if (k >= 0) DISHES.splice(k, 1);
  delete SRV_OPTS[String(itemId)];
}

/** The sections renamed, moved, added or deleted: each dish takes its section's new name (a deleted one's dishes go to "Menu"). */
export function applySections(rid: number, sections: { id: number; title: string }[]) {
  const id = String(rid);
  SECTIONS[id] = sections;
  const title = new Map(sections.map((x) => [x.id, x.title]));
  for (const d of DISHES) {
    if (d.rid !== id) continue;
    if (d.secId != null && !title.has(d.secId)) d.secId = null;
    d.sec = (d.secId != null && title.get(d.secId)) || 'Menu';
  }
  reorder(id);
}
