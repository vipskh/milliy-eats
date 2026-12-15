import { create } from 'zustand';

import type { RidePhase } from '@/data/map';
import { DRIVER_REPLIES } from '@/data/misc';
import { PLACES, type Place } from '@/data/places';
import { SEED_TRIPS, SEED_UPCOMING, type Trip, type Upcoming } from '@/data/trips';
import { carLabel, CARS, DRIVER, vOf } from '@/data/vehicles';
import { ini, phoneFmt } from '@/lib/format';
import { config } from '@/services/config';
import { taxi, taxiCall, taxiOn, TaxiError, type ServerBooking, type ServerMsg, type TripRoute } from '@/services/taxi';
import { QUOTE_META, SERVER_QUOTE, SURGE_NOW, TARIFF, YANDEX_ETA } from '@/lib/pricing';
import { yandexDriveSeconds } from '@/services/yandexEta';
import { useSuggestionStore } from '@/lib/suggestions';
import { CLASS_INFO, ORDER_OPTIONS, TERMS } from '@/lib/classinfo';
import * as Location from 'expo-location';
import { PICKUP, PICKUP_GEO } from '@/data/places';
import { openSheet, toast } from './ui';

/** The RideCheck question last shown (its asked_at): a booking polled again does not open it twice. */
let rideCheckShown = 0;
import { useApp } from './app';
import { fmtT, money, nowMinutes, parseT } from '@/lib/format';
import { payTrip } from '@/services/payTrip';
import { loadUpcoming, loadWallet, syncFromServer } from '@/services/sync';
import { BOOKING_FEE, baseFare, discountOf, tripMinutes } from '@/lib/pricing';
import { paysByCard, selectedPay, selectedPromo, useWallet } from './wallet';

export type When = { short: string; full: string };
/** Who an order is for, when it is not the passenger. */
export type Other = { name: string; phone: string };
export type ParcelSize = 'doc' | 'small' | 'medium' | 'large';
/** A delivery or cargo order: who receives it, how big it is, what it is. */
export type Parcel = { name: string; phone: string; size: ParcelSize; note: string };
export type ChatMsg = { me: boolean; t: string; time: string; id?: number };
export type CallState = { st: 'idle' | 'ringing' | 'live'; t: number; secs: number; mute: boolean; spk: boolean };
/** Activity tab segment (`actSeg` in the prototype): Upcoming / Rides / Eats. */
export type ActivitySeg = 'up' | 'past' | 'orders';

/** Upcoming days for the schedule sheet (index 0 = today). */
export function scheduleDays() {
  return Array.from({ length: 7 }, (_, i) => {
    const dt = new Date();
    dt.setDate(dt.getDate() + i);
    const sh = dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return {
      wd: i === 0 ? 'Today' : i === 1 ? 'Tmrw' : dt.toLocaleDateString('en-US', { weekday: 'short' }),
      dn: String(dt.getDate()),
      mo: dt.toLocaleDateString('en-US', { month: 'short' }),
      short: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : sh,
      full: sh,
    };
  });
}

/** Half-hour pickup slots from 6:00 AM to 11:30 PM. */
export const SLOTS = Array.from({ length: 36 }, (_, i) => fmtT(360 + i * 30));

type RideState = {
  ph: RidePhase;
  dest: Place | null;
  /** Where the driver comes to: the phone's position, or where the passenger moved the pin. */
  pickup: { lat: number; lng: number; text: string; addr: string; acc?: number };
  /** Counts the changes the map has to follow (the passenger did not make them by dragging the map). */
  pickupFocus: number;
  setPickup: (p: { lat: number; lng: number; text?: string; addr?: string; acc?: number }, o?: { focus?: boolean }) => void;
  /** Reads the phone's GPS into the pickup. */
  locate: (quiet?: boolean) => Promise<void>;
  veh: string;
  when: When | null;
  /** Schedule sheet selection. */
  sDay: number;
  sTime: string;
  sPeriod: string | null;
  stop: boolean;
  stopQ: string;
  /** The place chosen for the stop on the way (Add stop). */
  stopPlace: Place | null;
  setStopPlace: (p: Place | null) => void;
  /** Seconds spent finding a driver. */
  findT: number;
  /** Driver approach progress 0..1. */
  drvT: number;
  arrived: boolean;
  arrT: number;
  /** Trip progress 0..1. */
  tripT: number;
  /** Simulation tick counter (drives ambient cars). */
  tick: number;
  msgs: ChatMsg[];
  typing: boolean;
  chatRead: boolean;
  call: CallState;
  trips: Trip[];
  /** Most recently completed trip (rate screen). */
  last: Trip | null;
  /** Increments whenever a trip completes → navigation to the rate screen. */
  completedSeq: number;
  upcoming: Upcoming[];
  /** Vehicle shown in the vehicle-details sheet. */
  vSel: string | null;
  /** Indices of CONTACTS selected in the share sheet. */
  share: number[];
  /** Selected Activity tab segment (e.g. set to 'up' after reserving a ride). */
  activitySeg: ActivitySeg;
  /** Taxi server: its view of the booking in hand (null when none). */
  booking: ServerBooking | null;
  /** Taxi server: a booking being cancelled, so a poll that still sees it open does not bring it back. */
  cancelling: number | null;
  /** Taxi server: follows the booking the server reports. */
  applyBooking: (b: ServerBooking) => void;
  /** The driver moved (a live note, services/live.ts): his car on the map, without asking the server. */
  livePos: (id: number, lat: number, lng: number, heading: number | null) => void;
  /** Taxi server: asks for the booking's state. */
  poll: () => Promise<void>;
  /** Taxi server: tariffs and past trips. */
  loadServer: () => Promise<void>;
  /** Taxi server: the stars of the rate screen. */
  parcel: Parcel | null;
  setParcel: (p: Parcel | null) => void;
  /** What the passenger asks of the driver (a pet, the door, special needs), a note, and who the ride is for. */
  extras: string[];
  toggleExtra: (id: string) => void;
  orderNote: string;
  setOrderNote: (t: string) => void;
  forOther: Other | null;
  setForOther: (o: Other | null) => void;
  rateServer: (stars: number, extra?: { tags?: string[]; tip?: number; comment?: string }) => void;
  /** Taxi server: the rider's own figures (trips, member since, rating). */
  meStats: { trips_total: number; since: number; rating: number | null } | null;
  /** Taxi server: the chat with the driver. */
  loadChat: () => Promise<void>;

  pickDest: (p: Place) => void;
  setVeh: (id: string) => void;
  setPhase: (ph: RidePhase) => void;
  rideBack: () => void;
  /** Returns 'reserved' when a scheduled ride was booked instead of requested. */
  confirmVehicle: () => 'reserved' | 'pickup';
  confirmPickup: () => void;
  cancelFinding: () => void;
  cancelRide: () => void;
  requestCourier: (dropoff: string, recipient: string) => void;
  setWhen: (w: When | null) => void;
  setSchedule: (o: Partial<Pick<RideState, 'sDay' | 'sTime' | 'sPeriod'>>) => void;
  toggleStop: () => void;
  setStopQ: (q: string) => void;
  cancelUpcoming: (id: string) => void;
  setVSel: (id: string | null) => void;
  toggleShare: (i: number) => void;
  setActivitySeg: (seg: ActivitySeg) => void;
  send: (text: string) => void;
  markChatRead: () => void;
  startCall: () => void;
  endCall: () => void;
  toggleMute: () => void;
  toggleSpk: () => void;
  /** Applies the rating screen's tip to a completed trip. */
  rateTrip: (id: string, tip: number) => void;
  /** One simulation second. `paused` mirrors the prototype pausing while a sheet is open. */
  step: (paused: boolean) => void;
};

