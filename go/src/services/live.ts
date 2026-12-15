import { AppState } from 'react-native';
import { create } from 'zustand';

import type { SrvItem, SrvRestaurant } from './eatsApi';
import { carsUrl, eatsLiveUrl, liveUrl } from './taxi';

/**
 * Live updates from the taxi server (taxi-server/src/live.js): one WebSocket while the app is on the screen. The server sends a short
 * note when something of ours changes (an order offered, a booking moved on, a chat message, the application answered) and the app asks
 * for it once, instead of asking every few seconds. While the socket is up the polling only runs as a slow safety net (see `pollEvery`);
 * when it is down (no network, the server without live updates) the polling is as before, so nothing is lost.
 *
 * In the background the socket is closed (Android would kill it anyway); a push wakes the app, and coming back to the screen reconnects
 * and asks once.
 */
export type LiveNote =
  | { t: 'hello'; at: number }
  | { t: 'booking'; id: number; status: string }
  | { t: 'offer'; id: number }
  | { t: 'chat'; id: number }
  /** Milliy Assistant's chat: an operator answered (or closed it) — the app asks for the new messages. */
  | { t: 'support'; id: number }
  | { t: 'pos'; id: number; lat: number; lng: number; heading: number | null }
  /** An Eats order moved to `status` (the restaurant, the admin or the courier). */
  | { t: 'eats'; id: number; status: string }
  | { t: 'me' };

export const useLive = create<{ up: boolean }>()(() => ({ up: false }));

let ws: WebSocket | null = null;
let want = false;
let tries = 0;
let retry: ReturnType<typeof setTimeout> | null = null;
let ping: ReturnType<typeof setInterval> | null = null;
let onNote: (n: LiveNote) => void = () => {};
// the number of the last note had (taxi-live numbers them): coming back, the server sends the ones missed meanwhile
let lastSeq: number | null = null;

/**
 * When to try again after the socket dropped: the first time anywhere in 0-3 s, then 1, 2, 4 ... up to 30 s, each with half of it
 * random, so thousands of phones dropped at once (a server update) do not all come back in the same second (RFC 6455 §7.2.3).
 */
export const backoff = (tries: number) => {
  if (tries === 0) return Math.random() * 3000;
  const base = Math.min(30000, 1000 * 2 ** tries);
  return base / 2 + (Math.random() * base) / 2;
};
let onUp: () => void = () => {};

const clear = () => {
  if (retry) clearTimeout(retry);
  if (ping) clearInterval(ping);
  retry = null;
  ping = null;
};

async function open() {
  clear();
  if (!want || AppState.currentState !== 'active') return;
  const url = await liveUrl();
  if (!url || !want) return;
  const s = new WebSocket(url + (lastSeq != null ? '&since=' + lastSeq : ''));
  ws = s;
  s.onopen = () => {
    tries = 0;
    useLive.setState({ up: true });
    onUp();
    // keeps mobile networks from dropping a quiet socket; the server answers without waking up
    ping = setInterval(() => s.readyState === 1 && s.send('ping'), 25000);
  };
  s.onmessage = (e) => {
    if (e.data === 'pong') return;
    try {
      const n = JSON.parse(String(e.data)) as LiveNote & { seq?: number };
      // the hello of a first connection says where the count is; every numbered note moves it on
      if (typeof n.seq === 'number' && (n.t !== 'hello' || lastSeq == null)) lastSeq = Math.max(lastSeq ?? 0, n.seq);
      onNote(n);
    } catch {
      // not a note
    }
  };
  s.onclose = () => {
    if (ws !== s) return;
    ws = null;
    clear();
    useLive.setState({ up: false });
    // again after 1, 2, 4 ... up to 30 s
    if (want && AppState.currentState === 'active') retry = setTimeout(() => void open(), backoff(tries++));
  };
  s.onerror = () => {
    // onclose follows
  };
}

