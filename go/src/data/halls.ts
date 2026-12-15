import { create } from 'zustand';

import type { IconName } from '@/components/ui/icon-glyphs';
import { config } from '@/services/config';
import { taxi } from '@/services/taxi';
import { toast } from '@/store/ui';

/** A wedding hall as the taxi server lists it (halls with a running subscription). `price` is shown as the hall gives it (one number, so'm). */
export type Hall = {
  id: string;
  name: string;
  /** The region of Uzbekistan ("Samarqand viloyati"); `district` is one of its districts or cities. */
  region: string;
  district: string;
  address: string;
  capacity: number;
  price: number;
  hours: string;
  phone: string;
  about: string;
  /** What the owner entered in his app: a landmark, a second phone, what the price includes (ids of HALL_SERVICES), pictures. */
  landmark: string;
  phone2: string;
  services: string[];
  /** Full addresses of the pictures, the cover first. */
  photos: string[];
  /** A hall with the premium subscription is listed first and marked. */
  top: boolean;
  /** Until there are pictures: the colour of the picture area and its icon. */
  tint: string;
  icon: IconName;
  lat: number;
  lng: number;
  /** Days that are taken (yyyy-mm-dd): the hall's own and those held or confirmed for bookings. */
  busy: string[];
};

type HallData = { halls: Hall[]; loaded: boolean; load: () => Promise<void> };
/** The halls from the server. */
export const useHallData = create<HallData>()((set) => ({
  halls: [],
  loaded: false,
  load: async () => {
    try {
      const { halls } = await taxi.halls();
      set({
        halls: halls.map((h) => ({
          ...h,
          id: String(h.id),
          icon: 'groups' as IconName,
          lat: h.lat ?? 41.31,
          lng: h.lng ?? 69.28,
          region: h.region ?? 'Toshkent shahri',
          landmark: h.landmark ?? '',
          phone2: h.phone2 ?? '',
          services: h.services ?? [],
          photos: (h.photos ?? []).map((p) => config.taxiUrl + p),
        })),
        loaded: true,
      });
    } catch {
      set({ loaded: true });
    }
  },
}));

/** What the price of a hall can include (the server's HALL_SERVICES), as English lines of the i18n table. */
export const HALL_SERVICE: Record<string, string> = {
  food: 'Food',
  drinks: 'Drinks',
  waiters: 'Waiters',
  stage: 'Stage',
  sound_light: 'Sound and light',
  decor: 'Decoration',
  parking: 'Parking',
  bride_room: 'Bride room',
  ac: 'Air conditioning',
};

export const hallOf = (id?: string) => useHallData.getState().halls.find((h) => h.id === id);

export const ymd = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

/** The hall the request sheet is for, and the filters of the list. */
export const useHallPick = create<{
  id: string | null;
  pick: (id: string | null) => void;
  /**
   * The place the calendar is opened for (a hall's or a studio's page): its own taken days are crossed out. null: the list's filter, where
   * only a day every hall is taken on is.
   */
  place: { section: 'hall' | 'studio'; id: string } | null;
  setPlace: (p: { section: 'hall' | 'studio'; id: string } | null) => void;
  /** The days picked on the list's filter (a single day has from = to). */
  from: string | null;
  to: string | null;
  setRange: (from: string | null, to: string | null) => void;
  /**
   * The days picked to book a place (its page's calendar): apart from the filter's, so booking a day does not change the list's filter.
   * null: the page offers the filter's days.
   */
  bookFrom: string | null;
  bookTo: string | null;
  setBook: (from: string | null, to: string | null) => void;
  /** The filters of the list: guests (0 = any) and district ('' = any). */
  guests: number;
  setGuests: (n: number) => void;
  district: string;
  setDistrict: (d: string) => void;
}>()((set) => ({
  id: null,
  pick: (id) => set({ id }),
  place: null,
  setPlace: (place) => set({ place }),
  from: null,
  to: null,
  setRange: (from, to) => set({ from, to }),
  bookFrom: null,
  bookTo: null,
  setBook: (bookFrom, bookTo) => set({ bookFrom, bookTo }),
  guests: 0,
  setGuests: (guests) => set({ guests }),
  district: '',
  setDistrict: (district) => set({ district }),
}));

/** "Fri, 12 December" for a yyyy-mm-dd day. */
export const fmtDay = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'long' });
};

/** "Fri, 12 December" for one day, "12 – 14 December" for several. */
export const fmtRange = (from: string, to?: string | null) => {
  if (!to || to === from) return fmtDay(from);
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  const a = new Date(y1, m1 - 1, d1), b = new Date(y2, m2 - 1, d2);
  return m1 === m2 && y1 === y2
    ? d1 + ' – ' + d2 + ' ' + b.toLocaleDateString('en-US', { month: 'long' })
    : a.toLocaleDateString('en-US', { day: 'numeric', month: 'short' }) + ' – ' + b.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
};
/** Whether a hall has a taken day among the days picked. */
export const busyIn = (h: Hall, from: string, to: string) => h.busy.some((d) => d >= from && d <= to);

export type HallBooking = { id: number; number: string; hallId: string; hall: string; section: 'hall' | 'studio'; item: string; price: number; from: string; to: string; guests: number; note: string; status: 'pending' | 'confirmed' | 'rejected' | 'cancelled' | 'expired' };
type BookingState = {
  list: HallBooking[];
  load: () => Promise<void>;
  add: (b: { hallId: string; from: string; to: string; guests: number; note: string; item?: string }) => Promise<HallBooking | null>;
  cancel: (id: number) => Promise<void>;
};
/** The passenger's hall bookings, kept by the taxi server (a booking waits for the hall to confirm). */
export const useHallBookings = create<BookingState>()((set, get) => ({
  list: [],
  load: async () => {
    try {
      const { bookings } = await taxi.hallBookings();
      set({ list: bookings.map(bookingOf) });
    } catch {
      // the list stays as it was
    }
  },
  add: async (b) => {
    try {
      const { booking } = await taxi.hallBook({ hall_id: Number(b.hallId), from: b.from, to: b.to, guests: b.guests, note: b.note, item: b.item });
      const nb = bookingOf(booking);
      set((s) => ({ list: [nb, ...s.list] }));
      void useHallData.getState().load();
      return nb;
    } catch (e) {
      toast('Bron yuborilmadi', e instanceof Error ? e.message : 'Qayta urinib ko‘ring', 'error');
      void useHallData.getState().load();
      return null;
    }
  },
  cancel: async (id) => {
    try {
      await taxi.hallCancel(id);
    } catch {
      // the list is read again below
    }
    await get().load();
    void useHallData.getState().load();
  },
}));

const bookingOf = (b: { id: number; number: string; hall_id: number; hall: string; section?: 'hall' | 'studio'; item?: string; price: number; from: string; to: string; guests: number; note: string; status: HallBooking['status'] }): HallBooking => ({
  id: b.id, number: b.number, hallId: String(b.hall_id), hall: b.hall, section: b.section ?? 'hall', item: b.item ?? '', price: b.price, from: b.from, to: b.to, guests: b.guests, note: b.note, status: b.status,
});