/** Fare figures for the current selection. */
export function quote(vid: string, dest: Place | null) {
  const d = dest ?? PLACES[0];
  const v = vOf(vid);
  const pr = selectedPromo(useWallet.getState());
  const fare = baseFare(v, d.km);
  const disc = discountOf(fare, pr);
  return { fare, disc, total: fare - disc, minutes: tripMinutes(d.km), v, d, promo: pr };
}

export const useRide = create<RideState>()((set, get) => ({
  ph: 'home',
  dest: null,
  veh: taxiOn ? 'go' : 'comfort',
  when: null,
  sDay: 1,
  sTime: '8:30 AM',
  sPeriod: null,
  stop: false,
  stopQ: '',
  stopPlace: null,
  findT: 0,
  drvT: 0,
  arrived: false,
  arrT: 0,
  tripT: 0,
  tick: 0,
  msgs: taxiOn ? [] : [{ me: false, t: 'Hi Maya, I’m on my way. See you in a few minutes.', time: fmtT(nowMinutes() + 2) }],
  typing: false,
  chatRead: false,
  call: { st: 'idle', t: 0, secs: 0, mute: false, spk: false },
  trips: taxiOn ? [] : SEED_TRIPS,
  last: null,
  completedSeq: 0,
  upcoming: taxiOn ? [] : SEED_UPCOMING,
  booking: null,
  meStats: null,
  cancelling: null,
  vSel: null,
  share: [0],
  activitySeg: 'past',

  pickup: { ...PICKUP_GEO, text: PICKUP.short, addr: PICKUP.full },
  pickupFocus: 0,
  setPickup: (p, o) => {
    const prev = get().pickup;
    const moved = Math.abs(prev.lat - p.lat) > 1e-6 || Math.abs(prev.lng - p.lng) > 1e-6;
    // the accuracy belongs to the GPS fix: a moved pin or a searched place has none
    const next = { lat: p.lat, lng: p.lng, text: p.text ?? (moved ? '' : prev.text), addr: p.addr ?? (moved ? '' : prev.addr), acc: p.acc ?? (moved ? undefined : prev.acc) };
    Object.assign(PICKUP_GEO, { lat: p.lat, lng: p.lng });
    Object.assign(PICKUP, { short: next.text || 'Pickup', full: next.addr || next.text || 'Pickup', hint: next.addr });
    set((s) => ({ pickup: next, pickupFocus: o?.focus ? s.pickupFocus + 1 : s.pickupFocus }));
    if (taxiOn && p.text === undefined) nameThePickup(p.lat, p.lng, true, p.acc != null);
    requote();
  },
  locate: async (quiet) => {
    try {
      // every call has a time limit: on some phones one of them never answers, and the map then stayed on the demo spot for good
      let perm = await within(Location.getForegroundPermissionsAsync(), 2000);
      if (!perm?.granted) perm = await within(Location.requestForegroundPermissionsAsync(), 20000);
      console.log('locate: permission', perm?.granted ?? 'no answer');
      if (!perm?.granted) throw new Error('denied');
      // the phone's last fix first, at once (a fresh one can take long indoors, or never come)
      const last = await within(Location.getLastKnownPositionAsync(), 1500);
      console.log('locate: last', last ? last.coords.latitude + ',' + last.coords.longitude : 'none');
      if (last) get().setPickup({ lat: last.coords.latitude, lng: last.coords.longitude, acc: last.coords.accuracy ?? undefined }, { focus: true });
      // then the GPS itself for up to 12 s, as Yandex Go does: a cached fix is skipped (Android hands the same ~100 m one back every time),
      // each better fix moves the pickup, and it stops at 20 m, or when the person moves the pin himself
      fixWatch?.remove();
      fixWatch = null;
      const t0 = Date.now();
      let best = last ? (last.coords.accuracy ?? 999) : 999;
      let fresh = false;
      let mine = last ? { lat: last.coords.latitude, lng: last.coords.longitude } : null;
      let over = false;
      const done = () => {
        if (over) return;
        over = true;
        fixWatch?.remove();
        fixWatch = null;
        clearTimeout(timer);
        console.log('locate: done', fresh ? Math.round(best) + ' m' : 'no fresh fix');
        if (!quiet) {
          if (fresh || last) toast('Location updated', 'Accurate to ' + Math.round(best) + ' m', 'my_location');
          else void approximate(quiet);
        }
        // no fix at all (the GPS is off): the place of the network address, quietly
        else if (!fresh && !last) void approximate(true);
      };
      const timer = setTimeout(done, 12000);
      const sub = await within(
        Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 }, (l) => {
          if (over || l.timestamp < t0 - 1000) return; // finished, or an old fix from the phone's cache
          const p = get().pickup;
          // the person moved the pin (or picked a place): his choice wins
          if (mine && (Math.abs(p.lat - mine.lat) > 1e-6 || Math.abs(p.lng - mine.lng) > 1e-6)) return done();
          const acc = l.coords.accuracy ?? 999;
          console.log('locate: fix', l.coords.latitude + ',' + l.coords.longitude, Math.round(acc) + ' m');
          if (!fresh || acc < best) {
            fresh = true;
            best = acc;
            mine = { lat: l.coords.latitude, lng: l.coords.longitude };
            get().setPickup({ ...mine, acc }, { focus: true });
          }
          if (acc <= 20) done();
        }),
        3000,
      );
      if (sub && over) sub.remove();
      else if (sub) fixWatch = sub;
      if (!sub && !last && !over) {
        over = true;
        clearTimeout(timer);
        throw new Error('no fix');
      }
    } catch {
      // the GPS is refused or gives nothing: the phone is found by its network address, as Yandex Go does
      void approximate(quiet);
    }
  },
  pickDest: (dest) => {
    // a car the taxi server does not have (a leftover choice) is replaced by the first one it has
    const veh = taxiOn && !TARIFF[get().veh] ? 'go' : get().veh;
    set({ dest, ph: 'choose', veh });
    requote();
  },
  setVeh: (veh) => set({ veh }),
  setPhase: (ph) => set({ ph }),
  // back to the home screen without ordering: what was set for that order (someone else, the wishes, the note, the parcel, the stop) goes
  // too, or the next order would silently carry it (the driver would call the other person)
  rideBack: () =>
    set((s) =>
      s.ph === 'pickup'
        ? { ph: 'choose' }
        : { ph: 'home', dest: null, forOther: null, extras: [], orderNote: '', parcel: null, stop: false, stopQ: '', stopPlace: null },
    ),
  confirmVehicle: () => {
    const s = get();
    if (s.when) {
      const q = quote(s.veh, s.dest);
      if (taxiOn) void reserveOnServer();
      set({
        upcoming: [{ id: 'u' + Date.now(), dest: q.d.name, when: s.when.full, veh: q.v.name, price: money(q.total) }, ...s.upcoming],
        ph: 'home',
        dest: null,
        when: null,
      });
      return 'reserved';
    }
    set({ ph: 'pickup' });
    return 'pickup';
  },
  confirmPickup: () => {
    set({ ph: 'finding', findT: 0 });
    if (taxiOn) void book();
  },
  cancelFinding: () => {
    if (taxiOn) cancelOnServer();
    set({ ph: 'choose' });
  },
  cancelRide: () =>
    taxiOn
      ? (cancelOnServer(), set({ ph: 'home', dest: null }))
      : set((s) => {
      const d = s.dest ?? PLACES[0];
      const t: Trip = {
        ...SEED_TRIPS[3],
        id: 'c' + Date.now(),
        dest: d.name,
        addr: d.addr,
        date: 'Today',
        time: fmtT(nowMinutes()),
        vid: s.veh,
        veh: vOf(s.veh).name,
        price: 0,
        fare: 0,
        fee: 0,
      };
      return { ph: 'home', dest: null, trips: [t, ...s.trips] };
    }),
  requestCourier: (dropoff, recipient) =>
    set({
      veh: 'courier',
      dest: { id: 'courier', name: dropoff, addr: 'Package for ' + recipient, km: 3.4, icon: 'package_2' },
      ph: 'finding',
      findT: 0,
    }),
  // a ride booked ahead is priced higher: the fares are asked again
  setWhen: (when) => {
    set({ when });
    requote();
  },
  setSchedule: (o) => set(o),
  toggleStop: () => {
    set((s) => ({ stop: !s.stop, stopQ: '', stopPlace: null }));
    requote();
  },
  setStopPlace: (stopPlace) => {
    set({ stopPlace });
    requote();
  },
  setStopQ: (stopQ) => set({ stopQ }),
  cancelUpcoming: (id) => {
    if (taxiOn && id.startsWith('s')) void taxi.scheduledCancel(Number(id.slice(1))).catch(() => {});
    set((s) => ({ upcoming: s.upcoming.filter((u) => u.id !== id) }));
  },
  setVSel: (vSel) => set({ vSel }),
  toggleShare: (i) => set((s) => ({ share: s.share.includes(i) ? s.share.filter((x) => x !== i) : [...s.share, i] })),
  setActivitySeg: (activitySeg) => set({ activitySeg }),
  loadChat: async () => {
    const b = get().booking;
    if (!b) return;
    if (chatFor !== b.id) {
      chatFor = b.id;
      chatLast = 0;
      set({ msgs: [] });
    }
    try {
      const { messages } = await taxi.messages(b.id, chatLast);
      addMsgs(messages);
      set((s) => (s.booking && s.booking.id === b.id ? { booking: { ...s.booking, chat_unread: 0 } } : s));
    } catch {
      // the next look tries again
    }
  },
  send: (text) => {
    const t = text.trim();
    if (!t) return;
    if (taxiOn) {
      void sendChatServer(t);
      return;
    }
    const n = get().msgs.filter((m) => m.me).length;
    const time = fmtT(nowMinutes());
    set((s) => ({ msgs: [...s.msgs, { me: true, t, time }], typing: true }));
    setTimeout(
      () => set((s) => ({ msgs: [...s.msgs, { me: false, t: DRIVER_REPLIES[n % DRIVER_REPLIES.length], time }], typing: false })),
      1600,
    );
  },
  markChatRead: () => set({ chatRead: true }),
  startCall: () => set({ call: { st: 'ringing', t: 0, secs: 0, mute: false, spk: false } }),
  endCall: () => set({ call: { st: 'idle', t: 0, secs: 0, mute: false, spk: false } }),
  toggleMute: () => set((s) => ({ call: { ...s.call, mute: !s.call.mute } })),
  toggleSpk: () => set((s) => ({ call: { ...s.call, spk: !s.call.spk } })),
  rateTrip: (id, tip) =>
    set((s) => ({
      trips: s.trips.map((t) => (t.id === id ? { ...t, tip, price: t.price + tip } : t)),
      last: s.last && s.last.id === id ? { ...s.last, tip, price: s.last.price + tip } : s.last,
    })),

  applyBooking: (b) => {
    const s = get();
    if (s.cancelling === b.id && b.status !== 'CANCELLED') return;
    const prev = s.booking;
    const o: Partial<RideState> = { booking: b };
    // RideCheck asks "Is everything OK?": the sheet opens once per question (src/features/ride/sheets/RideCheckSheet.tsx)
    if (b.ridecheck && b.ridecheck.asked_at !== rideCheckShown) {
      rideCheckShown = b.ridecheck.asked_at;
      openSheet('ridecheck');
    }
    const v = vOf(b.car.id);
    if (s.veh !== b.car.id) o.veh = b.car.id;
    if (!s.dest && b.to)
      o.dest = { id: 'srv' + b.id, name: b.to.text || 'Destination', addr: '', km: Math.round((b.estimate.distance_m ?? 0) / 100) / 10, icon: 'place', lat: b.to.lat, lng: b.to.lng };

    if (b.status === 'SEARCHING') {
      if (s.ph !== 'finding') o.ph = 'finding';
      if (prev && (prev.status === 'ACCEPTED' || prev.status === 'ARRIVED')) toast('Haydovchi bekor qildi', 'Yangisini qidiryapmiz', 'info');
    } else if (b.status === 'ACCEPTED' || b.status === 'ARRIVED') {
      showDriver(b);
      // the time the driver needs is Yandex's (his car to the pickup, with traffic) counted down from when the map got it; the server's
      // straight-line guess stands until then, and again if the countdown runs out before he is there
      const yEta = YANDEX_ETA.bookingId === b.id && YANDEX_ETA.at ? YANDEX_ETA.s - (Date.now() - YANDEX_ETA.at) / 1000 : 0;
      const eta = yEta > 20 ? yEta : (b.driver?.eta_s ?? null);
      if (etaFor !== b.id) {
        etaFor = b.id;
        eta0 = Math.max(60, eta ?? 300);
        v.eta = Math.max(1, Math.ceil(eta0 / 60));
      } else if (eta != null && eta > eta0) {
        eta0 = eta;
        v.eta = Math.max(1, Math.ceil(eta0 / 60));
      }
      o.ph = 'arriving';
      o.arrived = b.status === 'ARRIVED';
      o.drvT = b.status === 'ARRIVED' ? 1 : eta == null ? s.drvT : Math.min(0.97, Math.max(0, 1 - eta / eta0));
    } else if (b.status === 'IN_PROGRESS') {
      showDriver(b);
      o.ph = 'trip';
      o.arrived = true;
      const est = b.estimate.distance_m;
      o.tripT = est ? Math.min(0.97, Math.max(s.tripT, b.meter.distance_m / est)) : s.tripT;
    } else if (b.status === 'COMPLETED') {
      showDriver(b);
      const t = tripOf(b);
      if (s.last?.id !== t.id) {
        Object.assign(o, { trips: [t, ...s.trips.filter((x) => x.id !== t.id)], last: t, completedSeq: s.completedSeq + 1, ph: 'home', dest: null, when: null });
        // the wallet and the laym changed; laym that came back is told
        void loadWallet();
        if (b.laym?.earned) toast('+' + b.laym.earned + ' Lime', 'Use it on your next trip', 'redeem');
      }
      o.booking = null;
    } else if (b.status === 'CANCELLED') {
      Object.assign(o, { ph: 'home', dest: null, booking: null, trips: [tripOf(b), ...s.trips.filter((x) => x.id !== 'b' + b.id)] });
      if (b.cancelled_by === 'system' && s.cancelling !== b.id) toast('Haydovchi topilmadi', 'Birozdan keyin qayta urinib ko‘ring', 'error');
    }
    set(o);
  },
  poll: async () => {
    if (polling) {
      pollAgain = true;
      return;
    }
    polling = true;
    try {
      const open = get().booking;
      const { booking } = open ? await taxi.get(open.id) : await taxi.active();
      if (booking) get().applyBooking(booking);
    } catch {
      // the next look tries again
    } finally {
      polling = false;
      if (pollAgain) {
        pollAgain = false;
        void get().poll();
      }
    }
  },
  livePos: (id, lat, lng, heading) => {
    const b = get().booking;
    if (!b || b.id !== id || !b.driver) return;
    set({ booking: { ...b, driver: { ...b.driver, lat, lng, heading } } });
  },
  loadServer: async () => {
    try {
      const me = await taxi.me();
      set({ meStats: me.stats });
      const [first = '', ...rest] = me.user.name.split(' ');
      useApp.getState().setUser({ first, last: rest.join(' '), phone: phoneFmt(me.user.phone.replace(/^998/, '')) });
    } catch {
      // the figures stay as they were
    }
    try {
      const cfg = await taxi.config();
      for (const m of cfg.car_models) TARIFF[m.id] = { start_fee: m.start_fee, per_km: m.per_km, per_min_wait: m.per_min_wait, min_fare: m.min_fare };
      for (const m of cfg.car_models) if (m.info) CLASS_INFO[m.id] = m.info;
      if (cfg.order_options?.length) ORDER_OPTIONS.splice(0, ORDER_OPTIONS.length, ...cfg.order_options);
      if (cfg.cancel_fee != null) TERMS.cancelFee = cfg.cancel_fee;
      if (cfg.laym) useWallet.getState().setLaymRules(cfg.laym.pct, cfg.laym.max_pct);
      if (cfg.cancel_free_s != null) TERMS.cancelFreeS = cfg.cancel_free_s;
      // the tiles of the home screen and the Services tab come from the server (admin panel)
      if (cfg.suggestions) useSuggestionStore.getState().set(cfg.suggestions);
      void syncFromServer();
      set((s) => ({ tick: s.tick + 1 }));
    } catch {
      // the built-in tariffs stand
    }
    try {
      const { bookings } = await taxi.history();
      const rows = bookings.filter((b) => b.status === 'COMPLETED' || b.status === 'CANCELLED').map(tripOf);
      if (rows.length) set((s) => ({ trips: [...s.trips.filter((t) => !rows.some((r) => r.id === t.id)), ...rows].sort((a, b) => Number(b.id.slice(1)) - Number(a.id.slice(1))) }));
    } catch {
      // history stays as it is
    }
  },
  parcel: null,
  setParcel: (parcel) => set({ parcel }),
  extras: [],
  toggleExtra: (id) => set((s) => ({ extras: s.extras.includes(id) ? s.extras.filter((x) => x !== id) : [...s.extras, id] })),
  orderNote: '',
  setOrderNote: (orderNote) => set({ orderNote }),
  forOther: null,
  setForOther: (forOther) => set({ forOther }),
  rateServer: (stars, extra) => {
    const t = get().last;
    const id = t ? Number(t.id.slice(1)) : NaN;
    if (!stars || !Number.isFinite(id)) return;
    void taxi.rate(id, stars, extra).catch(() => {});
  },

  step: (paused) =>
    set((s) => {
      const o: Partial<RideState> = { tick: s.tick + 1 };
      if (s.call.st === 'ringing') {
        const t = s.call.t + 1;
        o.call = t >= 2 ? { ...s.call, st: 'live', t, secs: 0 } : { ...s.call, t };
      } else if (s.call.st === 'live') o.call = { ...s.call, secs: s.call.secs + 1 };

      if (taxiOn) return o;
      if (s.ph === 'finding') {
        o.findT = s.findT + 1;
        if (o.findT >= 4) Object.assign(o, { ph: 'arriving', drvT: 0, arrived: false, arrT: 0 });
      }
      if (s.ph === 'arriving' && !paused) {
        if (!s.arrived) {
          o.drvT = Math.min(1, s.drvT + 1 / 14);
          if (o.drvT >= 1) o.arrived = true;
        } else {
          o.arrT = s.arrT + 1;
          if (o.arrT >= 5) Object.assign(o, { ph: 'trip', tripT: 0 });
        }
      }
      if (s.ph === 'trip' && !paused) {
        o.tripT = Math.min(1, s.tripT + 1 / 22);
        if (o.tripT >= 1) Object.assign(o, finish(s));
      }
      return o;
    }),
}));

