import * as Location from 'expo-location';
import { Linking, Vibration } from 'react-native';
import { create } from 'zustand';

import { tr } from '@/lib/i18n';
import { config } from '@/services/config';
import { router, type Href } from 'expo-router';
import { tripBegin, tripForget, tripRoute, tripStep } from '@/services/tripRoad';
import { sendLive, useLive } from '@/services/live';
import { taxi, TaxiError, type Balance, type CancelReason, type ChatMsg, type DriverBooking, type DriverMe, type Earnings, type SubView } from '@/services/taxi';
import { useApp } from './app';
import { toast } from './ui';

/** What the driver is doing, as the server sees it: offline / online and waiting / an offer in front of them / on the way to the
 *  passenger / waiting at the pickup / the taximeter running / the trip's summary. */
export type Phase = 'offline' | 'online' | 'offer' | 'pickup' | 'waiting' | 'trip' | 'summary';
export type Pos = { lat: number; lng: number; heading: number | null };

/** Tashkent, Amir Temur xiyoboni: where the test GPS starts when there is no real fix. */
const CENTER = { lat: 41.3111, lng: 69.2797 };

const t = (k: Parameters<typeof tr>[1], v?: Record<string, string | number>) => tr(useApp.getState().lang, k, v);
const phaseOf = (b: DriverBooking): Phase => (b.status === 'IN_PROGRESS' ? 'trip' : b.status === 'ARRIVED' ? 'waiting' : 'pickup');

type DriveState = {
  phase: Phase;
  me: DriverMe | null;
  pos: Pos | null;
  offer: DriverBooking | null;
  /** When the offer was fetched, so the countdown can run between polls. */
  offerAt: number;
  active: DriverBooking | null;
  /** An order taken during the trip (order chaining): it becomes the order in hand when the trip's summary is closed. */
  next: DriverBooking | null;
  summary: DriverBooking | null;
  earnings: Earnings | null;
  reasons: CancelReason[];
  offerSeconds: number;
  gpsDenied: boolean;
  /** The chat of the booking in hand. */
  chat: ChatMsg[];
  /** Test GPS: the position moves by itself towards the pickup / destination (a phone that does not move can still be tried). */
  fakeGps: boolean;
  busy: boolean;

  init: () => Promise<void>;
  loadEarnings: () => Promise<void>;
  setPos: (p: Pos) => void;
  setFakeGps: (on: boolean) => void;
  fakeStep: () => void;
  sendPos: () => void;
  autoArrive: () => void;
  goOnline: () => Promise<void>;
  goOffline: () => Promise<void>;
  poll: () => Promise<void>;
  accept: () => Promise<void>;
  decline: () => Promise<void>;
  arrived: () => Promise<void>;
  startTrip: () => Promise<void>;
  /** The trip (or delivery) is over. */
  finish: () => Promise<void>;
  cancel: (reasonId?: number) => Promise<void>;
  rateSummary: (stars: number) => void;
  closeSummary: () => void;
  setLang: (lang: 'uz' | 'ru' | 'en' | 'qq') => void;
  loadChat: () => Promise<void>;
  sendChat: (text: string) => Promise<void>;
  saveName: (name: string) => Promise<void>;
  balance: Balance | null;
  /** The subscription, and when it was read (performance.now(): a clock the phone's time setting does not move). */
  sub: SubView | null;
  subAt: number;
  loadSub: () => Promise<void>;
  loadBalance: () => Promise<void>;
  uploadPhoto: (kind: 'face' | 'car', uri: string) => Promise<boolean>;
  saveCar: (b: { car_model_id?: string; plate?: string; color?: string }) => Promise<void>;
};

let polling = false;
/** a live note came while a poll was running: ask once more when it ends */
let pollAgain = false;
/** On a trip the server's chain offers are looked for only this near the destination (the server's chain_near_m is 1500 m). */
const CHAIN_LOOK_M = 3000;
let sentAt = 0;
let nearSince = 0;
let prevPos: Pos | null = null;

