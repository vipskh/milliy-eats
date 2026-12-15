import { create } from 'zustand';

import {
  clearDemo,
  DISHES,
  dishById,
  extrasOf,
  hasSpice,
  RESTS,
  restById,
  SEED_ORDERS,
  SRV_OPTS,
  sizesOf,
  type Diet,
  type Dish,
  type EatsOrder,
  type ESort,
  type Restaurant,
} from '@/data/eats';
import { applyCard, applyCatalogue, applyItem, applyMenu, applySections, dropItem, dropRestaurant, mapOrder, openNow, stepOf } from '@/features/eats/serverData';
import { eatsTotals } from '@/lib/pricing';
import { eatsApi, eatsOn, type SrvOrder, type SrvQuote } from '@/services/eatsApi';
import type { EatsNote } from '@/services/live';
import { TaxiError } from '@/services/taxi';
import { useRide } from './ride';
import { toast, useUI } from './ui';
import { selectedPay, useWallet } from './wallet';

export type CartLine = { key: string; id: string; rid: string; name: string; img: string; unit: number; qty: number; opts: string; /** The server's option ids (sizes and extras). */ optIds?: number[]; /** The customer's note on this dish (sent to the restaurant). */ note?: string };

// With the taxi server the restaurants come from it: the offline demo's are cleared before the first screen reads them.
if (eatsOn) clearDemo();

export type EFilters = {
  sort: ESort;
  offers: boolean;
  fast: boolean;
  top: boolean;
  free: boolean;
  price: number[];
  diet: Diet[];
};

export const DEFAULT_FILTERS: EFilters = { sort: 'Recommended', offers: false, fast: false, top: false, free: false, price: [], diet: [] };

/** Payment overlay stage: null = hidden, 0/1/2 = steps, 'done', or '3ds' (challenge sheet). */
export type PayStage = null | 0 | 1 | 2 | 'done' | '3ds';

type EatsState = {
  eCat: string;
  eQ: string;
  eFil: EFilters;
  eMode: 'delivery' | 'pickup';
  /** 0 = Standard, 1 = Priority */
  eSpeed: number;
  eTip: number;
  utensils: boolean;
  dropoff: 'door' | 'hand' | 'out';
  eNote: string;
  eCart: CartLine[];
  favs: string[];
  eOrders: EatsOrder[];
  eActive: EatsOrder | null;
  eStep: number;
  eT: number;
  /** Restaurant open/paused flags (admin can pause). Missing = open. */
  restOpen: Record<string, boolean>;
  /** Item-options sheet state. */
  item: string;
  iSize: number;
  iQty: number;
  iEx: string[];
  iSpice: 'Mild' | 'Medium' | 'Hot';
  iNote: string;
  payStage: PayStage;
  payTotal: number;
  ePayErr: string;
  /** Increments when an order is placed → navigate to tracking. */
  placedSeq: number;
  /** Eats on the taxi server: bumps whenever its data (restaurants, menus) is replaced, so the screens read again. */
  eVer: number;
  eLoadedAt: number;
  /** The server's price for the cart (checkout) and why it could not give one. */
  eQuote: SrvQuote | null;
  eQuoteErr: string;
  /** A promo code the customer typed. */
  eCode: string;
  /** One value per checkout: sending it again returns the order already made. */
  eKey: string;
  eBusy: boolean;
  /** The active order as the server has it (courier, times). */
  eSrv: SrvOrder | null;

  set: (o: Partial<EatsState>) => void;
  setFilter: (o: Partial<EFilters>) => void;
  toggleFilterArr: (k: 'price' | 'diet', v: number | Diet) => void;
  clearFilters: () => void;
  toggleFav: (rid: string) => void;
  openItem: (id: string) => void;
  addItem: () => void;
  quickAdd: (d: Dish) => void;
  /**
   * "Order again": a past order's dishes back in the cart from the restaurant's menu as it is now (today's prices; the sizes and extras
   * found by their names). Returns what could not be put back (gone from the menu or sold out), or that the restaurant is closed.
   */
  reorder: (o: SrvOrder) => Promise<{ ok: boolean; closed?: boolean; added: number; missing: string[] }>;
  incLine: (key: string) => void;
  decLine: (key: string) => void;
  /** Starts the (mock Stripe) payment sequence for `due`. */
  startPay: (due: number) => void;
  confirm3ds: () => void;
  fail3ds: () => void;
  placeOrder: (total: number) => void;
  advanceOrder: () => void;
  /** One simulation second for live order tracking. */
  step: () => void;
  /** Eats on the taxi server: loads restaurants, menus, favourites and the orders. */
  load: (force?: boolean) => Promise<void>;
  loadMenu: (rid: string) => Promise<void>;
  /** A note from the Eats cell (services/live.ts watchEats): the restaurant or dish it carries is put in place at once. */
  eatsNote: (n: EatsNote) => void;
  /** A restaurant's hours began or ended while the screen was open: open or closed again from its hours. */
  tickOpen: () => void;
  requote: () => Promise<void>;
  /** Asks the server how the active order is. */
  poll: () => Promise<void>;
  sendReview: (rating: number, text?: string) => Promise<boolean>;
  /** The courier of the active order moved (the live note carries his place): the map follows without asking. */
  livePos: (bookingId: number, lat: number, lng: number, heading: number | null) => void;
};

