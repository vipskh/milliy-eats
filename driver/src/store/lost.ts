import { create } from 'zustand';

import { taxi, type LostItem } from '@/services/taxi';

/**
 * Lost items of the driver's rides waiting for their answer: shown as a card on home until answered (a push closed unanswered does not
 * lose it), loaded on start, on every reconnect, on the server's live note and on the push.
 */
type LostState = {
  items: LostItem[];
  load: () => Promise<void>;
  /** found: the card stays, with the passenger's phone to give it back; not_found or returned: it goes. */
  answer: (id: number, answer: 'found' | 'not_found' | 'returned') => Promise<void>;
};

export const useLost = create<LostState>()((set, get) => ({
  items: [],
  load: async () => {
    try {
      set({ items: (await taxi.lostList()).items });
    } catch {
      // the old list stays
    }
  },
  answer: async (id, answer) => {
    const r = await taxi.lostAnswer(id, answer);
    if (answer === 'found') set({ items: get().items.map((x) => (x.id === id ? { ...x, found: true, passenger: r.passenger ?? null } : x)) });
    else set({ items: get().items.filter((x) => x.id !== id) });
  },
}));