// ---------------------------------------------------------------- the taxi server
let bookSeq = 0;
let chatLast = 0;
let chatFor = 0;
let polling = false;
/** a live note came while a poll was running: ask once more when it ends */
let pollAgain = false;
let eta0 = 0;
let etaFor = 0;

const epochMinutes = (s: number) => {
  const d = new Date(s * 1000);
  return d.getHours() * 60 + d.getMinutes();
};
const dayLabel = (s: number) => new Date(s * 1000).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/** A finished (or cancelled) booking as a row of the trip history. */
function tripOf(b: ServerBooking): Trip {
  const done = b.status === 'COMPLETED';
  const at = b.started_at ?? b.created_at;
  const dur = done && b.finished_at && b.started_at ? Math.max(1, Math.round((b.finished_at - b.started_at) / 60)) : 0;
  const d = b.driver;
  return {
    id: 'b' + b.id,
    at: b.finished_at ?? at,
    dest: b.to?.text || 'Destination',
    addr: '',
    from: b.from.text || 'Pickup',
    date: dayLabel(at),
    time: fmtT(epochMinutes(at)),
    endTime: fmtT(epochMinutes(at) + dur),
    vid: b.car.id,
    veh: b.car.name,
    driver: d?.name ?? '',
    dini: d?.name ? ini(d.name) : '',
    car: d ? d.color + ' ' + d.car : b.car.name,
    plate: d?.plate ?? '',
    fare: b.fare ?? 0,
    fee: 0,
    disc: 0,
    tip: 0,
    km: Math.round((b.meter?.distance_m || b.estimate.distance_m || 0) / 100) / 10,
    dur,
    status: done ? 'done' : 'canceled',
    pay: 'Cash',
    price: b.fare ?? 0,
  };
}

