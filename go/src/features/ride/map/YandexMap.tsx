import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, TurboModuleRegistry } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { T } from '@/components/ui/text';
import { fmtT } from '@/lib/format';
import { config } from '@/services/config';
import { useRide } from '@/store/ride';
import { useNowMinutes, useRideQuote } from '../useRideLayout';
import { MAP_ORIGIN, ROUTE_BASE } from './real/config';
import { yandex3Page, type LngLat, type Scene } from './yandex3-page';

// react-native-webview 14 types its props as never under React 19, so it is used untyped
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Web = WebView as any;

export type MapPhase = Scene['mode'];

/**
 * The map of the apps: Yandex Maps JavaScript API 3.0 (features/ride/map/yandex3-page.ts) over the whole screen, the sheet over it. What it
 * shows follows the ride phase from the store: "you are here" on the home screen; the road and the cars on offer; the pin to move for the pickup;
 * the car coming and the trip. `ph === 'pick'` is the "set drop-off on the map" screen: a pin, and `onCenter` says where it stands.
 */
export function YandexMap(props: { ph: MapPhase; sheetH: number; start?: LngLat; onCenter?: (lat: number, lng: number) => void }) {
  if (mapkitOn) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { MapKitMap } = require('./MapKitMap') as typeof import('./MapKitMap');
    return <MapKitMap {...props} />;
  }
  return <WebYandexMap {...props} />;
}

/** Yandex MapKit draws the map in a native build that has its key; Expo Go has no MapKit inside, so there the web map stays. */
export const mapkitOn =
  // the key, and MapKit's native module really in this binary (Expo Go has none; asking with `get` never throws)
  !!process.env.EXPO_PUBLIC_YANDEX_MAPKIT_KEY && Platform.OS !== 'web' && TurboModuleRegistry?.get('RTNYamapModule') != null;

function WebYandexMap({ ph, sheetH, start, onCenter }: { ph: MapPhase; sheetH: number; start?: LngLat; onCenter?: (lat: number, lng: number) => void }) {
  const dest = useRide((s) => s.dest);
  const arrived = useRide((s) => s.arrived);
  const drvT = useRide((s) => s.drvT);
  const tripT = useRide((s) => s.tripT);
  const pickupFocus = useRide((s) => s.pickupFocus);
  const stopLat = useRide((s) => (s.booking ? (s.booking.via?.lat ?? null) : s.stop ? (s.stopPlace?.lat ?? null) : null));
  const stopLng = useRide((s) => (s.booking ? (s.booking.via?.lng ?? null) : s.stop ? (s.stopPlace?.lng ?? null) : null));
  const liveLat = useRide((s) => s.booking?.driver?.lat ?? null);
  const liveLng = useRide((s) => s.booking?.driver?.lng ?? null);
  const { v, d, minutes } = useRideQuote();
  const now = useNowMinutes();
  const [error, setError] = useState<string | null>(null);

  const etaMin = Math.max(1, Math.ceil((1 - drvT) * v.eta));
  const remMin = Math.max(1, Math.ceil((1 - tripT) * minutes));
  const arrive = fmtT(now + (ph === 'trip' ? remMin : v.eta + minutes));
  const destName = d.name.length > 20 ? d.name.slice(0, 19) + '…' : d.name;
  const labels = {
    pickup: ph === 'choose' ? 'Pickup ' + fmtT(now + v.eta) : '',
    dest: ph === 'choose' || ph === 'trip' ? destName + ' · Arrive ' + arrive : destName,
    driver: '',
  };
  const pickLat = useRide((s) => s.pickup.lat);
  const pickLng = useRide((s) => s.pickup.lng);
  const pickup: LngLat = start ?? [pickLng, pickLat];
  void etaMin;
  const scene: Scene = useMemo(
    () => ({
      mode: ph,
      pickup,
      dest: dest && dest.lat != null && dest.lng != null ? [dest.lng, dest.lat] : null,
      via: stopLat != null && stopLng != null ? [stopLng, stopLat] : null,
      driver: ph === 'arriving' || ph === 'trip' ? (liveLat != null && liveLng != null ? [liveLng, liveLat] : pickup) : null,
      labels,
      pad: sheetH,
      focus: pickupFocus,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ph, dest?.id, labels.pickup, labels.dest, stopLat, stopLng, sheetH, pickupFocus, arrived, pickLat, pickLng],
  );

  const web = useRef<InstanceType<typeof WebView>>(null);
  const ready = useRef(false);
  const latest = useRef(scene);
  latest.current = scene;
  // the page is built once, with the scene known then; later scenes go in through window.setScene
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const html = useMemo(() => yandex3Page(config.yandexMapsKey, scene, ROUTE_BASE), []);
  const run = useCallback((code: string) => web.current?.injectJavaScript(code + ';true;'), []);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (ready.current) run('window.setScene(' + JSON.stringify(scene) + ')');
  }, [scene, run]);

  // the taxi server reports where the driver's phone is
  useEffect(() => {
    if ((ph !== 'arriving' && ph !== 'trip') || liveLat == null || liveLng == null) return;
    run('window.moveDriver(' + liveLat + ',' + liveLng + ')');
  }, [ph, liveLat, liveLng, run]);

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.type === 'ready') {
        ready.current = true;
        setError(null);
        run('window.setScene(' + JSON.stringify(latest.current) + ')');
      } else if (m.type === 'center') {
        if (onCenter) onCenter(m.lat, m.lng);
        else if (useRide.getState().ph === 'pickup') useRide.getState().setPickup({ lat: m.lat, lng: m.lng });
      } else if (m.type === 'error') {
        if (__DEV__) console.log('[yandex] page error:', m.message);
        setError(String(m.message));
      }
    } catch {
      // not ours
    }
  };

  if (!config.yandexMapsKey) return <MapNote text="Yandex xarita kaliti kiritilmagan (EXPO_PUBLIC_YANDEX_MAPS_KEY)" />;
  return (
    <View style={[StyleSheet.absoluteFill, styles.box]}>
      <Web ref={web} originWhitelist={['*']} source={{ html, baseUrl: MAP_ORIGIN }} style={styles.map} javaScriptEnabled domStorageEnabled scrollEnabled={false} androidLayerType="hardware" onMessage={onMessage} />
      {error ? <MapNote text={'Xarita yuklanmadi: ' + error} small /> : null}
    </View>
  );
}

/** The map could not be shown: what is wrong, in the place of it. */
function MapNote({ text, small }: { text: string; small?: boolean }) {
  return (
    <View style={[small ? styles.noteSmall : StyleSheet.absoluteFill, styles.note]} pointerEvents="none">
      <T w="b6" s={13} center color="#444">
        {text}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#f1eee8', overflow: 'hidden' },
  map: { flex: 1, backgroundColor: '#f1eee8' },
  note: { alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#f1eee8' },
  noteSmall: { position: 'absolute', top: 100, left: 16, right: 16, borderRadius: 14, padding: 12, backgroundColor: '#ffffffee' },
});
