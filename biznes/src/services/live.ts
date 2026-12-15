import { AppState } from 'react-native';
import { create } from 'zustand';

import { liveUrl } from './taxi';

/**
 * Milliy Go's live socket (services/live.ts there), copied without the map's cars: Milliy Biznes hears a new Eats order, an order's
 * step and a new hall booking at once.
 *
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
  | { t: 'pos'; id: number; lat: number; lng: number; heading: number | null }
  /** An Eats order moved to `status` (the restaurant, the admin or the courier). */
  | { t: 'eats'; id: number; status: string }
  /** A new Eats order for one of the owner's restaurants. */
  | { t: 'eats_new'; id: number; number: string }
  /** A new booking of one of the owner's halls or studios. */
  | { t: 'hall_new'; id: number; number: string }
  /** An operator answered in the support chat (taxi-server src/assistant.js): the chat asks for it. */
  | { t: 'support'; id: number }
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
