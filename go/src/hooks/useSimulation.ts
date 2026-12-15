import { useRouter } from 'expo-router';
import { SURGE_NOW } from '@/lib/pricing';
import { startLive, stopLive, useLive, watchEats } from '@/services/live';
import { onPushOpened, registerPush } from '@/services/push';
import { useEffect, useRef } from 'react';

import { authLost, hasToken, taxi, taxiOn } from '@/services/taxi';
import { eatsOn } from '@/services/eatsApi';
import { useApp } from '@/store/app';
import { useAssistant } from '@/store/assistant';
import { useEats } from '@/store/eats';
import { useRide } from '@/store/ride';
import { useUI } from '@/store/ui';

/**
 * Drives the prototype's 1-second simulation clock (driver matching, approach trip
 * progress, live order tracking, call timer) and the navigation it triggers:
 *  - a completed ride opens the rating screen,
 *  - a paid Eats order opens live order tracking.
 *
 * When real APIs land, this is replaced by server events (SSE / websockets) feeding the same stores.
 */
export function useSimulation() {
  const router = useRouter();

  useEffect(() => {
    let n = 0;
    let m5 = 0;
    const iv = setInterval(() => {
      const paused = useUI.getState().sheet !== null;
      useRide.getState().step(paused);
      useEats.getState().step();
      // with the live socket up every step comes over it at once (the notes are numbered: a phone that comes back gets the ones it
      // missed), so the asking is only a rare safety net, every 2 minutes; without the socket: an open Eats order every 5 s, an open
      // booking every 3 s, as before
      const up = useLive.getState().up;
      if (eatsOn && ++m5 % (up ? 120 : 5) === 0) {
        const o = useEats.getState().eActive;
        if (o?.id && o.status === 'On the way') void useEats.getState().poll();
      }
      if (taxiOn && ++n % (up ? 120 : 3) === 0 && useRide.getState().booking) void useRide.getState().poll();
      // a restaurant's hours begin or end: open or closed on the screen at that minute
      if (eatsOn && n % 30 === 0) useEats.getState().tickOpen();
    }, 1000);
    return () => clearInterval(iv);
  }, []);

  // the taxi server: once signed in, load the tariffs and the history and pick up a ride that is already going
  const signedIn = useApp((s) => s.signedIn);
  useEffect(() => {
    if (!taxiOn) return;
    authLost.fn = () => {
      if (!useApp.getState().signedIn) return;
      useApp.getState().signOut();
      useRide.setState({ booking: null, ph: 'home', dest: null });
      if (router.canDismiss()) router.dismissAll();
      router.replace('/splash');
    };
    return () => {
      authLost.fn = null;
    };
  }, [router]);
  useEffect(() => {
    if (!taxiOn || !signedIn) return;
    // a session from the offline demo has no token: sign in again
    void hasToken().then((ok) => {
      if (!ok) authLost.fn?.();
      else {
        void useRide.getState().loadServer();
        void useRide.getState().locate(true);
        void useRide.getState().poll();
        void registerPush();
        // live updates (services/live.ts): the ride changed or a message came -> ask once; the driver moved -> the note has his place
        startLive(
          (m) => {
            const r = useRide.getState();
            // a courier's step on an Eats order is a booking step too: the order asks the server as well
            if (m.t === 'booking') {
              void r.poll();
              void useEats.getState().poll();
            }
            else if (m.t === 'chat') void r.loadChat();
            else if (m.t === 'pos') {
              r.livePos(m.id, m.lat, m.lng, m.heading);
              useEats.getState().livePos(m.id, m.lat, m.lng, m.heading);
            } else if (m.t === 'eats') void useEats.getState().poll();
            // an operator answered in Milliy Assistant's chat
            else if (m.t === 'support') void useAssistant.getState().sync();
          },
          // every (re)connect — the app opened or back from the background, the network back after a drop — catches up: the ride, the
          // Eats order and the restaurants' list (it used to stay old or empty until the app was opened again)
          () => {
            void useRide.getState().poll();
            void useEats.getState().poll();
            void useEats.getState().load();
            void useAssistant.getState().sync();
          },
        );
      }
    });
    return () => stopLive();
  }, [signedIn]);
  // Eats in real time: the restaurants' and dishes' changes near the delivery point come with their data (services/live.ts watchEats);
  // the socket follows the pickup to another cell. A drop longer than 15 s catches up once (a short one — a server update drops every
  // phone at once — does not make them all ask together)
  useEffect(() => {
    if (!eatsOn || !signedIn) return;
    const w = watchEats(useRide.getState().pickup, {
      note: (m) => useEats.getState().eatsNote(m),
      up: (downMs) => {
        if (downMs > 15000 && useEats.getState().eLoadedAt) void useEats.getState().load(true);
      },
    });
    const unsub = useRide.subscribe((st, prev) => {
      if (st.pickup !== prev.pickup) w.move(st.pickup);
    });
    return () => {
      unsub();
      w.stop();
    };
  }, [signedIn]);
  // demand (prices follow it on the server): the pickup on the map is this passenger's pin; sent when the app opens and when the
  // pickup moves, at most once a minute unless it moved more than about 100 m; not while a ride is going
  useEffect(() => {
    if (!taxiOn || !signedIn) return;
    let last = { lat: 0, lng: 0, at: 0 };
    const send = (p: { lat: number; lng: number }) => {
      const t = Date.now();
      if (t - last.at < 60_000 && Math.abs(p.lat - last.lat) + Math.abs(p.lng - last.lng) < 0.001) return;
      last = { lat: p.lat, lng: p.lng, at: t };
      // the server answers with the demand coefficient here: a trip without a destination shows its minimum with it
      void taxi
        .pin(p.lat, p.lng)
        .then((r) => {
          SURGE_NOW.k = r.surge ?? 1;
          useRide.setState((st) => ({ tick: st.tick + 1 }));
        })
        .catch(() => {});
    };
    const now0 = useRide.getState();
    if (!now0.booking) send(now0.pickup);
    return useRide.subscribe((s, prev) => {
      if (s.pickup !== prev.pickup && !s.booking) send(s.pickup);
    });
  }, [signedIn]);
  // a notification pressed: the app is open now; its ride (or receipt) is fetched at once rather than on the next tick
  useEffect(
    () =>
      taxiOn
        ? onPushOpened((d) => {
            // an operator's answer opens the chat with it
            if (d.type === 'support') {
              void useAssistant.getState().sync();
              router.push('/assistant');
            } else void useRide.getState().poll();
          })
        : undefined,
    [router],
  );

  const completed = useRide((s) => s.completedSeq);
  const prevCompleted = useRef(completed);
  useEffect(() => {
    if (completed !== prevCompleted.current) {
      prevCompleted.current = completed;
      useUI.getState().closeSheet();
      if (router.canDismiss()) router.dismissAll();
      router.push('/rate');
    }
  }, [completed, router]);

  const placed = useEats((s) => s.placedSeq);
  const prevPlaced = useRef(placed);
  useEffect(() => {
    if (placed !== prevPlaced.current) {
      prevPlaced.current = placed;
      const no = useEats.getState().eActive?.no;
      if (router.canDismiss()) router.dismissAll();
      router.navigate('/(tabs)/eats');
      if (no) router.push({ pathname: '/order/[no]', params: { no } });
    }
  }, [placed, router]);
}