function close() {
  clear();
  const s = ws;
  ws = null;
  useLive.setState({ up: false });
  try {
    s?.close();
  } catch {
    // already closed
  }
}

AppState.addEventListener('change', (st) => {
  if (!want) return;
  if (st === 'active') {
    tries = 0;
    if (!ws) void open();
  } else close();
});

/** Starts the socket (after sign-in); `note` handles what the server says, `up` runs on each (re)connect to catch up once. */
export function startLive(note: (n: LiveNote) => void, up: () => void) {
  onNote = note;
  onUp = up;
  want = true;
  tries = 0;
  if (!ws) void open();
}

/** Signed out: no socket. */
export function stopLive() {
  want = false;
  lastSeq = null;
  close();
}

/** How often to ask the server: as usual without the socket, `slow` ms while the socket is up. */
export const pollEvery = (usual: number, slow: number) => (useLive.getState().up ? slow : usual);

// ---- the cars near the pickup (taxi-server/src/live.js city cells)

/** What the map's socket says: a free car near moved, or is no longer free. */
export type CarNote =
  | { t: 'hello'; at: number }
  | { t: 'car'; id: string; lat: number; lng: number; heading: number | null; car: string | null }
  | { t: 'gone'; id: string };

/** The server's cell of a point (cells of 1/10 degree): a pickup moved into another cell needs a socket to that cell. */
const cellOf = (lat: number, lng: number) => Math.floor(lat * 10) + '_' + Math.floor(lng * 10);

/**
 * A second socket, only while the map shows the cars near (home, choosing a class, searching): the server sends each free car's new place
 * as soon as its driver reports it. `move` tells it the pickup moved; `stop` closes it. In the background it is closed, like the first.
 */
export function watchCars(at: { lat: number; lng: number }, on: { note: (n: CarNote) => void; up: (up: boolean) => void }) {
  let p = at;
  let s: WebSocket | null = null;
  let stopped = false;
  let tries = 0;
  let cell = '';
  let retry: ReturnType<typeof setTimeout> | null = null;
  let ping: ReturnType<typeof setInterval> | null = null;
  const clearT = () => {
    if (retry) clearTimeout(retry);
    if (ping) clearInterval(ping);
    retry = null;
    ping = null;
  };
  const shut = () => {
    clearT();
    const w = s;
    s = null;
    on.up(false);
    try {
      w?.close();
    } catch {
      // already closed
    }
  };
  const open = async () => {
    clearT();
    if (stopped || AppState.currentState !== 'active') return;
    const from = p;
    const url = await carsUrl(from.lat, from.lng);
    if (!url || stopped || s) return;
    cell = cellOf(from.lat, from.lng);
    const w = new WebSocket(url);
    s = w;
    w.onopen = () => {
      tries = 0;
      on.up(true);
      // the pickup moved while it was connecting
      if (p !== from) w.send(JSON.stringify({ at: { lat: p.lat, lng: p.lng } }));
      ping = setInterval(() => w.readyState === 1 && w.send('ping'), 25000);
    };
    w.onmessage = (e) => {
      if (e.data === 'pong') return;
      try {
        on.note(JSON.parse(String(e.data)) as CarNote);
      } catch {
        // not a note
      }
    };
    w.onclose = () => {
      if (s !== w) return;
      s = null;
      clearT();
      on.up(false);
      if (!stopped && AppState.currentState === 'active') retry = setTimeout(() => void open(), backoff(tries++));
    };
    w.onerror = () => {
      // onclose follows
    };
  };
  const sub = AppState.addEventListener('change', (st) => {
    if (stopped) return;
    if (st === 'active') {
      tries = 0;
      if (!s) void open();
    } else shut();
  });
  void open();
  return {
    move(q: { lat: number; lng: number }) {
      p = q;
      if (!s) return;
      if (cellOf(q.lat, q.lng) !== cell) {
        shut();
        void open();
      } else if (s.readyState === 1) s.send(JSON.stringify({ at: { lat: q.lat, lng: q.lng } }));
    },
    stop() {
      stopped = true;
      sub.remove();
      shut();
    },
  };
}