/** The assigned driver and car of a booking go where the screens read them (DRIVER, CARS and the car model). */
function showDriver(b: ServerBooking) {
  const d = b.driver;
  if (!d) return;
  const name = d.name || 'Haydovchi';
  Object.assign(DRIVER, { bid: b.id, name, first: name.split(' ')[0], ini: ini(name) || 'H', rating: d.rating ? d.rating.toFixed(2) : 'New', plate: d.plate, trips: d.trips_total ? d.trips_total + ' trips' : '', tripsN: String(d.trips_total ?? 0), since: d.since ? new Date(d.since * 1000).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '—', pin: b.delivery_code ?? '', pinText: b.delivery_code ? 'Receiver tells this code to the courier' : 'Share your PIN before you get in', photo: d.photos?.face ? config.taxiUrl + d.photos.face : '', carPhoto: d.photos?.car ? config.taxiUrl + d.photos.car : '' });
  CARS[b.car.id] = [d.car, d.color];
  Object.assign(vOf(b.car.id), { colour: d.color, plate: d.plate, owner: [name, d.rating ?? 0, 0, 0, ''] });
}

const toMsg = (m: ServerMsg): ChatMsg => ({ id: m.id, me: m.mine, t: m.text, time: fmtT(epochMinutes(m.at)) });

