import { fetch } from 'expo/fetch';

import { parseT } from '@/lib/format';
import { useRide } from '@/store/ride';

import { auth } from './auth';
import { taxiBearer, taxiOn } from './taxi';
import { config } from './config';
import { api, ApiError, getAccessToken, setAccessToken } from './http';

/**
 * Milliy Assistant transport. The Anthropic API key never touches the app: the app talks to the Milliy
 * server (`POST /v1/assistant/chat`), which runs Claude with tools over the rider's account and
 * streams the answer back as Server-Sent Events.
 */

/** App screens the assistant can deep-link to (mirrors the server's SHORTCUT_SCREENS). */
export type ShortcutScreen =
  | 'book_ride'
  | 'activity'
  | 'trip'
  | 'receipt'
  | 'wallet'
  | 'promotions'
  | 'milliy_pass'
  | 'saved_places'
  | 'eats'
  | 'restaurant'
  | 'order'
  | 'courier'
  | 'help'
  | 'lost_item'
  | 'settings'
  | 'inbox';

export type AssistantShortcut = { label: string; screen: ShortcutScreen; id?: string };

/** One SSE event from the server (the on-device responder emits the same shapes). */
export type AssistantEvent =
  | { type: 'conversation'; id: string }
  | { type: 'status'; tool: string; label: string }
  | { type: 'text'; delta: string }
  /** Drop the last `chars` characters of streamed text. */
  | { type: 'rewind'; chars: number }
  | { type: 'shortcuts'; shortcuts: AssistantShortcut[] }
  | { type: 'done'; messageId: string; stopReason: string }
  | { type: 'error'; code: string; message: string }
  /** The chat went to a person (Milliy's operators): their answers come into it later (see fetchSupport). */
  | { type: 'handoff'; status: 'waiting' | 'operator' };

/** A message of the chat on the taxi server (src/assistant.js): an operator's answer is `operator` with their name. */
/** `img`: the message carries a picture (an operator sent a photo): see supportImageSource. */
export type SupportMessage = { id: number; role: 'user' | 'ai' | 'operator' | 'system'; text: string; name: string; at: number; img?: number };
export type SupportState = 'ai' | 'waiting' | 'operator' | 'closed';

type ServerConfig = { assistant?: { enabled: boolean; model: string | null }; providers?: { auth?: string } };

/** The seeded demo rider on the server — same data as the app's mock mode. */
const DEMO_PHONE = '4155550132';
let serverAuth: string | null = null;