// ---- Eats in real time (taxi-server/src/eats-live.js): the restaurants' and dishes' changes near the delivery point

/** What prices a restaurant's card for this phone's own point (the server's deliveryFee numbers). */
export type EatsFee = { base: number; included_km: number; per_km: number; max: number; road_factor: number; round_to: number; max_km: number };
/** What the Eats cell says: the data itself, so nothing has to be asked again. */
export type EatsNote =
  | { t: 'hello'; at: number }
  | { t: 'rest'; card: SrvRestaurant; fee: EatsFee }
  | { t: 'rest_gone'; id: number }
  | { t: 'item'; rid: number; item: SrvItem; sections: { id: number; title: string }[] }
  | { t: 'item_gone'; rid: number; id: number }
  | { t: 'sections'; rid: number; sections: { id: number; title: string }[] };

export const useEatsLive = create<{ up: boolean }>()(() => ({ up: false }));

/**
 * The Eats screens' socket, to the cell of the delivery point (one of its shards): a restaurant opened or closed, a price, a dish sold
 * out or added, a deal, new stars come at once with their data. Built like `watchCars`: tries again after 1, 2, 4 ... 30 s, closed in
 * the background, opened again (and `up` runs, to catch up once) when the app comes back; a pickup moved to another cell moves it.
 */
export function watchEats(at: { lat: number; lng: number }, on: { note: (n: EatsNote) => void; up: (downMs: number) => void }) {
  let p = at;
  let s: WebSocket | null = null;
  // since when it is down (0: never up yet): `up` is told how long, the screens catch up only after a real gap
  let downSince = 0;
  let stopped = false;
  let tries = 0;
  let cell = '';
  let retry: ReturnType<typeof setTimeout> | null = null;
  let ping: ReturnType<typeof setInterval> | null = null;
  const clearT = () => {
    if (retry) clearTimeout(retry);
    if (ping) clearInterval(ping);
    retry = null;
    ping = null;
  };
  const shut = () => {
    clearT();
    const w = s;
    s = null;
    if (w && !downSince) downSince = Date.now();
    useEatsLive.setState({ up: false });
    try {
      w?.close();
    } catch {
      // already closed
    }
  };
  const open = async () => {
    clearT();
    if (stopped || AppState.currentState !== 'active') return;
    const from = p;
    const url = await eatsLiveUrl(from.lat, from.lng);
    if (!url || stopped || s) return;
    cell = cellOf(from.lat, from.lng);
    const w = new WebSocket(url);
    s = w;
    w.onopen = () => {
      tries = 0;
      useEatsLive.setState({ up: true });
      // what changed while it was down is not missed: the screens catch up once
      on.up(downSince ? Date.now() - downSince : 0);
      downSince = 0;
      ping = setInterval(() => w.readyState === 1 && w.send('ping'), 25000);
    };
    w.onmessage = (e) => {
      if (e.data === 'pong') return;
      try {
        on.note(JSON.parse(String(e.data)) as EatsNote);
      } catch {
        // not a note
      }
    };
    w.onclose = () => {
      if (s !== w) return;
      s = null;
      if (!downSince) downSince = Date.now();
      clearT();
      useEatsLive.setState({ up: false });
      if (!stopped && AppState.currentState === 'active') retry = setTimeout(() => void open(), backoff(tries++));
    };
    w.onerror = () => {
      // onclose follows
    };
  };
  const sub = AppState.addEventListener('change', (st) => {
    if (stopped) return;
    if (st === 'active') {
      tries = 0;
      if (!s) void open();
    } else shut();
  });
  void open();
  return {
    move(q: { lat: number; lng: number }) {
      p = q;
      if (cellOf(q.lat, q.lng) === cell) return;
      shut();
      void open();
    },
    stop() {
      stopped = true;
      sub.remove();
      shut();
    },
  };
}
