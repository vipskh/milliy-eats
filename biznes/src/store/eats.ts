import { Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import {
  taxi,
  type EatsCuisine,
  type EatsMenu,
  type EatsOffer,
  type EatsOrder,
  type EatsRest,
  onSignOut,
} from '@/services/taxi';

/**
 * The restaurant owner's Eats: his restaurants, their orders and the menu (all from the server). The last copy is kept on the phone
 * (AsyncStorage) so the tabs open at once, also without a network; the server's answer then replaces it. Forgotten on signing out.
 */
type EatsState = {
  rests: EatsRest[];
  cuisines: EatsCuisine[];
  orders: EatsOrder[];
  menus: Record<number, EatsMenu>;
  offers: Record<number, EatsOffer[]>;
  loaded: boolean;
  /** Ids of the new orders already seen, so only a really new one buzzes. */
  seen: number[];
  load: () => Promise<{ fresh: EatsOrder[] }>;
  loadMenu: (id: number) => Promise<void>;
  loadOffers: (id: number) => Promise<void>;
  setStatus: (id: number, status: 'ACCEPTED' | 'READY' | 'CANCELLED' | 'DELIVERED') => Promise<void>;
  setOpen: (id: number, open: boolean) => Promise<void>;
  setItem: (restId: number, itemId: number, available: boolean) => Promise<void>;
};

export const useEats = create<EatsState>()(
  persist(
    (set, get) => ({
      rests: [],
      cuisines: [],
      orders: [],
      menus: {},
      offers: {},
      loaded: false,
      seen: [],
      load: async () => {
        try {
          const [{ restaurants, cuisines }, { orders }] = await Promise.all([
            taxi.eatsRests(),
            taxi.eatsOrders(),
          ]);
          const placed = orders.filter((o) => o.status === 'PLACED');
          // the first load only remembers; later loads buzz for orders that were not there before
          const fresh = get().loaded ? placed.filter((o) => !get().seen.includes(o.id)) : [];
          if (fresh.length) Vibration.vibrate([0, 400, 200, 400]);
          set({
            rests: restaurants,
            cuisines,
            orders,
            loaded: true,
            // the last 300 are enough to know a new one
            seen: [...new Set([...get().seen, ...placed.map((o) => o.id)])].slice(-300),
          });
          return { fresh };
        } catch {
          set({ loaded: true });
          return { fresh: [] };
        }
      },
      loadMenu: async (id) => {
        try {
          const menu = await taxi.eatsMenu(id);
          set((s) => ({ menus: { ...s.menus, [id]: menu } }));
        } catch {
          // the menu stays as it was
        }
      },
      loadOffers: async (id) => {
        try {
          const { offers } = await taxi.eatsOffers(id);
          set((s) => ({ offers: { ...s.offers, [id]: offers } }));
        } catch {
          // the deals stay as they were
        }
      },
      setStatus: async (id, status) => {
        await taxi.eatsStatus(id, status);
        set((s) => ({ orders: s.orders.map((o) => (o.id === id ? { ...o, status } : o)) }));
        void get().load();
      },
      setOpen: async (id, open) => {
        set((s) => ({ rests: s.rests.map((r) => (r.id === id ? { ...r, is_open: open ? 1 : 0 } : r)) }));
        try {
          await taxi.eatsOpen(id, open);
        } catch (e) {
          set((s) => ({ rests: s.rests.map((r) => (r.id === id ? { ...r, is_open: open ? 0 : 1 } : r)) }));
          throw e;
        }
      },
      setItem: async (restId, itemId, available) => {
        const flip = (v: boolean) =>
          set((s) => {
            const m = s.menus[restId];
            if (!m) return {};
            return {
              menus: {
                ...s.menus,
                [restId]: {
                  ...m,
                  items: m.items.map((i) => (i.id === itemId ? { ...i, is_available: v ? 1 : 0 } : i)),
                },
              },
            };
          });
        flip(available);
        try {
          await taxi.eatsItem(itemId, available);
        } catch (e) {
          flip(!available);
          throw e;
        }
      },
    }),
    {
      name: 'milliy.biznes.eats',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
    // the phone's copy arrives after the server's answer only rarely, and then it must not cover it
    merge: (kept, now) => (now.loaded ? now : { ...now, ...(kept as object) }),
      // `loaded` is not kept: the first answer after opening only remembers the new orders, it does not buzz for them
      partialize: (s) => ({
        rests: s.rests,
        cuisines: s.cuisines,
        orders: s.orders,
        menus: s.menus,
        offers: s.offers,
        seen: s.seen,
      }),
    },
  ),
);

onSignOut.add(() => {
  useEats.setState({ rests: [], cuisines: [], orders: [], menus: {}, offers: {}, seen: [], loaded: false });
  void useEats.persist.clearStorage();
});
