import { useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View, TurboModuleRegistry } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { useDrive, type Phase } from '@/store/drive';
import { MAP_ORIGIN, ROUTE_BASE } from './real/config';
import { sceneMapPage, type LngLat, type Scene } from './real/scene-map-page';

// react-native-webview 14 types its props as never under React 19, so it is used untyped
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Web = WebView as any;

const DEFAULT: LngLat = [69.2797, 41.3111];

/** How far the phone has to move before the "you are here" map re-centres (metres). */
const RECENTRE_M = 60;
const metres = (a: LngLat, b: LngLat) => Math.hypot((b[1] - a[1]) * 111320, (b[0] - a[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180));

/**
 * The driver's map, on real roads (OpenStreetMap in a WebView, the same page as Milliy's rider map): "you are here" while waiting,
 * the offered trip, the road to the passenger, the trip. The panel floats over the bottom `pad` px.
 */
export function DriveMap({ pad }: { pad: number }) {
  if (yandexOn) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { YandexDriveMap } = require('./YandexDriveMap') as typeof import('./YandexDriveMap');
    return <YandexDriveMap pad={pad} />;
  }
  return <WebDriveMap pad={pad} />;
}

/**
 * Yandex MapKit draws the map in a native build that has its key; Expo Go has no MapKit inside, so there the web map (OpenStreetMap)
 * stays.
 */
export const yandexOn =
  // the key, and MapKit's native module really in this binary (Expo Go has none; asking with `get` never throws)
  !!process.env.EXPO_PUBLIC_YANDEX_MAPKIT_KEY && TurboModuleRegistry.get('RTNYamapModule') != null;

function WebDriveMap({ pad }: { pad: number }) {
  const phase = useDrive((s) => s.phase);
  const offerId = useDrive((s) => s.offer?.id ?? 0);
  const activeId = useDrive((s) => s.active?.id ?? 0);
  const lat = useDrive((s) => s.pos?.lat ?? null);
  const lng = useDrive((s) => s.pos?.lng ?? null);

  const web = useRef<InstanceType<typeof WebView>>(null);
  const ready = useRef(false);
  const homeAt = useRef<LngLat | null>(null);

  const build = useCallback((): Scene => {
    const s = useDrive.getState();
    const me: LngLat = s.pos ? [s.pos.lng, s.pos.lat] : DEFAULT;
    const mode = (p: Phase): Scene['mode'] => (p === 'offer' ? 'choose' : p === 'pickup' || p === 'waiting' ? 'arriving' : p === 'trip' ? 'trip' : 'home');
    const m = mode(s.phase);
    const b = s.phase === 'offer' ? s.offer : s.active;
    const pt = (p: { lat: number; lng: number } | null | undefined): LngLat | null => (p ? [p.lng, p.lat] : null);
    if (m === 'home' || !b) {
      homeAt.current = me;
      return { mode: 'home', pickup: me, dest: null, driver: null, labels: { pickup: '', dest: '', driver: '' }, pad };
    }
    return {
      mode: m,
      pickup: pt(b.from) as LngLat,
      // on the way to the passenger only that road is framed: the trip's destination would zoom the map out over the whole trip
      dest: m === 'arriving' ? null : pt(b.to),
      // the stop is on the road of the offered trip and of the trip itself
      via: m === 'arriving' ? null : pt(b.via),
      driver: m === 'choose' ? null : me,
      labels: { pickup: '', dest: m === 'arriving' ? '' : (b.to?.text ?? ''), driver: '' },
      pad,
    };
  }, [pad]);

  const first = useRef(build());
  // the page is built once, with the scene known then; later scenes go in through window.setScene
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const html = useMemo(() => sceneMapPage(first.current, ROUTE_BASE), []);
  const run = useCallback((code: string) => web.current?.injectJavaScript(code + ';true;'), []);

  // a new scene when the phase or the trip in hand changes
  const seen = useRef(true);
  useEffect(() => {
    if (seen.current) {
      seen.current = false;
      return;
    }
    if (ready.current) run('window.setScene(' + JSON.stringify(build()) + ')');
  }, [phase, offerId, activeId, pad, build, run]);

  // the car follows the phone
  useEffect(() => {
    if (lat == null || lng == null) return;
    if (phase === 'pickup' || phase === 'waiting' || phase === 'trip') run('window.moveDriver(' + lat + ',' + lng + ')');
    else if ((phase === 'offline' || phase === 'online' || phase === 'summary') && ready.current) {
      // "you are here" re-centres once the phone has moved a little
      const at: LngLat = [lng, lat];
      if (!homeAt.current || metres(homeAt.current, at) > RECENTRE_M) run('window.setScene(' + JSON.stringify(build()) + ')');
    }
  }, [lat, lng, phase, run, build]);

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.type === 'ready') {
        ready.current = true;
        run('window.setScene(' + JSON.stringify(build()) + ')');
      }
    } catch {
      // not ours
    }
  };

  return (
    <View style={[StyleSheet.absoluteFill, styles.box]}>
      <Web
        ref={web}
        originWhitelist={['*']}
        // a base address, so the page has an origin of its own and the map's background workers can start
        source={{ html, baseUrl: MAP_ORIGIN }}
        style={styles.map}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        onMessage={onMessage}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#f1eee8', overflow: 'hidden' },
  map: { flex: 1, backgroundColor: '#f1eee8' },
});
