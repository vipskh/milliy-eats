import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import {
  onSignOut,
  taxi,
  TaxiError,
  type Booking,
  type Hall,
  type OwnerMe,
  type Wallet,
} from '@/services/taxi';
import { useApp } from '@/store/app';

/**
 * What the owner app shows: the owner with his halls and wallet, and the bookings of his halls (all from the server). The last copy is
 * kept on the phone (AsyncStorage) so the app opens at once, also without a network. Forgotten on signing out.
 */
type OwnerState = {
  me: OwnerMe | null;
  bookings: Booking[];
  wallet: Wallet | null;
  loaded: boolean;
  load: () => Promise<void>;
  loadBookings: () => Promise<void>;
  loadWallet: () => Promise<void>;
  /** The hall as it is now, in the list (after a save, a new photo...). */
  putHall: (h: Hall) => void;
  dropHall: (id: number) => void;
  answer: (id: number, status: 'confirmed' | 'rejected') => Promise<void>;
  setLang: (lang: 'uz' | 'ru' | 'en') => Promise<void>;
  setName: (name: string) => Promise<void>;
};

export const useOwner = create<OwnerState>()(
  persist(
    (set, get) => ({
      me: null,
      bookings: [],
      wallet: null,
      loaded: false,
      load: async () => {
        try {
          const me = await taxi.me();
          set({ me, loaded: true });
          useApp
            .getState()
            .setUser({
              phone: '+' + me.user.phone,
              first: me.user.name.split(' ')[0] ?? '',
              last: me.user.name.split(' ').slice(1).join(' '),
            });
        } catch {
          set({ loaded: true });
        }
      },
      loadBookings: async () => {
        try {
          const { bookings } = await taxi.bookings();
          set({ bookings });
        } catch {
          // the old list stays
        }
      },
      loadWallet: async () => {
        try {
          const wallet = await taxi.wallet();
          set((s) => ({ wallet, me: s.me ? { ...s.me, wallet: wallet.balance } : s.me }));
        } catch {
          // the old one stays
        }
      },
      putHall: (h) =>
        set((s) => {
          if (!s.me) return {};
          const has = s.me.halls.some((x) => x.id === h.id);
          return {
            me: { ...s.me, halls: has ? s.me.halls.map((x) => (x.id === h.id ? h : x)) : [...s.me.halls, h] },
          };
        }),
      dropHall: (id) =>
        set((s) => (s.me ? { me: { ...s.me, halls: s.me.halls.filter((x) => x.id !== id) } } : {})),
      answer: async (id, status) => {
        await taxi.answer(id, status);
        set((s) => ({ bookings: s.bookings.map((b) => (b.id === id ? { ...b, status } : b)) }));
        void get().load();
      },
      setLang: async (lang) => {
        useApp.getState().setLang(lang);
        try {
          await taxi.setMe({ lang });
        } catch (e) {
          if (!(e instanceof TaxiError)) throw e;
        }
      },
      setName: async (name) => {
        const me = await taxi.setMe({ name });
        set({ me });
        const [first = '', ...rest] = name.split(' ');
        useApp.getState().setUser({ first, last: rest.join(' ') });
      },
    }),
    {
      name: 'milliy.biznes.owner',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
    // the phone's copy arrives after the server's answer only rarely, and then it must not cover it
    merge: (kept, now) => (now.loaded ? now : { ...now, ...(kept as object) }),
      partialize: (s) => ({ me: s.me, bookings: s.bookings, wallet: s.wallet }),
    },
  ),
);

onSignOut.add(() => {
  useOwner.setState({ me: null, bookings: [], wallet: null, loaded: false });
  void useOwner.persist.clearStorage();
});
