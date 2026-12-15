import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { ApiError, deleteConversation, fetchSupport, probeAssistant, streamChat, type AssistantEvent, type SupportState } from '@/services/assistant';

/**
 * Milliy Assistant's chat — Milliy Go's store (go/src/store/assistant.ts) without the on-device demo answers: Milliy Driver always talks
 * to the server, which answers with the AI or hands the chat to the operators.
 */
export type AssistantMode = 'checking' | 'live' | 'offline';

export type AssistantMessage = {
  id: string;
  /** operator: a person of Milliy's support answered (their name in `name`). */
  role: 'user' | 'assistant' | 'operator';
  name?: string;
  /** The server's id of an operator's message (so it is added once). */
  sid?: number;
  /** An operator's message with a photo (shown from the server by its sid). */
  img?: boolean;
  text: string;
  /** What the assistant is doing right now ("Looking at your account"). */
  status: string | null;
  state: 'streaming' | 'done' | 'stopped' | 'error';
  /** The server's words for the error; empty: the screen says it could not reach the assistant. */
  error?: string;
  /** The message to re-send from the error state. */
  retry?: { text: string };
};

type AssistantState = {
  mode: AssistantMode;
  messages: AssistantMessage[];
  conversationId: string | null;
  streaming: boolean;
  /** The chat went to Milliy's operators: waiting for one, or one answers; 'ai' otherwise. */
  support: SupportState;
  /** The newest server message id seen (operators' answers come after it). */
  seen: number;
  /** Asks the server for the operators' new answers (the screen opened, every 15 s while waiting). */
  sync: () => Promise<void>;
  init: () => Promise<void>;
  send: (text: string) => Promise<void>;
  stop: () => void;
  retry: (id: string) => void;
  /** "New chat": stop, forget the server conversation, clear the transcript. */
  reset: () => void;
};

let seq = 0;
const uid = (p: string) => `${p}${Date.now().toString(36)}${(++seq).toString(36)}`;
let controller: AbortController | null = null;
let probing: Promise<void> | null = null;

export const useAssistant = create<AssistantState>()(
  persist(
    (set, get) => ({
      mode: 'checking',
      messages: [],
      conversationId: null,
      streaming: false,
      support: 'ai',
      seen: 0,

      sync: async () => {
        const id = get().conversationId;
        if (!id || get().support === 'ai' || get().support === 'closed') return;
        const r = await fetchSupport(id, get().seen).catch(() => null);
        if (!r) return;
        const have = new Set(get().messages.map((m) => m.sid).filter(Boolean));
        const said = new Set(get().messages.filter((m) => m.role === 'assistant').map((m) => m.text));
        // the operators' answers, and the server's own lines
        const fresh: AssistantMessage[] = r.messages
          .filter((m) => !have.has(m.id) && (m.role === 'operator' || (m.role === 'system' && !said.has(m.text))))
          .map((m) =>
            m.role === 'operator'
              ? { id: uid('o'), sid: m.id, role: 'operator' as const, name: m.name, text: m.text, img: !!m.img, status: null, state: 'done' as const }
              : { id: uid('s'), sid: m.id, role: 'assistant' as const, text: m.text, status: null, state: 'done' as const },
          );
        const top = r.messages.reduce((a, m) => Math.max(a, m.id), get().seen);
        set((s) => ({ support: r.status, seen: top, messages: fresh.length ? [...s.messages, ...fresh] : s.messages }));
      },

      init: () => {
        probing ??= probeAssistant().then(({ live }) => {
          set({ mode: live ? 'live' : 'offline' });
        });
        return probing;
      },

      send: async (raw) => {
        const text = raw.trim();
        if (!text || get().streaming) return;
        const reply: AssistantMessage = { id: uid('a'), role: 'assistant', text: '', status: null, state: 'streaming' };
        set((s) => ({ streaming: true, messages: [...s.messages, { id: uid('u'), role: 'user', text, status: null, state: 'done' }, reply] }));
        const ctrl = new AbortController();
        controller = ctrl;
        const patch = (fn: (m: AssistantMessage) => Partial<AssistantMessage>) =>
          set((s) => ({ messages: s.messages.map((m) => (m.id === reply.id ? { ...m, ...fn(m) } : m)) }));
        const fail = (message: string) => patch(() => ({ state: 'error', status: null, error: message, retry: { text } }));

        const onEvent = (e: AssistantEvent) => {
          switch (e.type) {
            case 'conversation':
              set({ conversationId: e.id });
              break;
            case 'status':
              patch(() => ({ status: e.label }));
              break;
            case 'text':
              patch((m) => ({ text: m.text + e.delta, status: null }));
              break;
            case 'rewind':
              patch((m) => ({ text: m.text.slice(0, Math.max(0, m.text.length - e.chars)) }));
              break;
            case 'done':
              patch(() => ({ state: 'done', status: null }));
              if (Number(e.messageId) > get().seen) set({ seen: Number(e.messageId) });
              // a message to the operator gets no answer of its own: the empty bubble goes
              if (e.stopReason === 'operator') set((s) => ({ messages: s.messages.filter((m) => m.id !== reply.id) }));
              break;
            case 'handoff':
              set({ support: e.status });
              break;
            case 'error':
              fail(e.message);
              break;
          }
        };

        try {
          await sendLive(text, onEvent, ctrl.signal);
          // the connection closed without a final event
          if (current(reply.id)?.state === 'streaming') fail('');
        } catch (err) {
          if (ctrl.signal.aborted) patch(() => ({ state: 'stopped', status: null }));
          else fail(err instanceof ApiError ? err.message : '');
        } finally {
          if (controller === ctrl) controller = null;
          set({ streaming: false });
        }
      },

      stop: () => controller?.abort(),

      retry: (id) => {
        const msgs = get().messages;
        const i = msgs.findIndex((m) => m.id === id);
        const r = msgs[i]?.retry;
        if (!r || get().streaming) return;
        // drop the failed exchange (the message and the error) and send it again
        set({ messages: msgs.filter((_, j) => j !== i && j !== i - 1) });
        void get().send(r.text);
      },

      reset: () => {
        controller?.abort();
        const id = get().conversationId;
        if (id) deleteConversation(id);
        set({ messages: [], conversationId: null, support: 'ai', seen: 0 });
      },
    }),
    {
      // the chat stays on the phone: an operator's answer can come hours later
      name: 'milliy.assistant',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ messages: s.messages.filter((m) => m.state !== 'streaming').slice(-60), conversationId: s.conversationId, support: s.support, seen: s.seen }),
    },
  ),
);

const current = (id: string) => useAssistant.getState().messages.find((m) => m.id === id);

/** One turn, with one transparent retry when the server lost the conversation (closed by an operator or "New chat"). */
async function sendLive(text: string, onEvent: (e: AssistantEvent) => void, signal: AbortSignal) {
  for (let attempt = 0; ; attempt++) {
    const conversationId = useAssistant.getState().conversationId ?? undefined;
    try {
      await streamChat({ conversationId, message: text }, onEvent, signal);
      return;
    } catch (err) {
      const restart = err instanceof ApiError && err.code === 'conversation_not_found';
      if (!restart || attempt > 0) throw err;
      useAssistant.setState({ conversationId: null, support: 'ai', seen: 0 });
    }
  }
}