/** Whether Claude is reachable through the server (`false` → answer on-device). */
export async function probeAssistant(timeoutMs = 4000): Promise<{ live: boolean; model: string | null }> {
  // the taxi: the chat is always the server's (Gemini when the admin set it up, else the operators answer)
  if (taxiOn) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${config.taxiUrl}/v1/assistant/status`, { headers: { Authorization: `Bearer ${await taxiBearer()}` }, signal: ctrl.signal });
      const j = (await res.json()) as { enabled?: boolean; model?: string | null };
      return { live: res.ok && !!j.enabled, model: j.model ?? null };
    } catch {
      return { live: false, model: null };
    } finally {
      clearTimeout(timer);
    }
  }
  if (config.assistant === 'offline' || !config.apiUrl) return { live: false, model: null };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const cfg = await api<ServerConfig>('/v1/config', { signal: ctrl.signal });
    serverAuth = cfg.providers?.auth ?? null;
    return { live: Boolean(cfg.assistant?.enabled), model: cfg.assistant?.model ?? null };
  } catch {
    return { live: false, model: null };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Make sure there is a server session. In mock sign-in mode the app has no server account, so it
 * borrows the server's seeded demo rider — only when the server itself runs mock auth (no real SMS).
 */
async function ensureSession() {
  if (getAccessToken()) return;
  // Firebase keeps the rider signed in on the device; trade its ID token for a Milliy session.
  if (config.auth === 'firebase' && (await auth().restore().catch(() => null))) return;
  if (config.auth !== 'mock' || serverAuth !== 'mock') {
    throw new ApiError(401, 'signed_out', 'Sign in again to use Milliy Assistant.');
  }
  const start = await api<{ devCode?: string }>('/v1/auth/otp/start', { method: 'POST', body: { phone: DEMO_PHONE } });
  const session = await api<{ accessToken: string }>('/v1/auth/otp/verify', { method: 'POST', body: { phone: DEMO_PHONE, code: start.devCode ?? '' } });
  setAccessToken(session.accessToken);
}

/**
 * Send one rider message and stream the reply into `onEvent`. Resolves when the stream ends;
 * rejects with `ApiError` for HTTP errors (before streaming starts) and with the fetch error when
 * aborted or offline.
 */
export async function streamChat(
  body: { conversationId?: string; message: string; screen?: string },
  onEvent: (e: AssistantEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    if (!taxiOn) await ensureSession();
    const res = await fetch(`${taxiOn ? config.taxiUrl : config.apiUrl}/v1/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: `Bearer ${taxiOn ? await taxiBearer() : getAccessToken()}` },
      body: JSON.stringify({ ...body, trip: newestTrip() }),
      signal,
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      const err = new ApiError(res.status, data?.error?.code ?? 'http_error', data?.error?.message ?? 'Milliy Assistant is unavailable right now.');
      // An expired demo session: sign in again once.
      if (res.status === 401 && attempt === 0 && config.auth === 'mock') {
        setAccessToken(null);
        continue;
      }
      throw err;
    }
    await readSse(res.body, onEvent);
    return;
  }
}

/**
 * The newest ride the phone finished, sent with each message. Rides run on the phone, so this is how the server's
 * assistant hears about the one you just took (the server keeps it like a past trip). Its start goes as a timestamp.
 */
function newestTrip() {
  const t = useRide.getState().last;
  if (!t || t.status !== 'done') return undefined;
  const at = new Date();
  at.setHours(0, parseT(t.time), 0, 0);
  return { ...t, at: at.toISOString() };
}

/** Fire-and-forget: forget a conversation on the server ("New chat"). */
export function deleteConversation(id: string) {
  if (taxiOn) {
    void taxiBearer().then((t) => fetch(`${config.taxiUrl}/v1/assistant/conversations/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${t}` } }).catch(() => {}));
    return;
  }
  if (!getAccessToken()) return;
  api(`/v1/assistant/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
}

async function readSse(body: ReadableStream<Uint8Array> | null, onEvent: (e: AssistantEvent) => void) {
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let idx: number;
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const event = parseEvent(buf.slice(0, idx));
      buf = buf.slice(idx + 2);
      if (event) onEvent(event);
    }
  }
}

function parseEvent(chunk: string): AssistantEvent | null {
  let name = 'message';
  const data: string[] = [];
  for (const line of chunk.split('\n')) {
    if (line.startsWith('event:')) name = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
  }
  if (!data.length) return null;
  try {
    return { type: name, ...JSON.parse(data.join('\n')) } as AssistantEvent;
  } catch {
    return null;
  }
}

/** The taxi: the chat's state and its messages after `after` (an operator's answers come this way). */
/** An operator's photo in the chat: its address and the sign-in it needs (taxi-server GET /v1/assistant/image/:id). */
export async function supportImageSource(messageId: number) {
  return { uri: `${config.taxiUrl}/v1/assistant/image/${messageId}`, headers: { Authorization: `Bearer ${await taxiBearer()}` } };
}

export async function fetchSupport(id: string, after: number): Promise<{ status: SupportState; messages: SupportMessage[] } | null> {
  if (!taxiOn) return null;
  const res = await fetch(`${config.taxiUrl}/v1/assistant/chat/${encodeURIComponent(id)}?after=${after}`, { headers: { Authorization: `Bearer ${await taxiBearer()}` } });
  if (!res.ok) return null;
  return (await res.json()) as { status: SupportState; messages: SupportMessage[] };
}
