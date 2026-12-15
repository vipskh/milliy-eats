import { create } from 'zustand';

import {
  A_ALERTS,
  A_DRIVERS,
  A_KPIS,
  A_ORDERS,
  A_PROMOS,
  A_RIDERS,
  A_TICKETS,
  A_TRIPS,
  HOURS,
  ZONES,
  type ADriver,
  type AOrder,
  type APromo,
  type ATicket,
  type ATrip,
  type ATripStatus,
} from '@/data/admin';
import * as live from '@/features/admin/live';
import type { AAlert, AKpi, ARest } from '@/features/admin/live';
import { AdminError, adminLive, loadPassword, savePassword } from '@/services/adminApi';
import { config } from '@/services/config';
import { toast } from '@/store/ui';

/** Route names of the admin tab navigator (`src/app/admin/(tabs)`). */
export type AdminTab = 'index' | 'trips' | 'orders' | 'drivers' | 'manage';

type AdminState = {
  /**
   * The admin tab that is currently selected (the prototype's `atab`). Unlike focus, it does not
   * change while a detail screen is pushed on top, so tab entrances only replay on real tab switches.
   * `null` until the console is first opened. Set by the admin tab navigator's focus listener.
   */
  atab: AdminTab | null;
  setAtab: (t: AdminTab | null) => void;
  trips: ATrip[];
  drivers: ADriver[];
  orders: AOrder[];
  tickets: ATicket[];
  promos: APromo[];
  zones: [string, number][];
  surgeAuto: boolean;
  filter: 'All' | ATripStatus;
  setFilter: (f: AdminState['filter']) => void;
  refundTrip: (id: string) => void;
  endTrip: (id: string) => void;
  advanceOrder: (no: string) => void;
  approveDriver: (i: number) => void;
  suspendDriver: (i: number) => void;
  togglePromo: (i: number) => void;
  launchPromo: (p: APromo) => void;
  toggleSurgeAuto: () => void;
  nudgeZone: (i: number, delta: number) => void;
  resolveTicket: (i: number) => void;

  /* ---- live mode: the console reads and changes the taxi server's real data (services/adminApi.ts) */
  /** `locked` = no valid admin password yet. */
  auth: 'checking' | 'locked' | 'ready';
  loading: boolean;
  /** Why the sign-in or the last load failed. */
  error: string | null;
  rests: ARest[];
  riders: [string, string, string, string][];
  kpis: AKpi[];
  alerts: AAlert[];
  hours: [string, number][];
  raw: live.LiveData['raw'];
  init: () => Promise<void>;
  signIn: (password: string, login?: string) => Promise<boolean>;
  signOut: () => void;
  load: () => Promise<void>;
  /** Open or pause; `open` given (the restaurant card) wins over the list. Resolves once saved and reloaded. */
  toggleRestaurant: (id: number, open?: boolean) => Promise<void>;
  /** Live mode, by the driver's user id: approve, block or unblock. */
  driverAction: (uid: number, what: 'approve' | 'block' | 'unblock') => Promise<void>;
  setRestaurantOwner: (id: number, phone: string) => void;
  reviewRestaurant: (id: number, review: 'approved' | 'rejected', note?: string) => Promise<void>;
};

const empty = {
  trips: [],
  drivers: [],
  orders: [],
  tickets: [],
  promos: [],
  zones: [],
  rests: [],
  riders: [],
  kpis: [],
  alerts: [],
  hours: [],
};