function addMsgs(list: ServerMsg[]) {
  if (!list.length) return;
  chatLast = Math.max(chatLast, ...list.map((m) => m.id));
  useRide.setState((s) => ({ msgs: [...s.msgs, ...list.filter((m) => !s.msgs.some((x) => x.id === m.id)).map(toMsg)] }));
}

async function sendChatServer(text: string) {
  const b = useRide.getState().booking;
  if (!b) return;
  try {
    const { message } = await taxi.sendMessage(b.id, text);
    addMsgs([message]);
  } catch (e) {
    toast('Xabar yuborilmadi', e instanceof Error ? e.message : '', 'error');
  }
}

let nameTimer: ReturnType<typeof setTimeout> | null = null;
let quoteSeq = 0;

/** The address of the pickup, asked for once the pin has stopped moving. */
function nameThePickup(lat: number, lng: number, retry = true, gps = false) {
  if (nameTimer) clearTimeout(nameTimer);
  nameTimer = setTimeout(() => {
    const here = () => {
      const cur = useRide.getState().pickup;
      return Math.abs(cur.lat - lat) <= 1e-6 && Math.abs(cur.lng - lng) <= 1e-6;
    };
    taxi
      .reverse(lat, lng)
      .then(({ place }) => {
        if (!here()) return;
        // the pickup is named after the place where the person stands (the street and number), never just "Pickup"
        useRide.getState().setPickup({ lat, lng, text: place.name || (gps ? 'Current location' : 'Selected place'), addr: place.addr || place.name || '' });
      })
      .catch(() => {
        if (!here()) return;
        // the geocoder is slow or busy: one more try, then the spot is called what it is
        if (retry) nameThePickup(lat, lng, false, gps);
        else useRide.getState().setPickup({ lat, lng, text: gps ? 'Current location' : 'Selected place', addr: lat.toFixed(5) + ', ' + lng.toFixed(5) });
      });
  }, retry ? 500 : 1500);
}

