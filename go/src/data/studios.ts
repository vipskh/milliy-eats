import { create } from 'zustand';

import type { IconName } from '@/components/ui/icon-glyphs';
import { config } from '@/services/config';
import { taxi } from '@/services/taxi';
import type { Hall } from './halls';

/**
 * Studio: photo and video, wedding services. A studio is listed like a hall (the same card, pictures, taken days, bookings it confirms),
 * with what it does and its price list; it is booked for one day, for one of its services.
 */
export type Studio = Hall & { category: 'photo' | 'wedding'; subcat: string; /** What it does: one or more kinds of its group. */ subcats: string[]; priceList: { name: string; price: number }[] };

/** The two groups and what a studio in each does (the server's STUDIO_CATS), as English lines of the i18n table. */
export const STUDIO_CATS: { id: Studio['category']; label: string; icon: IconName; subs: { id: string; label: string }[] }[] = [
  {
    id: 'photo',
    label: 'Photo and video',
    icon: 'photo_camera',
    subs: [
      { id: 'photographer', label: 'Photographer' },
      { id: 'videographer', label: 'Videographer' },
      { id: 'photo_studio', label: 'Photo studio' },
      { id: 'drone', label: 'Drone shooting' },
    ],
  },
  {
    id: 'wedding',
    label: 'Wedding services',
    icon: 'favorite',
    subs: [
      { id: 'toastmaster', label: 'Toastmaster' },
      { id: 'decor', label: 'Decoration' },
      { id: 'cake', label: 'Cakes' },
      { id: 'karnay', label: 'Karnay-surnay' },
      { id: 'music', label: 'Singers and DJ' },
      { id: 'cortege', label: 'Wedding cars' },
    ],
  },
];

/** What a studio does, in words ("Photographer"). */
export const subLabel = (id: string) => STUDIO_CATS.flatMap((c) => c.subs).find((s) => s.id === id)?.label ?? id;
/** All it does, in words ("Photographer, Videographer"). */
export const subsLabel = (ids: string[]) => ids.map(subLabel).join(', ');

type StudioData = { studios: Studio[]; loaded: boolean; load: () => Promise<void> };
/** The studios from the server. */
export const useStudioData = create<StudioData>()((set) => ({
  studios: [],
  loaded: false,
  load: async () => {
    try {
      const { studios } = await taxi.studios();
      set({
        studios: studios.map((h) => ({
          ...h,
          id: String(h.id),
          icon: (h.category === 'wedding' ? 'favorite' : 'photo_camera') as IconName,
          lat: h.lat ?? 41.31,
          lng: h.lng ?? 69.28,
          region: h.region ?? 'Toshkent shahri',
          landmark: h.landmark ?? '',
          phone2: h.phone2 ?? '',
          services: [],
          photos: (h.photos ?? []).map((p) => config.taxiUrl + p),
          priceList: h.price_list ?? [],
          subcats: h.subcats ?? h.subcat.split(',').filter(Boolean),
        })),
        loaded: true,
      });
    } catch {
      set({ loaded: true });
    }
  },
}));

/** The list's group and what it shows (one kind or all), and the studio and service the request sheet is for. */
export const useStudioPick = create<{
  cat: Studio['category'];
  sub: string;
  setCat: (cat: Studio['category']) => void;
  setSub: (sub: string) => void;
  id: string | null;
  item: string;
  pick: (id: string | null, item: string) => void;
}>()((set) => ({
  cat: 'photo',
  sub: '',
  setCat: (cat) => set({ cat, sub: '' }),
  setSub: (sub) => set({ sub }),
  id: null,
  item: '',
  pick: (id, item) => set({ id, item }),
}));