export const useAdmin = create<AdminState>()((set, get) => {
  /** Runs a call to the admin API, reloads the data and says what went wrong (a 401 locks the console again). */
  const act = async (what: () => Promise<unknown>, done?: string) => {
    try {
      await what();
      await get().load();
      if (done) toast(done, '', 'check_circle');
    } catch (e) {
      if (e instanceof AdminError && e.status === 401) {
        await savePassword(null);
        set({ auth: 'locked', error: 'Parol noto‘g‘ri' });
      } else toast('Bajarilmadi', e instanceof Error ? e.message : '', 'error');
    }
  };

  return {
    atab: null,
    setAtab: (atab) => set({ atab }),
    ...(adminLive
      ? { ...empty, surgeAuto: false }
      : {
          trips: A_TRIPS,
          drivers: A_DRIVERS,
          orders: A_ORDERS,
          tickets: A_TICKETS,
          promos: A_PROMOS,
          zones: ZONES,
          surgeAuto: true,
          rests: [],
          riders: A_RIDERS,
          kpis: A_KPIS,
          alerts: A_ALERTS,
          hours: HOURS,
        }),
    filter: 'All',
    setFilter: (filter) => set({ filter }),
    auth: adminLive ? 'checking' : 'ready',
    loading: false,
    error: null,
    raw: { promos: [], settings: {} },

    init: async () => {
      if (!adminLive) return;
      if (!(await loadPassword())) return set({ auth: 'locked' });
      await get().load();
    },
    // an admin's own login (a staff session of the admin role); with no login the password is the server's ADMIN_PASSWORD (the first admin)
    signIn: async (password, login) => {
      set({ error: null });
      if (login?.trim()) {
        try {
          const res = await fetch(config.taxiUrl + '/staff/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ login: login.trim(), password }),
          });
          const j = (await res.json().catch(() => null)) as { token?: string; staff?: { role: string }; error?: { message: string } } | null;
          if (!res.ok || !j?.token) {
            set({ auth: 'locked', error: j?.error?.message ?? 'Login yoki parol noto‘g‘ri' });
            return false;
          }
          if (j.staff?.role !== 'admin') {
            set({ auth: 'locked', error: 'Bu hisob admin emas: operatorlar Support saytida ishlaydi' });
            return false;
          }
          await savePassword(j.token);
        } catch {
          set({ auth: 'locked', error: 'Server bilan aloqa yo‘q' });
          return false;
        }
      } else await savePassword(password.trim());
      await get().load();
      return get().auth === 'ready';
    },
    signOut: () => {
      void savePassword(null);
      set({ auth: 'locked', error: null, ...empty });
    },
    load: async () => {
      if (!adminLive) return;
      set({ loading: true });
      try {
        const d = await live.loadAdminData();
        set({ ...d, auth: 'ready', error: null, loading: false });
      } catch (e) {
        if (e instanceof AdminError && e.status === 401) {
          await savePassword(null);
          set({ auth: 'locked', error: 'Parol noto‘g‘ri', loading: false });
        } else if (e instanceof AdminError && e.status === 503) {
          set({ auth: 'locked', error: 'Serverda ADMIN_PASSWORD sozlanmagan', loading: false });
        } else
          set({
            loading: false,
            error: e instanceof Error ? e.message : 'Xato',
            auth: get().auth === 'checking' ? 'locked' : get().auth,
          });
      }
    },

    refundTrip: (id) => {
      const t = get().trips.find((x) => x.id === id);
      if (adminLive)
        return void (t?.bid && act(() => live.refundBooking(t.bid!), 'Pul yo‘lovchi hamyoniga qaytarildi'));
      set((s) => ({ trips: s.trips.map((x) => (x.id === id ? { ...x, fare: 0 } : x)) }));
    },
    endTrip: (id) => {
      const t = get().trips.find((x) => x.id === id);
      if (adminLive) return void (t?.bid && act(() => live.cancelBooking(t.bid!), 'Buyurtma bekor qilindi'));
      set((s) => ({
        trips: s.trips.map((x) => (x.id === id ? { ...x, status: 'Completed', eta: 'Done' } : x)),
      }));
    },
    advanceOrder: (no) => {
      const o = get().orders.find((x) => x.no === no);
      if (adminLive) return void (o?.oid && o.st && act(() => live.advanceOrder(o.oid!, o.st!)));
      set((s) => ({
        orders: s.orders.map((x) => (x.no === no ? { ...x, step: Math.min(3, x.step + 1) } : x)),
      }));
    },
    driverAction: async (uid, what) => {
      const run = what === 'approve' ? live.approveDriver : what === 'block' ? live.suspendDriver : live.unblockDriver;
      await act(() => run(uid), what === 'approve' ? 'Driver approved' : what === 'block' ? 'Driver blocked' : 'Driver unblocked');
    },
    approveDriver: (i) => {
      const d = get().drivers[i];
      if (adminLive) return void (d?.uid && act(() => live.approveDriver(d.uid!)));
      set((s) => ({
        drivers: s.drivers.map((x, j) => (j === i ? { ...x, status: 'Online', rating: 5, acc: 100 } : x)),
      }));
    },
    suspendDriver: (i) => {
      const d = get().drivers[i];
      if (adminLive) return void (d?.uid && act(() => live.suspendDriver(d.uid!)));
      set((s) => ({ drivers: s.drivers.map((x, j) => (j === i ? { ...x, status: 'Offline' } : x)) }));
    },
    togglePromo: (i) => {
      const p = get().promos[i];
      const row = get().raw.promos.find((r) => r.code === p?.code);
      if (adminLive) return void (row && act(() => live.setPromoEnabled(row, !p.on)));
      set((s) => ({ promos: s.promos.map((x, j) => (j === i ? { ...x, on: !x.on } : x)) }));
    },
    launchPromo: (p) => {
      if (adminLive) return void act(() => live.createPromo(p.code, p.t, 15), 'Kampaniya ishga tushdi');
      set((s) => ({ promos: [p, ...s.promos] }));
    },
    toggleSurgeAuto: () => {
      if (adminLive) return void act(() => live.setSetting('surge_on', get().surgeAuto ? 0 : 1));
      set((s) => ({ surgeAuto: !s.surgeAuto }));
    },
    nudgeZone: (i, delta) => {
      if (adminLive) {
        const next = Math.round(Math.min(5, Math.max(0.5, get().zones[i][1] + delta)) * 10) / 10;
        return void act(() => live.setSetting(i === 0 ? 'surge_max' : 'surge_min', next));
      }
      set((s) => ({
        zones: s.zones.map((x, j) =>
          j === i ? [x[0], Math.min(2.5, Math.max(1, Math.round((x[1] + delta) * 10) / 10))] : x,
        ) as [string, number][],
      }));
    },
    resolveTicket: (i) => {
      const t = get().tickets[i];
      if (adminLive) return void (t?.rid && act(() => live.resolveReport(t.rid!)));
      set((s) => ({ tickets: s.tickets.filter((_, j) => j !== i) }));
    },
    setRestaurantOwner: (id, phone) =>
      void act(
        () => live.setRestaurantOwner(id, phone),
        phone.trim() ? 'Restoran egasiga bog‘landi' : 'Restoran egasidan ajratildi',
      ),
    reviewRestaurant: (id, review, note) =>
      act(
        () => live.setRestaurantReview(id, review, note),
        review === 'approved' ? 'Restoran tasdiqlandi' : 'Ariza qaytarildi',
      ),
    toggleRestaurant: async (id, open) => {
      const now = open ?? get().rests.find((x) => x.id === id)?.open;
      if (now != null) await act(() => live.setRestaurantOpen(id, !now));
    },
  };
});