let payTimers: ReturnType<typeof setTimeout>[] = [];
const later = (ms: number, fn: () => void) => payTimers.push(setTimeout(fn, ms));

export const useEats = create<EatsState>()((set, get) => ({
  eCat: 'All',
  eQ: '',
  eFil: DEFAULT_FILTERS,
  eMode: 'delivery',
  eSpeed: 0,
  eTip: eatsOn ? 0 : 3,
  utensils: false,
  dropoff: 'door',
  eNote: '',
  eCart: [],
  favs: eatsOn ? [] : ['forno', 'sakura'],
  eOrders: eatsOn ? [] : SEED_ORDERS,
  eActive: null,
  eStep: 0,
  eT: 0,
  restOpen: eatsOn ? ({} as Record<string, boolean>) : { nonna: false },
  item: 'pep',
  iSize: 1,
  iQty: 1,
  iEx: [],
  iSpice: 'Medium',
  iNote: '',
  payStage: null,
  payTotal: 0,
  ePayErr: '',
  placedSeq: 0,
  eVer: 0,
  eLoadedAt: 0,
  eQuote: null,
  eQuoteErr: '',
  eCode: '',
  eKey: newKey(),
  eBusy: false,
  eSrv: null,

  set: (o) => set(o),
  setFilter: (o) => set((s) => ({ eFil: { ...s.eFil, ...o } })),
  toggleFilterArr: (k, v) =>
    set((s) => {
      const arr = s.eFil[k] as (number | Diet)[];
      const next = arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
      return { eFil: { ...s.eFil, [k]: next } };
    }),
  clearFilters: () => set({ eQ: '', eCat: 'All', eFil: DEFAULT_FILTERS }),
  toggleFav: (rid) => {
    const fav = get().favs.includes(rid);
    set((s) => ({ favs: fav ? s.favs.filter((x) => x !== rid) : [...s.favs, rid] }));
    if (eatsOn) {
      // the server is told; if it refuses, the heart goes back
      eatsApi.favourite(Number(rid), !fav).catch(() => set((s) => ({ favs: fav ? [...s.favs, rid] : s.favs.filter((x) => x !== rid) })));
    }
    if (!fav) toast('Saved to favourites', restById(rid).name, 'favorite');
  },
  openItem: (id) => {
    const d = dishById(id);
    const sz = sizesOf(d);
    set({ item: id, iSize: Math.max(0, sz.findIndex((s) => s[1] === 0)), iQty: 1, iEx: [], iSpice: 'Medium', iNote: '' });
    useUI.getState().openSheet('item');
  },
  addItem: () => {
    const s = get();
    const d = dishById(s.item);
    const sz = sizesOf(d);
    const ex = extrasOf(d);
    const si = Math.min(s.iSize, sz.length - 1);
    const unit = d.price + sz[si][1] + s.iEx.reduce((a, k) => a + (ex.find((e) => e[0] === k)?.[2] ?? 0), 0);
    const opts =
      [
        sz.length > 1 ? sz[si][0] : '',
        ...s.iEx.map((k) => ex.find((e) => e[0] === k)?.[1] ?? ''),
        hasSpice(d) ? s.iSpice + ' spice' : '',
        s.iNote.trim() ? '“' + s.iNote.trim() + '”' : '',
      ]
      .filter(Boolean)
      .join(' · ') || 'Regular';
    useUI.getState().closeSheet();
    const so = SRV_OPTS[d.id];
    const optIds = so ? [...(so.sizes.length ? [so.sizes[si].id] : []), ...s.iEx.map(Number)] : undefined;
    pushCart(d, unit, s.iQty, opts, undefined, optIds, s.iNote.trim() || undefined);
  },
  reorder: async (o) => {
    const rid = String(o.restaurant.id);
    // a restaurant not listed now (closed, not paying, taken down) or closed for the day takes no order
    if (!RESTS.some((r) => r.id === rid) || get().restOpen[rid] === false) return { ok: false, closed: true, added: 0, missing: [] };
    await get().loadMenu(rid);
    const lines: CartLine[] = [];
    const missing: string[] = [];
    for (const it of o.items ?? []) {
      // the same dish (by its id, else by its name): a sold-out one is not on the menu
      const d = DISHES.find((x) => x.rid === rid && x.id === String(it.item_id)) ?? DISHES.find((x) => x.rid === rid && x.name === it.name);
      if (!d) {
        missing.push(it.name);
        continue;
      }
      const labels = String(it.options || '').split(' · ').map((x) => x.trim()).filter(Boolean);
      const so = SRV_OPTS[d.id];
      const sizes = so?.sizes ?? [];
      const size = sizes.find((x) => labels.includes(x.label)) ?? sizes.find((x) => x.delta === 0) ?? sizes[0];
      const extras = (so?.extras ?? []).filter((x) => labels.includes(x.label));
      const unit = d.price + (size?.delta ?? 0) + extras.reduce((a, x) => a + x.price, 0);
      const opts = [sizes.length > 1 && size ? size.label : '', ...extras.map((x) => x.label)].filter(Boolean).join(' · ') || 'Regular';
      lines.push({
        key: d.id + Date.now() + lines.length,
        id: d.id,
        rid,
        name: d.name,
        img: d.img || restById(rid).img,
        unit,
        qty: Math.max(1, it.qty),
        opts,
        optIds: so ? [...(size ? [size.id] : []), ...extras.map((x) => x.id)] : undefined,
        note: it.note || undefined,
      });
    }
    if (!lines.length) return { ok: false, added: 0, missing };
    // a cart of another restaurant gives way (as adding a dish of another restaurant does)
    set({ eCart: lines });
    void get().requote();
    return { ok: true, added: lines.length, missing };
  },
  quickAdd: (d) => {
    const sz = sizesOf(d);
    const i0 = Math.max(0, sz.findIndex((s) => s[1] === 0));
    const so = SRV_OPTS[d.id];
    pushCart(d, d.price + sz[i0][1], 1, sz.length > 1 ? sz[i0][0] : 'Regular', 'Added to cart', so?.sizes.length ? [so.sizes[i0].id] : undefined);
  },
  incLine: (key) => set((s) => ({ eCart: s.eCart.map((y) => (y.key === key ? { ...y, qty: y.qty + 1 } : y)) })),
  decLine: (key) =>
    set((s) => ({ eCart: s.eCart.map((y) => (y.key === key ? { ...y, qty: y.qty - 1 } : y)).filter((y) => y.qty > 0) })),

  startPay: (due) => {
    payTimers.forEach(clearTimeout);
    payTimers = [];
    const p = selectedPay(useWallet.getState());
    const out = p.test ?? 'ok';
    set({ ePayErr: '', payStage: 0, payTotal: due });
    later(800, () => set({ payStage: 1 }));
    if (out === '3ds') {
      later(1500, () => set({ payStage: '3ds' }));
      return;
    }
    if (out === 'decline') {
      later(1700, () =>
        set({ payStage: null, ePayErr: 'Your card was declined (card_declined). No money was taken — choose another payment method.' }),
      );
      return;
    }
    finishPay(1500);
  },
  confirm3ds: () => {
    set({ payStage: 1 });
    finishPay(700);
  },
  fail3ds: () => set({ payStage: null, ePayErr: 'Authentication failed (authentication_required). Your card was not charged.' }),
  placeOrder: (total) => {
    if (eatsOn) {
      void placeServer();
      return;
    }
    const s = get();
    if (!s.eCart.length) return;
    const r = restById(s.eCart[0].rid);
    const no = 'KE-' + (5532 + s.eOrders.length);
    const o: EatsOrder = {
      no,
      rest: r.name,
      items: s.eCart.map((c) => c.name + (c.qty > 1 ? ' ×' + c.qty : '')).join(', '),
      total,
      date: 'Today',
      status: 'On the way',
      img: r.img,
    };
    set({ eOrders: [o, ...s.eOrders], eActive: o, eStep: 0, eT: 0, eCart: [], placedSeq: s.placedSeq + 1 });
  },
  advanceOrder: () => set((s) => ({ eStep: Math.min(3, s.eStep + 1), eT: 0 })),
  step: () =>
    set((s) => {
      // with the server the order moves when the server says so (poll), not on a clock
      if (eatsOn || !s.eActive || s.eStep >= 3) return {};
      const eT = s.eT + 1;
      if (eT < 6) return { eT };
      const eStep = s.eStep + 1;
      return {
        eT: 0,
        eStep,
        ...(eStep === 3 ? { eOrders: s.eOrders.map((x) => (x.no === s.eActive!.no ? { ...x, status: 'Delivered' as const } : x)) } : {}),
      };
    }),

  load: async (force) => {
    if (!eatsOn) return;
    const s = get();
    if (!force && Date.now() - s.eLoadedAt < 60000) return;
    const at = useRide.getState().pickup;
    try {
      const [cuisines, list] = await Promise.all([eatsApi.cuisines(), eatsApi.restaurants(at)]);
      applyCatalogue(list.restaurants, cuisines);
      const first = s.eLoadedAt === 0;
      // open or closed as the server says (it used to stay "open" on the phone until an order was refused)
      const opened = openNow(Object.fromEntries(list.restaurants.map((r) => [String(r.id), r.open])));
      set((x) => ({ favs: list.favourites.map(String), eVer: x.eVer + 1, eLoadedAt: Date.now(), restOpen: opened }));
      // the person moved (the distances and fees follow the pickup): only the list is asked again, the menus and orders are already here
      if (!first) return;
      const orders = await eatsApi.orders();
      const mapped = orders.map(mapOrder);
      const open = orders.find((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED');
      set((x) => ({ eOrders: mapped, ...(open && !x.eActive ? { eActive: mapOrder(open), eStep: stepOf(open.status), eT: 0, eSrv: open } : {}) }));
      // the menus (the search by a dish reads them; a restaurant's page asks for its own when opened): behind the list already on the
      // screen, four at a time in the list's order — 40 at once made the first opening of Eats slow on a phone's network
      const queue = list.restaurants.slice(0, 40).map((r) => String(r.id));
      await Promise.all(
        Array.from({ length: 4 }, async () => {
          for (let id = queue.shift(); id; id = queue.shift()) await get().loadMenu(id);
        }),
      );
    } catch {
      // the screens show what they have; the next visit tries again
    }
  },
  eatsNote: (n) => {
    if (!eatsOn || n.t === 'hello') return;
    const s = get();
    if (n.t === 'rest') {
      const shown = applyCard(n.card, n.fee, useRide.getState().pickup);
      set((x) => ({ eVer: x.eVer + 1, restOpen: openNow({ ...x.restOpen, [String(n.card.id)]: n.card.open }) }));
      // a restaurant just shown for the first time: its menu (one, for this phone, only when it is new here)
      if (shown && !s.eLoadedAt) return;
      if (shown && !DISHES.some((d) => d.rid === String(n.card.id))) void get().loadMenu(String(n.card.id));
    } else if (n.t === 'rest_gone') {
      dropRestaurant(n.id);
      set((x) => ({ eVer: x.eVer + 1 }));
    } else if (n.t === 'item') {
      applyItem(n.rid, n.item, n.sections);
      set((x) => ({ eVer: x.eVer + 1 }));
    } else if (n.t === 'item_gone') {
      dropItem(n.id);
      set((x) => ({ eVer: x.eVer + 1 }));
    } else if (n.t === 'sections') {
      applySections(n.rid, n.sections);
      set((x) => ({ eVer: x.eVer + 1 }));
    }
    // the cart of that restaurant is priced again at once (a price changed, a dish sold out: the checkout says so)
    const rid = n.t === 'rest' ? n.card.id : n.t === 'rest_gone' ? n.id : n.rid;
    if (s.eCart.length && s.eCart[0].rid === String(rid)) void get().requote();
  },
  tickOpen: () => {
    if (!eatsOn) return;
    const next = openNow(get().restOpen);
    if (Object.entries(next).some(([k, v]) => get().restOpen[k] !== v)) set((x) => ({ restOpen: next, eVer: x.eVer + 1 }));
  },
  loadMenu: async (rid) => {
    if (!eatsOn) return;
    const at = useRide.getState().pickup;
    try {
      applyMenu(await eatsApi.menu(Number(rid), at));
      set((x) => ({ eVer: x.eVer + 1 }));
    } catch {
      // a restaurant whose menu did not load shows empty until the next load
    }
  },
  requote: async () => {
    const s = get();
    if (!eatsOn || !s.eCart.length) {
      set({ eQuote: null, eQuoteErr: '' });
      return;
    }
    const at = useRide.getState().pickup;
    try {
      const quote = await eatsApi.quote({
        restaurant_id: Number(s.eCart[0].rid),
        items: s.eCart.map((l) => ({ item_id: Number(l.id), qty: l.qty, options: l.optIds ?? [], note: l.note })),
        lat: at.lat,
        lng: at.lng,
        mode: orderMode(s),
        tip: s.eTip,
        code: s.eCode.trim() || undefined,
      });
      // the answer is for the cart as it was asked: a newer question has already replaced it otherwise
      if (get().eCart === s.eCart && get().eTip === s.eTip && get().eCode === s.eCode) set({ eQuote: quote, eQuoteErr: '' });
    } catch (e) {
      if (get().eCart === s.eCart) set({ eQuote: null, eQuoteErr: e instanceof TaxiError ? e.message : 'Could not work out the price' });
    }
  },
  poll: async () => {
    const a = get().eActive;
    if (!eatsOn || !a?.id) return;
    try {
      const o = await eatsApi.order(a.id);
      const m = mapOrder(o);
      // while the courier carries it, how far along the road he is (the tracking screen draws it along its map)
      let eT = 0;
      if (o.status === 'PICKED' && o.courier?.lat != null && o.courier.lng != null) {
        const total = km(o.restaurant, o);
        const left = km(o.courier as { lat: number; lng: number }, o);
        eT = total > 0 ? Math.max(0, Math.min(1, 1 - left / total)) * 6 : 0;
      }
      set((x) => ({
        eActive: m,
        eStep: stepOf(o.status),
        eT,
        eSrv: o,
        eOrders: x.eOrders.map((r) => (r.id === m.id ? m : r)),
      }));
    } catch {
      // the next poll
    }
  },
  livePos: (bookingId, lat, lng, heading) => {
    const o = get().eSrv;
    if (!eatsOn || !o || o.booking_id !== bookingId || !o.courier) return;
    set({ eSrv: { ...o, courier: { ...o.courier, lat, lng, heading } } });
  },
  sendReview: async (rating, text) => {
    const a = get().eActive;
    if (!eatsOn || !a?.id) return false;
    try {
      const o = await eatsApi.review(a.id, rating, text);
      // the order's page shows the rating given at once
      if (get().eSrv?.id === o.id) set({ eSrv: o });
      return true;
    } catch (e) {
      toast(e instanceof TaxiError ? e.message : 'Could not send the review', 'Try again', 'error');
      return false;
    }
  },
}));

const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};

function newKey() {
  return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

/** Sends the cart to the taxi server as an order. The server prices it; a refusal (closed, below the minimum, too far…) is shown at checkout. */
async function placeServer() {
  const s = useEats.getState();
  if (!s.eCart.length || s.eBusy) return;
  const at = useRide.getState().pickup;
  useEats.setState({ eBusy: true, ePayErr: '' });
  try {
    const order = await eatsApi.place({
      restaurant_id: Number(s.eCart[0].rid),
      items: s.eCart.map((l) => ({ item_id: Number(l.id), qty: l.qty, options: l.optIds ?? [], note: l.note })),
      lat: at.lat,
      lng: at.lng,
      mode: orderMode(s),
      address: at.addr || at.text,
      tip: s.eTip,
      code: s.eCode.trim() || undefined,
      note: s.eNote.trim() || undefined,
      utensils: s.utensils ? 1 : 0,
      client_key: s.eKey,
      expect_total: s.eQuote?.total,
    });
    const m = mapOrder(order);
    useEats.setState((x) => ({
      eOrders: [m, ...x.eOrders.filter((o) => o.id !== m.id)],
      eActive: m,
      eStep: stepOf(order.status),
      eT: 0,
      eSrv: order,
      eCart: [],
      eQuote: null,
      eCode: '',
      eKey: newKey(),
      placedSeq: x.placedSeq + 1,
    }));
    // the first delivery address is kept for next time
    void eatsApi
      .addresses()
      .then((a) => {
        // an address within about 40 m of a kept one is that one; a new place is kept (and chosen) for next time
        const known = a.find((x) => Math.abs(x.lat - at.lat) < 4e-4 && Math.abs(x.lng - at.lng) < 4e-4);
        return known ? (known.selected ? null : eatsApi.selectAddress(known.id)) : eatsApi.addAddress({ label: a.length ? '' : 'Uy', address: at.addr || at.text, lat: at.lat, lng: at.lng, selected: true });
      })
      .catch(() => {});
  } catch (e) {
    // the total moved since the checkout was shown: the new one is asked for, and the customer sees it before ordering again
    if (e instanceof TaxiError && e.code === 'price_changed') void useEats.getState().requote();
    useEats.setState({ ePayErr: e instanceof TaxiError ? e.message : 'The order was not sent. Check the connection' });
  } finally {
    useEats.setState({ eBusy: false });
  }
}

/** Eats on the server: pickup when the toggle says so and the cart's restaurant allows it, else delivery. */
export function orderMode(s: Pick<EatsState, 'eMode' | 'eCart'>): 'delivery' | 'pickup' {
  const r = s.eCart.length ? RESTS.find((x) => x.id === s.eCart[0].rid) : undefined;
  return s.eMode === 'pickup' && !!r?.pickup ? 'pickup' : 'delivery';
}

function pushCart(d: Dish, unit: number, qty: number, opts: string, msg?: string, optIds?: number[], note?: string) {
  const s = useEats.getState();
  const other = s.eCart.length > 0 && s.eCart[0].rid !== d.rid;
  useEats.setState({
    eCart: [
      ...(other ? [] : s.eCart),
      { key: d.id + Date.now(), id: d.id, rid: d.rid, name: d.name, img: d.img || restById(d.rid).img, unit, qty, opts, optIds, note },
    ],
  });
  toast(other ? 'New cart started' : msg ?? 'Added to cart', qty + ' × ' + d.name, 'shopping_bag');
}

function finishPay(d0: number) {
  later(d0, () => useEats.setState({ payStage: 2 }));
  later(d0 + 700, () => useEats.setState({ payStage: 'done' }));
  later(d0 + 1900, () => {
    const s = useEats.getState();
    useEats.setState({ payStage: null });
    if (s.eCart.length) s.placeOrder(s.payTotal);
  });
}

// ─── Selectors ───────────────────────────────────────────────────────────────────

export const isOpen = (s: Pick<EatsState, 'restOpen'>, id: string) => s.restOpen[id] !== false;

export const cartCount = (s: Pick<EatsState, 'eCart'>) => s.eCart.reduce((a, c) => a + c.qty, 0);
export const cartSubtotal = (s: Pick<EatsState, 'eCart'>) => s.eCart.reduce((a, c) => a + c.unit * c.qty, 0);
export const cartRestaurant = (s: Pick<EatsState, 'eCart'>): Restaurant | null =>
  s.eCart.length ? restById(s.eCart[0].rid) : null;

/** Number of active filters (excluding category and search). */
export const filterCount = (f: EFilters) =>
  (f.sort !== 'Recommended' ? 1 : 0) + (['offers', 'fast', 'top', 'free'] as const).filter((k) => f[k]).length + f.price.length + f.diet.length;

const dishMatch = (q: string) => (d: Dish) => (d.name + ' ' + d.desc + ' ' + d.sec).toLowerCase().includes(q);

/** Restaurant list after category, search and filters — same semantics as the prototype. */
export function filteredRestaurants(s: Pick<EatsState, 'eCat' | 'eQ' | 'eFil'> & { eMode?: EatsState['eMode'] }) {
  const q = s.eQ.trim().toLowerCase();
  const F = s.eFil;
  const passes = (x: Restaurant) =>
    // Pickup on the server: only the restaurants that allow it
    (!(eatsOn && s.eMode === 'pickup') || !!x.pickup) &&
    (s.eCat === 'All' || x.cat === s.eCat) &&
    (!q ||
      (x.name + ' ' + x.cuisine + ' ' + x.diet.join(' ')).toLowerCase().includes(q) ||
      DISHES.some((d) => d.rid === x.id && dishMatch(q)(d))) &&
    (!F.offers || !!x.promo) &&
    (!F.fast || x.tmax <= 30) &&
    (!F.top || x.rating >= 4.7) &&
    (!F.free || x.fee === 0) &&
    (!F.price.length || F.price.includes(x.price)) &&
    F.diet.every((dd) => x.diet.includes(dd));
  const sorters: Partial<Record<ESort, (a: Restaurant, b: Restaurant) => number>> = {
    Rating: (a, b) => b.rating - a.rating,
    'Delivery time': (a, b) => a.tmin - b.tmin,
    Distance: (a, b) => a.dist - b.dist,
    'Delivery fee': (a, b) => a.fee - b.fee,
  };
  let list = RESTS.filter(passes);
  const sorter = sorters[F.sort];
  if (sorter) list = [...list].sort(sorter);
  return list;
}

/** Dish search results for the Eats search box (max 5). */
export const matchingDishes = (q: string) => {
  const qq = q.trim().toLowerCase();
  return qq ? DISHES.filter(dishMatch(qq)).slice(0, 5) : [];
};

/** Full checkout breakdown for the current cart. */
export function checkoutTotals(s: Pick<EatsState, 'eCart' | 'eMode' | 'eSpeed' | 'eTip'>, useCash: boolean, milliyCash: number) {
  const r = cartRestaurant(s) ?? RESTS[0];
  return eatsTotals({
    subtotal: cartSubtotal(s),
    restaurantFee: r.fee,
    pickup: s.eMode === 'pickup',
    priority: s.eSpeed === 1,
    tip: s.eTip,
    milliyCash: useCash ? milliyCash : 0,
  });
}
