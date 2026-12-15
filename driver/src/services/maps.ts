import { PLACES, SAVED, type Place } from '@/data/places';

/**
 * Maps seam: place search, routing/ETAs and (later) the live map renderer.
 *
 * Today the home screen draws the design's stylised city map (`src/features/ride`) and search runs
 * against the seeded San Francisco places. When a provider is chosen:
 *  - Search / geocoding / routing → the Milliy API proxies the provider (`server/src/providers/maps`:
 *    Mapbox Search + Directions, Google Places + Routes, or Apple Maps Server API) so keys stay server-side.
 *  - Rendering → replace the stylised map component with `react-native-maps` (Google provider), keeping
 *    its contract: camera per ride phase, pickup / destination / driver markers, route polyline.
 */
export type SearchResult = { places: Place[]; typedAddress: Place | null };

export interface MapsProvider {
  search(q: string): Promise<SearchResult>;
}

const mock: MapsProvider = {
  async search(q) {
    const s = q.trim().toLowerCase();
    return { places: [...SAVED, ...PLACES].filter((p) => !s || (p.name + ' ' + p.addr).toLowerCase().includes(s)), typedAddress: null };
  },
};

export const maps = (): MapsProvider => mock;
