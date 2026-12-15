import { fetch } from 'expo/fetch';

import { config } from './config';
import { authHeaders } from './taxi';

/**
 * Milliy Assistant's transport — Milliy Go's (go/src/services/assistant.ts), on the taxi server only. The server knows from the driver's
 * token that this is Milliy Driver and gives the AI the driver's tools (taxi-server src/aitools.js); when it cannot help, the chat goes
 * to the operators and their answers come into it (fetchSupport).
 */

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** One SSE event from the server. */
export type AssistantEvent =
  | { type: 'conversation'; id: string }
  | { type: 'status'; tool: string; label: string }
  | { type: 'text'; delta: string }
  | { type: 'rewind'; chars: number }
  | { type: 'shortcuts'; shortcuts: unknown[] }
  | { type: 'done'; messageId: string; stopReason: string }
  | { type: 'error'; code: string; message: string }
  /** The chat went to a person (Milliy's operators): their answers come into it later (see fetchSupport). */
  | { type: 'handoff'; status: 'waiting' | 'operator' };

/** A message of the chat on the taxi server (src/assistant.js): an operator's answer is `operator` with their name; `img`: a photo. */
export type SupportMessage = { id: number; role: 'user' | 'ai' | 'operator' | 'system'; text: string; name: string; at: number; img?: number };
export type SupportState = 'ai' | 'waiting' | 'operator' | 'closed';

/** Whether the chat is reachable (with no AI key the operators answer it). */
export async function probeAssistant(timeoutMs = 4000): Promise<{ live: boolean; model: string | null }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.taxiUrl}/v1/assistant/status`, { headers: await authHeaders(), signal: ctrl.signal });
    const j = (await res.json()) as { enabled?: boolean; model?: string | null };
    return { live: res.ok && !!j.enabled, model: j.model ?? null };
  } catch {
    return { live: false, model: null };
  } finally {
    clearTimeout(timer);
  }
}

/** Send one message and stream the reply into `onEvent`; rejects with `ApiError` for HTTP errors, with the fetch error when aborted or offline. */
export async function streamChat(body: { conversationId?: string; message: string }, onEvent: (e: AssistantEvent) => void, signal: AbortSignal): Promise<void> {
  const res = await fetch(`${config.taxiUrl}/v1/assistant/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...(await authHeaders()) },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(res.status, data?.error?.code ?? 'http_error', data?.error?.message ?? '');
  }
  await readSse(res.body, onEvent);
}

/** Fire-and-forget: forget a conversation on the server ("New chat"). */
export function deleteConversation(id: string) {
  void authHeaders().then((h) => fetch(`${config.taxiUrl}/v1/assistant/conversations/${encodeURIComponent(id)}`, { method: 'DELETE', headers: h }).catch(() => {}));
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

/** An operator's photo in the chat: its address and the sign-in it needs (taxi-server GET /v1/assistant/image/:id). */
export async function supportImageSource(messageId: number) {
  return { uri: `${config.taxiUrl}/v1/assistant/image/${messageId}`, headers: await authHeaders() };
}

/** The chat's state and its messages after `after` (an operator's answers come this way). */
export async function fetchSupport(id: string, after: number): Promise<{ status: SupportState; messages: SupportMessage[] } | null> {
  const res = await fetch(`${config.taxiUrl}/v1/assistant/chat/${encodeURIComponent(id)}?after=${after}`, { headers: await authHeaders() });
  if (!res.ok) return null;
  return (await res.json()) as { status: SupportState; messages: SupportMessage[] };
}
