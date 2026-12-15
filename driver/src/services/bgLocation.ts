import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { tr } from '@/lib/i18n';
import { useApp } from '@/store/app';
import { useDrive } from '@/store/drive';

/**
 * The position while the driver is at work and the app is not on the screen (the screen went off, a navigator is open): waiting for
 * orders he stays fresh for dispatch and on the passengers' maps (a free driver not heard of for 90 s gets no offers and is not shown);
 * with an order the passenger sees the car coming, "I'm here" works by itself, the taximeter counts. Android gives the position in the
 * background only to a foreground service with a notification, and lets it start only while the app is on the screen: so it starts once,
 * when he goes online (the app is on the screen then), and runs until he goes offline; an order accepted from a push in the background
 * needs no new start. How often the server is told is sendPos's (20 s waiting, 3 s with an order). On expo-location's quiet channel (no
 * sound, no pop-up). Imported from index.js, so the task is defined before anything else starts.
 */
const TASK = 'milliy-trip-location';

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  const d = useDrive.getState();
  if (d.fakeGps) return;
  const l = data.locations[data.locations.length - 1];
  const h = l.coords.heading;
  d.setPos({ lat: l.coords.latitude, lng: l.coords.longitude, heading: h != null && h >= 0 ? h : null });
  d.sendPos();
  d.autoArrive();
});

let on = false;
let queue = Promise.resolve();

/** Starts or stops the background updates; one change at a time. Quiet when it cannot (permission, not on the screen). */
function want(run: boolean) {
  if (Platform.OS !== 'android' || run === on) return;
  on = run;
  queue = queue.then(async () => {
    try {
      if (run) {
        const lang = useApp.getState().lang;
        await Location.startLocationUpdatesAsync(TASK, {
          accuracy: Location.Accuracy.High,
          timeInterval: 1000,
          // by time, not by distance: a car standing still (waiting for orders) must still be heard of, or after 90 s it is stale (no
          // offers, not on the map). It was 5 m: a parked driver went quiet
          distanceInterval: 0,
          foregroundService: { notificationTitle: 'Milliy', notificationBody: tr(lang, 'atWorkBg'), killServiceOnDestroy: true },
        });
      } else if (await Location.hasStartedLocationUpdatesAsync(TASK)) {
        await Location.stopLocationUpdatesAsync(TASK);
      }
    } catch {
      // not started (no permission, the app was not on the screen): the next change of phase tries again
      if (run) on = false;
    }
  });
}

// at work (waiting for orders, an offer, an order in hand, a trip's summary): on; offline or signed out: off
useDrive.subscribe((s) => want(s.phase !== 'offline'));