const metresBetween = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(h));
};

/** Runs an action that talks to the server, with a spinner flag and the server's words in a toast when it fails. */
async function run(fn: () => Promise<void>) {
  const s = useDrive.getState();
  if (s.busy) return;
  useDrive.setState({ busy: true });
  try {
    await fn();
  } catch (e) {
    if (e instanceof TaxiError) toast(e.code === 'network' ? t('networkErr') : e.message, undefined, 'error');
  } finally {
    useDrive.setState({ busy: false });
  }
}

export const useDrive = create<DriveState>()((set, get) => ({
  phase: 'offline',
  me: null,
  balance: null,
  sub: null,
  subAt: 0,
  pos: null,
  offer: null,
  offerAt: 0,
  active: null,
  next: null,
  summary: null,
  earnings: null,
  reasons: [],
  offerSeconds: 20,
  gpsDenied: false,
  chat: [],
  fakeGps: false,
  busy: false,

  /** After sign-in or a restart: who I am, what the server thinks I am doing, the cancel reasons and today's earnings. */
  init: async () => {
    try {
      const [me, cfg] = await Promise.all([taxi.me(), taxi.config()]);
      set({ me, reasons: cfg.cancel_reasons.driver, offerSeconds: cfg.offer_seconds });
      if (me.user.lang !== useApp.getState().lang) useApp.getState().setLang(me.user.lang);
      const [first = '', ...rest] = me.user.name.split(' ');
      useApp.getState().setUser({ first, last: rest.join(' ') });
      const st = me.driver.status;
      if (st === 'busy') {
        const { booking } = await taxi.active();
        if (booking) set({ active: booking, next: booking.next ?? null, phase: phaseOf(booking), chat: [] });
        else set({ phase: 'online' });
      } else set({ phase: st === 'online' ? 'online' : 'offline' });
      void get().loadEarnings();
      void get().loadBalance();
      void get().loadSub();
      // the face picture kept on the server is the avatar on a new phone
      if (me.driver.photos?.face && !useApp.getState().photoUri) useApp.getState().setPhoto(config.taxiUrl + me.driver.photos.face);
    } catch {
      // the next look tries again
    }
  },
  loadEarnings: async () => {
    try {
      set({ earnings: await taxi.earnings() });
    } catch {
      // stays as it was
    }
  },

  setPos: (pos) => {
    set({ pos });
    // a trip without a destination keeps its road on the phone, for Yandex's road at the finish
    const s = get();
    if (s.phase === 'trip' && s.active && !s.active.to) tripStep(s.active.id, pos, s.active.from);
  },
  setFakeGps: (on) => set((s) => ({ fakeGps: on, pos: on ? (s.pos ?? { ...CENTER, heading: null }) : s.pos })),
  /** One second of the test GPS: 14 m/s straight towards where the driver is going. */
  fakeStep: () => {
    const s = get();
    if (!s.fakeGps || !s.pos) return;
    const a = s.active;
    const target = s.phase === 'pickup' && a ? a.from : s.phase === 'trip' && a ? (a.to ?? { lat: a.from.lat + 0.01, lng: a.from.lng }) : null;
    if (!target) return;
    const k = 111320;
    const dx = (target.lng - s.pos.lng) * k * Math.cos((s.pos.lat * Math.PI) / 180);
    const dy = (target.lat - s.pos.lat) * k;
    const d = Math.hypot(dx, dy);
    if (d < 1) return;
    const f = Math.min(1, 14 / d);
    set({ pos: { lat: s.pos.lat + (target.lat - s.pos.lat) * f, lng: s.pos.lng + (target.lng - s.pos.lng) * f, heading: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360 } });
  },
  /**
   * Tells the server where the phone is: every 5 s while waiting for orders (the passengers' maps show the free cars moving, the user's
   * choice 2026-12-05; was 20 s), every 3 s with an order (the taximeter needs it).
   */
  sendPos: () => {
    const s = get();
    if (!s.pos || s.phase === 'offline' || s.phase === 'summary') return;
    // with an order: every second over the live socket (the passenger watches his car come), every 3 s by HTTP when it is down (in
    // the background it is closed); waiting for orders: every 5 s
    const idle = s.phase === 'online' || s.phase === 'offer';
    const every = idle ? 5000 : useLive.getState().up ? 1000 : 3000;
    if (Date.now() - sentAt < every) return;
    sentAt = Date.now();
    const p = s.pos;
    // `ph`: his phase, so taxi-live asks the API again the moment his order changes (taken, arrived, started, over)
    if (sendLive({ t: 'pos', lat: p.lat, lng: p.lng, heading: p.heading ?? null, ph: s.phase })) return;
    void taxi.location(p).catch(() => {});
  },

  /** "I'm here" without a tap: within 40 m of the pickup and standing (not driving past) for four seconds. The button stays for when the GPS is off. */
  autoArrive: () => {
    const s = get();
    const was = prevPos;
    prevPos = s.pos;
    if (s.phase !== 'pickup' || !s.active || !s.pos || s.busy || !useApp.getState().prefs.autoArrive) {
      nearSince = 0;
      return;
    }
    const near = metresBetween(s.pos, s.active.from) <= 40;
    const still = !was || metresBetween(was, s.pos) <= 6;
    if (!near || !still) {
      nearSince = 0;
      return;
    }
    if (!nearSince) nearSince = Date.now();
    if (Date.now() - nearSince >= 4000) {
      nearSince = 0;
      toast(t('arrivedAuto'), undefined, 'check');
      void get().arrived();
    }
  },

  goOnline: () =>
    run(async () => {
      const s = get();
      if (!s.pos) {
        toast(s.gpsDenied ? t('gpsDenied') : t('noGps'), undefined, 'error');
        return;
      }
      try {
        await taxi.setOnline(true);
      } catch (e) {
        if (e instanceof TaxiError && e.code === 'not_verified') {
          toast(t('notVerified'), t('notVerifiedSub'), 'error');
          return;
        }
        // no running subscription: its screen opens
        if (e instanceof TaxiError && e.code === 'no_sub') {
          toast(t('subEnded'), t('subEndedSub'), 'error');
          void get().loadSub();
          router.push('/subscription' as Href);
          return;
        }
        throw e;
      }
      sentAt = 0;
      set({ phase: 'online' });
      get().sendPos();
    }),
  goOffline: () =>
    run(async () => {
      await taxi.setOnline(false);
      set({ phase: 'offline', offer: null });
    }),

  /** One look at the server: a new offer (or the one in hand running out), or what became of the trip in hand. */
  poll: async () => {
    if (polling) {
      pollAgain = true;
      return;
    }
    polling = true;
    try {
      const s = get();
      if (s.phase === 'online' || s.phase === 'offer') {
        const { offer } = await taxi.offer();
        if (offer) {
          if (get().phase === 'online' && useApp.getState().prefs.buzzOffer) Vibration.vibrate([0, 500, 250, 500]);
          if (get().phase === 'online' || get().phase === 'offer') set({ phase: 'offer', offer, offerAt: Date.now() });
        } else if (get().phase === 'offer') {
          set({ phase: 'online', offer: null });
          toast(t('offerTaken'), undefined, 'info');
        }
      } else if (s.phase === 'pickup' || s.phase === 'waiting' || s.phase === 'trip') {
        // order chaining: near the end of a trip with a destination, and nothing taken yet, the server may offer the next order
        const a = s.active;
        const chainable = s.phase === 'trip' && !!a?.to && !s.next && !!s.pos && metresBetween(s.pos, a.to) <= CHAIN_LOOK_M;
        const [{ booking }, offered] = await Promise.all([taxi.active(), chainable || s.offer ? taxi.offer() : Promise.resolve(null)]);
        if (offered && get().phase === 'trip') {
          if (offered.offer) {
            if (get().offer?.id !== offered.offer.id && useApp.getState().prefs.buzzOffer) Vibration.vibrate([0, 500, 250, 500]);
            set({ offer: offered.offer, offerAt: Date.now() });
          } else if (get().offer) {
            set({ offer: null });
            toast(t('offerTaken'), undefined, 'info');
          }
        }
        if (booking) {
          // the phase moves forward on the driver's own taps; the server may only confirm it
          if (get().phase === s.phase) {
            if (booking.chat_unread > (s.active?.chat_unread ?? 0) && useApp.getState().prefs.buzzChat) Vibration.vibrate(250);
            // the order taken for after the trip: the passenger may have cancelled it
            const next = booking.next ?? null;
            if (s.phase === 'trip' && get().next && !next) toast(t('passengerCancelled'), undefined, 'close');
            set(s.phase === 'trip' ? { active: booking, next } : { active: booking });
          }
        } else if (get().phase === s.phase && !get().busy) {
          set({ active: null, phase: 'online' });
          Vibration.vibrate(400);
          toast(t('passengerCancelled'), undefined, 'close');
        }
      }
    } catch {
      // a lost signal: the next look tries again
    } finally {
      polling = false;
      if (pollAgain) {
        pollAgain = false;
        void get().poll();
      }
    }
  },

  accept: () =>
    run(async () => {
      const o = get().offer;
      if (!o) return;
      try {
        const { booking } = await taxi.accept(o.id);
        // taken during a trip: it waits behind the trip as `next`
        if (get().phase === 'trip') set({ next: booking, offer: null });
        else set({ active: booking, offer: null, phase: 'pickup', chat: [] });
      } catch (e) {
        if (e instanceof TaxiError && e.code === 'offer_expired') {
          set(get().phase === 'trip' ? { offer: null } : { phase: 'online', offer: null });
          toast(t('offerTaken'), undefined, 'info');
          return;
        }
        throw e;
      }
    }),
  decline: () =>
    run(async () => {
      const o = get().offer;
      set(get().phase === 'trip' ? { offer: null } : { phase: 'online', offer: null });
      if (o) await taxi.decline(o.id).catch(() => {});
    }),
  arrived: () =>
    run(async () => {
      const a = get().active;
      if (!a) return;
      const { booking } = await taxi.arrived(a.id);
      set({ active: booking, phase: 'waiting' });
    }),
  startTrip: () =>
    run(async () => {
      const a = get().active;
      if (!a) return;
      const { booking } = await taxi.start(a.id);
      tripBegin(booking.id, get().pos ?? a.from);
      set({ active: booking, phase: 'trip' });
    }),
  finish: () =>
    run(async () => {
      const a = get().active;
      if (!a) return;
      // without a destination the price is the road: Yandex's from the start to here, checked by the server against its taximeter
      const pos = get().pos;
      const route = !a.to && pos ? await tripRoute(a.id, pos) : null;
      const { booking } = await taxi.finish(a.id, undefined, route);
      tripForget();
      set({ summary: booking, active: null, offer: null, phase: 'summary' });
      void get().loadEarnings();
      void get().loadBalance();
    }),
  cancel: (reasonId) =>
    run(async () => {
      const a = get().active;
      if (!a) return;
      await taxi.cancel(a.id, reasonId);
      set({ active: null, phase: 'online' });
    }),
  rateSummary: (stars) => {
    const sm = get().summary;
    if (sm && stars) void taxi.ratePassenger(sm.id, stars).catch(() => {});
  },
  // an order taken during the trip is now the one in hand (the next poll learns if its passenger cancelled meanwhile)
  closeSummary: () => {
    const next = get().next;
    set(next ? { summary: null, next: null, active: next, phase: 'pickup', chat: [] } : { summary: null, phase: 'online' });
  },
  setLang: (lang) => {
    useApp.getState().setLang(lang);
    void taxi.setLang(lang).catch(() => {});
  },
  /** New messages of the trip in hand (the chat screen asks every few seconds; reading them marks them read on the server). */
  loadChat: async () => {
    const a = get().active;
    if (!a) return;
    const after = get().chat.length ? get().chat[get().chat.length - 1].id : 0;
    try {
      const { messages } = await taxi.messages(a.id, after);
      if (messages.length && get().active?.id === a.id) set((s) => ({ chat: [...s.chat, ...messages.filter((m) => !s.chat.some((x) => x.id === m.id))], active: s.active ? { ...s.active, chat_unread: 0 } : s.active }));
    } catch {
      // the next look tries again
    }
  },
  sendChat: async (text) => {
    const a = get().active;
    if (!a || !text.trim()) return;
    try {
      const { message } = await taxi.sendMessage(a.id, text);
      set((s) => ({ chat: s.chat.some((x) => x.id === message.id) ? s.chat : [...s.chat, message] }));
    } catch (e) {
      if (e instanceof TaxiError) toast(e.code === 'network' ? t('networkErr') : e.message, undefined, 'error');
    }
  },
  loadSub: async () => {
    try {
      const sub = await taxi.sub();
      set({ sub, subAt: performance.now() });
    } catch {
      // stays as it was
    }
  },
  loadBalance: async () => {
    try {
      set({ balance: await taxi.balance() });
    } catch {
      // it stays as it was
    }
  },
  uploadPhoto: async (kind, uri) => {
    try {
      const url = await taxi.uploadPhoto(kind, uri);
      set((s) => (s.me ? { me: { ...s.me, driver: { ...s.me.driver, photos: { face: s.me.driver.photos?.face ?? null, car: s.me.driver.photos?.car ?? null, [kind]: url } } } } : s));
      toast(t('photoSaved'), undefined, 'photo_camera');
      return true;
    } catch (e) {
      toast(t('photoFail'), e instanceof TaxiError && e.code !== 'network' ? e.message : undefined, 'error');
      return false;
    }
  },
  saveCar: async (b) => {
    const { driver } = await taxi.setCar(b);
    set((s) => (s.me ? { me: { ...s.me, driver: { ...s.me.driver, ...driver } } } : s));
  },
  saveName: async (name) => {
    const { user } = await taxi.setName(name);
    const [first = '', ...rest] = user.name.split(' ');
    useApp.getState().setUser({ first, last: rest.join(' ') });
    set((s) => (s.me ? { me: { ...s.me, user } } : s));
  },
}));

/** Starts reading the phone's GPS (once permission is given). Returns a function that stops it. */
export async function watchGps(): Promise<() => void> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') {
    useDrive.setState({ gpsDenied: true });
    return () => {};
  }
  useDrive.setState({ gpsDenied: false });
  try {
    const last = await Location.getLastKnownPositionAsync();
    if (last && !useDrive.getState().fakeGps) useDrive.setState({ pos: { lat: last.coords.latitude, lng: last.coords.longitude, heading: null } });
  } catch {
    // no last fix
  }
  // a fix every second (the passenger sees his car move every second over the socket)
  const sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 1000, distanceInterval: 0 }, (l) => {
    if (useDrive.getState().fakeGps) return;
    const h = l.coords.heading;
    useDrive.getState().setPos({ lat: l.coords.latitude, lng: l.coords.longitude, heading: h != null && h >= 0 ? h : null });
  });
  return () => sub.remove();
}

/** Opens a navigation app with a route to the point (Google Maps; it hands over to whatever navigator the phone offers). */
export function openNavigation(lat: number, lng: number, via?: { lat: number; lng: number }) {
  const wp = via ? `&waypoints=${via.lat},${via.lng}` : '';
  void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}${wp}&travelmode=driving`);
}
