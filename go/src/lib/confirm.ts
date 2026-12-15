import type { useRouter } from 'expo-router';

import { vOf } from '@/data/vehicles';
import { requote, useRide } from '@/store/ride';
import { QUOTE_META, SERVER_QUOTE } from '@/lib/pricing';
import { taxiOn } from '@/services/taxi';
import { toast } from '@/store/ui';
import { haptic } from '@/components/ui/press';

/**
 * The passenger has chosen a class and presses "order" (a delivery goes like a ride: no parcel form, no code); a ride for later
 * is booked; otherwise the pickup spot is confirmed next. One place for the car list and the class page.
 */
export function confirmRide(router: ReturnType<typeof useRouter>) {
  const s = useRide.getState();
  const v = vOf(s.veh);
  // with a destination the price must have come from the server first: the passenger orders at the price he saw
  if (taxiOn && s.dest?.lat != null && s.dest.lng != null && !SERVER_QUOTE[s.veh]) {
    // a quote on its way is waited for, not started again (each tap used to restart it)
    if (!QUOTE_META.busy) requote();
    toast('Narx hisoblanmoqda', 'Bir soniyadan keyin qayta bosing', 'schedule');
    return;
  }
  // the price should come from Yandex's road (its km and the minutes with traffic): the map asks for it as the destination is set;
  // for the first 4 seconds ordering waits for it, after that the server's price stands
  if (taxiOn && s.dest?.lat != null && QUOTE_META.route !== 'yandex' && Date.now() - QUOTE_META.since < 4000) {
    toast('Yo‘l hisoblanmoqda', 'Bir soniyadan keyin qayta bosing', 'schedule');
    return;
  }
  const w = s.when;
  if (s.confirmVehicle() === 'reserved' && w) {
    useRide.getState().setActivitySeg('up');
    haptic('success');
    toast('Ride reserved', v.name + ' · ' + w.full, 'event_available');
    router.navigate('/(tabs)/activity');
  }
}