/**
 * The road the map found for the trip in view (Yandex's km and minutes with traffic), by the trip's points: the fares are asked with it
 * and the order carries it, so the price shown is the price charged. Expo Go has no MapKit: the server then uses its own estimate.
 */
let yRoute: { key: string; route: TripRoute } | null = null;
const p5 = (lat: number, lng: number) => lat.toFixed(5) + ',' + lng.toFixed(5);
function tripKey(s: RideState, withStop = true) {
  const d = s.dest;
  if (!d || d.lat == null || d.lng == null) return '';
  const via = withStop && s.stop && s.stopPlace?.lat != null && s.stopPlace.lng != null ? p5(s.stopPlace.lat, s.stopPlace.lng) : '';
  return p5(s.pickup.lat, s.pickup.lng) + '>' + via + '>' + p5(d.lat, d.lng);
}
/** The road for a trip from `from` to `to` (through `via`), as the map found it. */
export function setYandexRoute(from: { lat: number; lng: number }, to: { lat: number; lng: number }, via: { lat: number; lng: number } | null, route: TripRoute) {
  const key = p5(from.lat, from.lng) + '>' + (via ? p5(via.lat, via.lng) : '') + '>' + p5(to.lat, to.lng);
  if (yRoute && yRoute.key === key && Math.abs(yRoute.route.distance_m - route.distance_m) < 50) return;
  yRoute = { key, route };
  if (tripKey(useRide.getState()) === key) requote();
}
const routeFor = (s: RideState, withStop = true): TripRoute | undefined => {
  const k = tripKey(s, withStop);
  return k && yRoute && yRoute.key === k ? yRoute.route : undefined;
};

/** The GPS being listened to after "locate" (one at a time). */
let fixWatch: { remove: () => void } | null = null;

/** Where the pickup stood before anything moved it: only then does the network address place it (a pin the person moved, or a fix, wins). */
const START_PICKUP = { lat: PICKUP_GEO.lat, lng: PICKUP_GEO.lng };

/**
 * The GPS is off or refused: the taxi server says where the phone approximately is (from its network address) and the pickup goes there;
 * the person can still move the pin. Without an answer the pickup stays where it is and, unless quiet, he is told to set it on the map.
 */
