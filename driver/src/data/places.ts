import type { IconName } from '@/components/ui/icon-glyphs';

// Tashkent version of the sample places (the original San Francisco list is kept in history/real-map/places.ts.original).
// Coordinates of the landmarks come from OpenStreetMap (Nominatim). The saved places (home, work, gym...) are placeholders near
// real streets, not anyone's address. The order of PLACES matters: other screens use PLACES[0], [4] and [5] by position.

export type Place = {
  id: string;
  name: string;
  addr: string;
  /** Road kilometres from the pickup, estimated from the straight line (the map's route gives the real figure). */
  km: number;
  icon: IconName;
  cat?: string;
  /** Missing for an address typed in by hand: the map then shows no drop-off. */
  lat?: number;
  lng?: number;
};

/** The rider's current pickup location in the prototype: Amir Temur xiyoboni. */
export const PICKUP_GEO = { lat: 41.31173, lng: 69.2811 };

/** Straight-line distance in km between two points. */
function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** Estimated road km: the straight line times 1.35, to one decimal. */
const roadKm = (lat: number, lng: number) => Math.max(0.3, Math.round(haversine(PICKUP_GEO, { lat, lng }) * 1.35 * 10) / 10);

export const PLACES: Place[] = (
  [
    ['chorsu', 'Chorsu Bazaar', 'Eski Juva, Shayxontohur tumani, Toshkent', 'storefront', 'Popular', 41.32623, 69.23686],
    ['airport', 'Tashkent International Airport (TAS)', 'Qumariq ko‘chasi 13, Toshkent', 'flight', 'Airports', 41.25996, 69.28512],
    ['station', 'Tashkent Railway Station', 'Turkiston ko‘chasi, Toshkent', 'train', 'Transit', 41.29329, 69.28772],
    ['south', 'Toshkent-Janubiy Railway Station', 'Shota Rustaveli ko‘chasi, Yakkasaroy tumani', 'train', 'Transit', 41.259, 69.2263],
    ['mustaqillik', 'Mustaqillik Square', 'Mustaqillik maydoni, Toshkent', 'park', 'Popular', 41.31539, 69.26744],
    ['humo', 'Humo Arena', 'Beshyog‘och ko‘chasi 28, Toshkent', 'stadium', 'Popular', 41.30796, 69.25194],
    ['pakhtakor', 'Pakhtakor Central Stadium', 'Sheriyat Bog‘i ko‘chasi, Shayxontohur tumani', 'stadium', 'Popular', 41.31546, 69.26028],
    ['tvtower', 'Tashkent TV Tower', 'Amir Temur shoh ko‘chasi 109, Toshkent', 'landscape', 'Popular', 41.34559, 69.28475],
    ['magic', 'Magic City', 'Bobur ko‘chasi 174, Toshkent', 'park', 'Popular', 41.30356, 69.24502],
    ['tashcity', 'Tashkent City Park', 'Shayxontohur tumani, Toshkent', 'park', 'Popular', 41.31645, 69.2484],
    ['nextmall', 'Next Mall', 'Bobur ko‘chasi 6, Toshkent', 'shopping_bag', 'Shopping', 41.2976, 69.24952],
    ['citymall', 'Tashkent City Mall', 'Botir Zokirov ko‘chasi 7, Toshkent', 'shopping_bag', 'Shopping', 41.31626, 69.25241],
    ['megaplanet', 'Mega Planet', 'Ahmad Donish ko‘chasi 2B, Toshkent', 'shopping_bag', 'Shopping', 41.3673, 69.29107],
    ['imam', 'Hazrati Imam Complex', 'Zarqaynar ko‘chasi, Toshkent', 'account_balance', 'Popular', 41.33731, 69.24008],
    ['ecopark', 'Ecopark', 'Hamid Olimjon ko‘chasi, Toshkent', 'park', 'Popular', 41.31375, 69.29367],
    ['plov', 'Besh Qozon (Plov Center)', 'Glinka ko‘chasi 43, Toshkent', 'restaurant', 'Food', 41.2849, 69.2644],
    ['hotel', 'Hotel Uzbekistan', 'Mustaqillik shoh ko‘chasi 45, Toshkent', 'apartment', 'Business', 41.31135, 69.28282],
    ['metro', 'Alisher Navoiy Metro', 'Olmazor ko‘chasi, Toshkent', 'subway', 'Transit', 41.31984, 69.25435],
    ['chilonzor', 'Chilonzor Metro', 'Bunyodkor shoh ko‘chasi, Toshkent', 'subway', 'Transit', 41.275, 69.20555],
    ['bunyodkor', 'Bunyodkor Stadium', 'Bunyodkor shoh ko‘chasi 47, Toshkent', 'stadium', 'Popular', 41.27976, 69.21343],
    ['mirabad', 'Mirabad Bazaar', 'Mirobod ko‘chasi, Mirobod tumani', 'storefront', 'Shopping', 41.29108, 69.27467],
  ] as const
).map((a) => ({ id: a[0], name: a[1], addr: a[2], km: roadKm(a[5], a[6]), icon: a[3] as IconName, cat: a[4], lat: a[5], lng: a[6] }));

export const SAVED: Place[] = [
  { id: 'home', name: 'Home', addr: 'Mirobod tumani, Toshkent', km: roadKm(41.2925, 69.2715), icon: 'home', lat: 41.2925, lng: 69.2715 },
  { id: 'work', name: 'Work', addr: 'Botir Zokirov ko‘chasi, Toshkent', km: roadKm(41.3172, 69.2538), icon: 'work', lat: 41.3172, lng: 69.2538 },
];

/** Additional saved places shown on the Saved places screen. */
export const MORE_PLACES: Place[] = [
  { id: 'gym', name: 'Gym', addr: 'Mustaqillik shoh ko‘chasi', km: roadKm(41.309, 69.27), icon: 'fitness_center', lat: 41.309, lng: 69.27 },
  { id: 'mom', name: 'Mom’s place', addr: 'Chilonzor tumani', km: roadKm(41.29, 69.25), icon: 'favorite', lat: 41.29, lng: 69.25 },
  { id: 'office2', name: 'Studio', addr: 'Yunusobod tumani', km: roadKm(41.335, 69.285), icon: 'brush', lat: 41.335, lng: 69.285 },
];

export const RECENT = ['chorsu', 'airport', 'humo'];

export const PICKUP = {
  short: 'Amir Temur xiyoboni',
  full: 'Amir Temur xiyoboni, Toshkent',
  hint: 'Near the Amir Temur monument',
};

export const placeById = (id: string) => PLACES.find((p) => p.id === id) ?? SAVED.find((p) => p.id === id) ?? MORE_PLACES.find((p) => p.id === id);
