import { create } from 'zustand';

import { INBOX, type InboxItem } from '@/data/misc';
import type { Place } from '@/data/places';
import { taxi, taxiOn } from '@/services/taxi';

export type TrustedContact = { n: string; r: string; p: string };
export type FamilyMember = { n: string; r: string; ini: string };

export type Prefs = {
  trip: boolean;
  offers: boolean;
  email: boolean;
  pin: boolean;
  ridecheck: boolean;
  live: boolean;
  a11y: boolean;
};

export type RidePrefs = {
  quiet: boolean;
  temp: 'No preference' | 'Cooler' | 'Warmer';
  music: 'Driver’s choice' | 'Low volume' | 'No music';
  bags: boolean;
  door: boolean;
};

export type Business = { email: string; on: boolean; exp: boolean; weekly: boolean };

type AccountState = {
  trusted: TrustedContact[];
  prefs: Prefs;
  rp: RidePrefs;
  fam: FamilyMember[];
  biz: Business;
  inbox: InboxItem[];
  /** The passenger's own saved places (with the taxi server). */
  savedPlaces: Place[];
  /** The next place picked in the search is saved, not travelled to. */
  saving: boolean;
  setInbox: (items: InboxItem[]) => void;
  setTrusted: (l: TrustedContact[]) => void;
  setPrefsAll: (o: { prefs?: Partial<Prefs>; rp?: Partial<RidePrefs>; biz?: Partial<Business> }) => void;
  setSaved: (l: Place[]) => void;
  /** False when it is already saved (the same id, or within ~30 m of a saved place). */
  addSaved: (p: Place) => boolean;
  removeSaved: (id: string) => void;
  setSaving: (b: boolean) => void;
  /** Milliy Pass plan index (0 monthly, 1 annual). */
  passPlan: number;
  passActive: boolean;
  togglePref: (k: keyof Prefs) => void;
  setRidePrefs: (o: Partial<RidePrefs>) => void;
  setBiz: (o: Partial<Business>) => void;
  addTrusted: (c: TrustedContact) => void;
  removeTrusted: (i: number) => void;
  inviteFamily: (m: FamilyMember) => void;
  readInbox: (i: number) => void;
  readAll: () => void;
  setPassPlan: (i: number) => void;
  startPass: () => void;
};

export const useAccount = create<AccountState>()((set, get) => ({
  trusted: taxiOn ? [] : [
    { n: 'Leo Chen', r: 'Brother', p: '+1 (415) 555-0161' },
    { n: 'Sara Kim', r: 'Roommate', p: '+1 (628) 555-0117' },
  ],
  prefs: { trip: true, offers: true, email: true, pin: true, ridecheck: true, live: false, a11y: false },
  rp: { quiet: false, temp: 'No preference', music: 'Driver’s choice', bags: false, door: true },
  fam: [{ n: 'Leo Chen', r: 'Teen account', ini: 'LC' }],
  biz: { email: '', on: false, exp: true, weekly: false },
  inbox: taxiOn ? [] : INBOX,
  savedPlaces: [],
  saving: false,
  setInbox: (inbox) => set({ inbox }),
  setTrusted: (trusted) => set({ trusted }),
  setPrefsAll: (o) => set((s) => ({ prefs: { ...s.prefs, ...o.prefs }, rp: { ...s.rp, ...o.rp }, biz: { ...s.biz, ...o.biz } })),
  setSaved: (savedPlaces) => set({ savedPlaces }),
  addSaved: (p) => {
    const near = (x: Place) => x.lat != null && x.lng != null && p.lat != null && p.lng != null && Math.abs(x.lat - p.lat) < 0.0003 && Math.abs(x.lng - p.lng) < 0.0003;
    if (get().savedPlaces.some((x) => x.id === p.id || near(x))) return false;
    set((s) => ({ savedPlaces: [...s.savedPlaces, p] }));
    return true;
  },
  removeSaved: (id) => set((s) => ({ savedPlaces: s.savedPlaces.filter((x) => x.id !== id) })),
  setSaving: (saving) => set({ saving }),
  passPlan: 1,
  passActive: false,
  togglePref: (k) => set((s) => ({ prefs: { ...s.prefs, [k]: !s.prefs[k] } })),
  setRidePrefs: (o) => set((s) => ({ rp: { ...s.rp, ...o } })),
  setBiz: (o) => set((s) => ({ biz: { ...s.biz, ...o } })),
  addTrusted: (c) => set((s) => ({ trusted: [...s.trusted, c] })),
  removeTrusted: (i) => set((s) => ({ trusted: s.trusted.filter((_, j) => j !== i) })),
  inviteFamily: (m) => set((s) => ({ fam: [...s.fam, m] })),
  readInbox: (i) =>
    set((s) => {
      const sid = s.inbox[i]?.sid;
      if (taxiOn && sid) void taxi.inboxRead([sid]).catch(() => {});
      return { inbox: s.inbox.map((y, j) => (j === i ? { ...y, unread: false } : y)) };
    }),
  readAll: () => {
    if (taxiOn) void taxi.inboxRead().catch(() => {});
    set((s) => ({ inbox: s.inbox.map((y) => ({ ...y, unread: false })) }));
  },
  setPassPlan: (passPlan) => set({ passPlan }),
  startPass: () => set({ passActive: true }),
}));

export const unreadCount = (s: Pick<AccountState, 'inbox'>) => s.inbox.filter((n) => n.unread).length;