async function approximate(quiet?: boolean) {
  let ok = false;
  try {
    const r = await taxiCall<{ found: boolean; lat?: number; lng?: number; accuracy_m?: number }>('GET', '/v1/geo/ip');
    const p = useRide.getState().pickup;
    const untouched = Math.abs(p.lat - START_PICKUP.lat) < 1e-6 && Math.abs(p.lng - START_PICKUP.lng) < 1e-6;
    if (r.found && r.lat != null && r.lng != null) {
      ok = true;
      if (untouched) {
        useRide.getState().setPickup({ lat: r.lat, lng: r.lng, acc: r.accuracy_m ?? 5000 }, { focus: true });
        if (!quiet) toast('Approximate location', 'Move the map to set the exact spot', 'my_location');
      }
    }
  } catch {
    // no answer
  }
  if (!ok && !quiet) toast('Location is off', 'Move the map to set your pickup', 'location_off');
}

/** A promise's answer, or null when it fails or has not answered within `ms`. */
function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p.catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);
}

/** The fares, the waiting time and the drivers near for the trip in view, from the taxi server (the car list shows them). */
export function requote(retry = true, keep = false) {
  if (!taxiOn) return;
  const s = useRide.getState();
  const d = s.dest;
  // `keep`: the minute's refresh of the same trip: the prices on the screen stay until the new ones come (then they roll over)
  // no destination (the taximeter): the minute's refresh is the demand where the passenger is (the minimum shown follows it)
  if (keep && d && d.lat == null) {
    void taxi
      .pin(s.pickup.lat, s.pickup.lng)
      .then((r) => {
        SURGE_NOW.k = r.surge ?? 1;
        useRide.setState((st) => ({ tick: st.tick + 1 }));
      })
      .catch(() => {});
    return;
  }
  if (keep && (!d || d.lat == null || QUOTE_META.busy || QUOTE_META.key !== tripKey(s))) return;
  const seq = ++quoteSeq;
  if (keep) {
    taxi
      .quote({ lat: s.pickup.lat, lng: s.pickup.lng }, { lat: d!.lat!, lng: d!.lng! }, s.stop && s.stopPlace && s.stopPlace.lat != null && s.stopPlace.lng != null ? { lat: s.stopPlace.lat, lng: s.stopPlace.lng } : null, { route: routeFor(s), scheduled: !!s.when })
      .then((q) => {
        if (seq !== quoteSeq) return;
        for (const o of q.options) SERVER_QUOTE[o.car.id] = { ...SERVER_QUOTE[o.car.id], fare: o.fare, nearby: o.drivers_nearby };
        useRide.setState((st) => ({ tick: st.tick + 1 }));
      })
      .catch(() => {
        // the prices shown stand; the next minute tries again
      });
    return;
  }
  for (const k of Object.keys(SERVER_QUOTE)) delete SERVER_QUOTE[k];
  // what the last quote said goes with it, also when the new trip has no destination (its minutes would be the old trip's)
  QUOTE_META.route = '';
  QUOTE_META.distance_m = 0;
  QUOTE_META.duration_s = 0;
  QUOTE_META.busy = false;
  if (!d || d.lat == null || d.lng == null) return;
  const key = tripKey(s);
  if (QUOTE_META.key !== key) Object.assign(QUOTE_META, { key, since: Date.now() });
  QUOTE_META.busy = true;
  taxi
    .quote({ lat: s.pickup.lat, lng: s.pickup.lng }, { lat: d.lat, lng: d.lng }, s.stop && s.stopPlace && s.stopPlace.lat != null && s.stopPlace.lng != null ? { lat: s.stopPlace.lat, lng: s.stopPlace.lng } : null, { route: routeFor(s), scheduled: !!s.when })
    .then((q) => {
      if (seq !== quoteSeq) return;
      QUOTE_META.route = q.route ?? '';
      QUOTE_META.distance_m = q.distance_m;
      QUOTE_META.duration_s = q.duration_s;
      // a price from the server's straight-line guess is not shown while Yandex's road is still on its way (a moved pin would show a
      // wrong price for a moment, then jump): "…" for up to 4 s; Yandex's road coming asks again, and after 4 s the guess stands
      const wait = 4000 - (Date.now() - QUOTE_META.since);
      if (q.route !== 'yandex' && wait > 0) {
        setTimeout(() => seq === quoteSeq && requote(false), wait + 100);
        return;
      }
      QUOTE_META.busy = false;
      for (const o of q.options) {
        SERVER_QUOTE[o.car.id] = { fare: o.fare, eta_s: o.eta_s, nearby: o.drivers_nearby };
        if (o.eta_s != null) vOf(o.car.id).eta = Math.max(1, Math.ceil(o.eta_s / 60));
        // the card's minutes: Yandex's time from the class's nearest car to the pickup (the server's guess shows until it comes)
        if (o.nearest_at) {
          void yandexDriveSeconds(o.nearest_at, { lat: s.pickup.lat, lng: s.pickup.lng }).then((sec) => {
            if (!sec || seq !== quoteSeq) return;
            SERVER_QUOTE[o.car.id] = { ...SERVER_QUOTE[o.car.id], eta_s: sec };
            vOf(o.car.id).eta = Math.max(1, Math.ceil(sec / 60));
            useRide.setState((st) => ({ tick: st.tick + 1 }));
          });
        }
      }
      useRide.setState((st) => ({ tick: st.tick + 1, dest: st.dest && st.dest.id === d.id ? { ...st.dest, km: Math.round(q.distance_m / 100) / 10 } : st.dest }));
    })
    .catch(() => {
      if (seq !== quoteSeq) return;
      // once more after a moment; then the passenger is told (the price stays "…" and ordering waits for it)
      if (retry) setTimeout(() => seq === quoteSeq && requote(false), 1500);
      else {
        QUOTE_META.busy = false;
        toast('Narx olinmadi', 'Internetni tekshiring va qayta urinib ko‘ring', 'error');
      }
    });
}

/** The seconds (since 1970) of the day and time picked in the schedule sheet. */
function whenTs(sDay: number, sTime: string) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + sDay);
  d.setMinutes(parseT(sTime));
  return Math.floor(d.getTime() / 1000);
}

