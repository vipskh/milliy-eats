import { useEffect, useState } from 'react';
import { create } from 'zustand';

import { useTopPad } from '@/components/ui/layout';
import type { RidePhase } from '@/data/map';
import type { Promo } from '@/data/payments';
import { PLACES } from '@/data/places';
import { vOf, type Vehicle } from '@/data/vehicles';
import { useLayout } from '@/hooks/useLayout';
import { nowMinutes } from '@/lib/format';
import { baseFare, discountOf, tripMinutesOf } from '@/lib/pricing';
import { taxiOn } from '@/services/taxi';
import { useRide } from '@/store/ride';
import { selectedPromo, useWallet } from '@/store/wallet';
import { sheetHeight, type RideFrame } from './map/geometry';

/**
 * The measured height of the content of the phases whose sheet fits its content (home: its scroll content with the bottom padding;
 * choose: the whole phase); 0 until laid out.
 */
export const usePhaseContent = create<{ home: number; choose: number; arriving: number; set: (ph: 'home' | 'choose' | 'arriving', h: number) => void }>()((set) => ({
  home: 0,
  choose: 0,
  arriving: 0,
  set: (ph, h) => set({ [ph]: h } as { home: number } | { choose: number } | { arriving: number }),
}));
/** The grab handle above every phase's content in the ride sheet (10 + 5 + 12). */
const HANDLE_H = 27;

/** Window frame + derived ride-sheet metrics for the current phase. */
export function useRideLayout(ph: RidePhase) {
  const { width: W, height: H, wide, insets } = useLayout();
  const controlsTop = useTopPad(6);
  const frame: RideFrame = { W, H, wide, controlsTop };
  const fitted = usePhaseContent((s) => (ph === 'home' ? s.home : ph === 'choose' ? s.choose : ph === 'arriving' ? s.arriving : 0));
  // home, choose and arriving: exactly their content (never more than 70% of the window: then it scrolls); the other phases keep their heights
  const sheetH = fitted > 0 && !wide ? Math.round(Math.min(HANDLE_H + fitted, H * 0.7)) : sheetHeight(ph, frame);
  /** Glass tab bar footprint (GlassTabBar: bottom max(14, inset-12), height 72). */
  const tabBarSpace = Math.max(14, insets.bottom - 12) + 72;
  // The collapsed sheet shows its top (the handle and the first lines); on Home it also clears the floating tab bar.
  const peek = Math.min(sheetH, ph === 'home' ? tabBarSpace + 130 : 150);
  return {
    frame,
    sheetH,
    peek,
    /** FAB / Safety pill bottom: 14 above the sheet, or 24 from the window edge when the sheet floats. */
    fabBottom: wide ? 24 : sheetH + 14,
    /** Home phase scroll padding so the floating tab bar never covers content. The design used 112; that left the list 18dp taller than the sheet on a phone of about 800dp, so it could be scrolled by that much with nothing below it. */
    homeBottomPad: Math.max(tabBarSpace + 6, 80) + (wide ? -16 : 0),
  };
}

/** Wall-clock minutes since midnight, refreshed on the minute (for ETA labels). */
export function useNowMinutes() {
  const [now, setNow] = useState(nowMinutes);
  useEffect(() => {
    let iv: ReturnType<typeof setInterval> | undefined;
    const align = setTimeout(
      () => {
        setNow(nowMinutes());
        iv = setInterval(() => setNow(nowMinutes()), 60_000);
      },
      (60 - new Date().getSeconds()) * 1000 + 50,
    );
    return () => {
      clearTimeout(align);
      if (iv) clearInterval(iv);
    };
  }, []);
  return now;
}

/** Fare for a vehicle class and trip distance with a promo (pure — safe under the React Compiler). */
export function fareOf(v: Vehicle, km: number, promo: Promo | null) {
  const fare = baseFare(v, km);
  const disc = discountOf(fare, promo);
  return { fare, disc, total: fare - disc };
}

/**
 * The live ride quote, subscribed to everything it depends on (vehicle, destination, promo)
 * — the reactive counterpart of `quote()` from the ride store.
 */
export function useRideQuote() {
  // not memoised by the React Compiler, and read again on each tick: the prices are the server's quotes (module state), refreshed every minute
  'use no memo';
  useRide((s) => s.tick);
  const veh = useRide((s) => s.veh);
  const dest = useRide((s) => s.dest);
  const promo = useWallet(selectedPromo);
  const d = dest ?? PLACES[0];
  const v = vOf(veh);
  const q = fareOf(v, d.km, promo);
  // the taxi server fixes the price when the order is made: that is the price the passenger sees from then on
  const fixed = useRide((s) => (taxiOn ? (s.booking?.meter.fare_so_far ?? s.booking?.fare ?? s.booking?.estimate.fare ?? null) : null));
  return { v, d, promo, minutes: tripMinutesOf(d.km), ...(fixed != null ? { fare: fixed, disc: 0, total: fixed } : q) };
}
