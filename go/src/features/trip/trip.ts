import { PLACES, SAVED, type Place } from '@/data/places';
import { fareRows, type Trip } from '@/data/trips';
import { money } from '@/lib/format';
import { useRide } from '@/store/ride';

/**
 * Resolves a trip by id from ride history. Falls back like the prototype:
 * `'last'` → the most recently completed trip (`st.rcpt || st.last || st.trips[0]`),
 * `'first'` → the newest trip in history (`st.sel || st.trips[0]`).
 */
export function useTrip(id: string | undefined, fallback: 'last' | 'first' = 'first'): Trip {
  const trips = useRide((s) => s.trips);
  const last = useRide((s) => s.last);
  const found = id ? (trips.find((t) => t.id === id) ?? (last && last.id === id ? last : undefined)) : undefined;
  if (found) return found;
  return fallback === 'last' ? (last ?? trips[0]) : trips[0];
}

/** Fare breakdown with the prototype's formatting (promotions as "-$3.28"). */
export const fareLines = (t: Trip) =>
  fareRows(t).map((r) => ({ l: r.l, v: r.v < 0 ? '-' + money(-r.v) : money(r.v) }));

/** The trip as charged with a (not yet submitted) tip — the rating screen's "View receipt". */
export const withTip = (t: Trip, tip: number): Trip => ({ ...t, tip, price: t.price + tip });

/** "Canceled" / "$17.22" as shown in history lists. */
export const tripTotal = (t: Trip) => (t.status === 'canceled' ? 'Canceled' : money(t.price));

/** Destination for rebooking a past trip: known place, saved place, or an ad-hoc one. */
export const rebookPlace = (t: Trip): Place =>
  PLACES.find((p) => p.name === t.dest) ??
  SAVED.find((p) => p.name === t.dest) ?? { id: 'rebook-' + t.id, name: t.dest, addr: t.addr, km: t.km || 3, icon: 'location_on' };

/** Same vehicle, same destination → straight to the vehicle picker (caller navigates to the Home tab). */
export function rebookTrip(t: Trip) {
  const r = useRide.getState();
  r.setVeh(t.vid);
  r.pickDest(rebookPlace(t));
}