/** A ride booked for later: the server keeps it and sends it to drivers shortly before its time. */
async function reserveOnServer() {
  const s = useRide.getState();
  if (!s.dest || s.dest.lat == null || s.dest.lng == null) {
    toast('Oldindan buyurtma', 'Borish manzilini tanlang', 'error');
    return;
  }
  try {
    await taxi.reserve({
      from: { ...PICKUP_GEO, text: PICKUP.short },
      to: { lat: s.dest.lat, lng: s.dest.lng, text: s.dest.name },
      car_model_id: s.veh,
      scheduled_at: whenTs(s.sDay, s.sTime),
      promo_code: useWallet.getState().promo ?? undefined,
      // a ride booked ahead has no stop: its road only when the map's has none either
      route: s.stop ? undefined : routeFor(s, false),
    });
    void loadUpcoming();
  } catch (e) {
    toast('Oldindan buyurtma yuborilmadi', e instanceof Error ? e.message : 'Qayta urinib ko‘ring', 'error');
    void loadUpcoming();
  }
}

async function book() {
  const s = useRide.getState();
  const seq = ++bookSeq;
  const to = s.dest && s.dest.lat != null && s.dest.lng != null ? { lat: s.dest.lat, lng: s.dest.lng, text: s.dest.name } : null;
  try {
    const { booking } = await taxi.book({
      from: { ...PICKUP_GEO, text: PICKUP.short },
      to,
      via: to && s.stop && s.stopPlace && s.stopPlace.lat != null && s.stopPlace.lng != null ? { lat: s.stopPlace.lat, lng: s.stopPlace.lng, text: s.stopPlace.name } : null,
      car_model_id: s.veh,
      route: routeFor(s),
      promo_code: useWallet.getState().promo ?? undefined,
      payment_method: useWallet.getState().pay === 'kcash' || useWallet.getState().useCash ? 'WALLET' : 'CASH',
      use_laym: useWallet.getState().useLaym && paysByCard(useWallet.getState()) ? true : undefined,
      options: s.extras.length ? s.extras : undefined,
      comment: s.orderNote || undefined,
      for_other: s.forOther ?? undefined,
      parcel: vOf(s.veh).category && vOf(s.veh).category !== 'taxi' && s.parcel ? { recipient_name: s.parcel.name, recipient_phone: s.parcel.phone, size: s.parcel.size, note: s.parcel.note } : undefined,
      client_key: 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    });
    if (seq !== bookSeq) {
      // the passenger gave up while the request was on its way
      void taxi.cancel(booking.id).catch(() => {});
      return;
    }
    useRide.setState({ parcel: null, extras: [], orderNote: '', forOther: null });
    // the bonus was for this ride only: the next one starts with it off, and the passenger turns it on again if he wants
    useWallet.setState({ useLaym: false });
    useRide.getState().applyBooking(booking);
  } catch (e) {
    if (seq !== bookSeq) return;
    if (e instanceof TaxiError && e.code === 'active_booking') {
      useRide.setState({ booking: null });
      await useRide.getState().poll();
      return;
    }
    useRide.setState({ ph: 'pickup' });
    // the last trip by card is not paid: its Click page opens, and the order can be sent again after
    if (e instanceof TaxiError && e.code === 'unpaid_trip') {
      toast('Pay for your last trip first', money(Number(e.extra?.due) || 0), 'credit_card');
      void payTrip(Number(e.extra?.booking_id));
      return;
    }
    toast('Buyurtma yuborilmadi', e instanceof Error ? e.message : 'Qayta urinib ko‘ring', 'error');
  }
}

function cancelOnServer() {
  bookSeq++;
  const b = useRide.getState().booking;
  if (!b) return;
  useRide.setState({ cancelling: b.id });
  taxi
    .cancel(b.id)
    .then(() => useRide.setState({ booking: null, cancelling: null }))
    .catch((e) => {
      useRide.setState({ cancelling: null });
      toast('Bekor qilib bo‘lmadi', e instanceof Error ? e.message : '', 'error');
    });
}

/** Completes the active ride → new trip in history, back to home, rate screen. */
function finish(s: RideState): Partial<RideState> {
  const q = quote(s.veh, s.dest);
  const wallet = useWallet.getState();
  const start = nowMinutes() - q.minutes;
  const t: Trip = {
    id: 't' + Date.now(),
    dest: q.d.name,
    addr: q.d.addr,
    from: '2190 Mission St',
    date: 'Today',
    time: fmtT(start),
    endTime: fmtT(start + q.minutes),
    vid: q.v.id,
    veh: q.v.name,
    driver: 'Daniel Okafor',
    dini: 'DO',
    car: carLabel(q.v.id),
    plate: DRIVER.plate,
    fare: q.fare - BOOKING_FEE,
    fee: BOOKING_FEE,
    disc: q.disc,
    tip: 0,
    km: q.d.km,
    dur: q.minutes,
    status: 'done',
    pay: selectedPay(wallet).t,
    price: q.fare - q.disc,
  };
  return { trips: [t, ...s.trips], last: t, completedSeq: s.completedSeq + 1, ph: 'home', dest: null, when: null };
}

/** Minutes until the driver arrives / trip ends, for labels. */
export function rideClock(s: Pick<RideState, 'veh' | 'dest' | 'drvT' | 'tripT' | 'ph'>) {
  const q = quote(s.veh, s.dest);
  const etaMin = Math.max(1, Math.ceil((1 - s.drvT) * q.v.eta));
  const remMin = Math.max(1, Math.ceil((1 - s.tripT) * q.minutes));
  const now = nowMinutes();
  const arrive = fmtT(now + (s.ph === 'trip' ? remMin : q.v.eta + q.minutes));
  return { etaMin, remMin, arrive, q };
}
