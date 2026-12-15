import { SAVED, type Place } from '@/data/places';
import { taxiOn } from '@/services/taxi';
import { useAccount } from '@/store/account';

/** The passenger's saved places: his own with the taxi server (kept there too), the demo ones otherwise. */
export function useSaved(): Place[] {
  const mine = useAccount((s) => s.savedPlaces);
  return taxiOn ? mine : SAVED;
}
