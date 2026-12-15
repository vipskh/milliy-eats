import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DEST, MAP_STYLE, PICKUP, road, type P } from '@/features/map/YandexDriveMap';

// MapKit is in every build of Milliy Driver (its home map, features/map/YandexDriveMap.tsx)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Y = require('react-native-yamap-plus') as typeof import('react-native-yamap-plus');

/**
 * A past trip on Yandex MapKit — Milliy Go's trip map (go/src/features/trip/TripMap.tsx) with the driver's own map style and marks: the road the car really took (its GPS track from
 * the server) when there are enough points of it; otherwise Yandex's road between where it started and the destination. A live map —
 * pinch to zoom, drag to look around — first fitted to the whole trip.
 */
export function TripMap({ track, from, to }: { track?: [number, number][]; from?: P | null; to?: P | null }) {
  const map = useRef<import('react-native-yamap-plus').YamapRef>(null);
  const real = track && track.length >= 2 ? track.map(([lat, lon]) => ({ lat, lon })) : null;
  const [guess, setGuess] = useState<P[] | null>(null);

  // no track: Yandex's road from the start to the destination (once)
  const key = (from ? from.lat.toFixed(5) + from.lon.toFixed(5) : '') + '>' + (to ? to.lat.toFixed(5) + to.lon.toFixed(5) : '');
  useEffect(() => {
    if (real || !from || !to) return;
    let off = false;
    void road([from, to]).then((r) => {
      if (!off && r) setGuess(r.pts);
    });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, !!real]);

  const line = real ?? guess;
  const a = real?.[0] ?? from ?? null;
  const b = real?.[real.length - 1] ?? to ?? null;

  // the camera holds the whole trip
  useEffect(() => {
    const pts = [...(line ?? []), ...(a ? [a] : []), ...(b ? [b] : [])];
    if (!pts.length) return;
    const id = setTimeout(() => map.current?.fitMarkers(pts, 0.6), 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line?.length, a?.lat, b?.lat]);

  const c0 = a ?? b;
  return (
    <View style={StyleSheet.absoluteFill}>
      <Y.Yamap
        ref={map}
        style={{ flex: 1 }}
        mapStyle={MAP_STYLE}
        initialRegion={c0 ? { lat: c0.lat, lon: c0.lon, zoom: 13 } : { lat: 41.3111, lon: 69.2797, zoom: 11 }}
        rotateGesturesDisabled
        logoPosition={{ horizontal: 'right', vertical: 'bottom' }}
        logoPadding={{ horizontal: 12, vertical: 12 }}>
        {line && line.length >= 2 ? <Y.Polyline points={line} strokeColor="#111111" strokeWidth={5} outlineColor="#FFFFFF" outlineWidth={1.5} zIndex={1} /> : null}
        {a ? <Y.Marker point={a} source={PICKUP} scale={0.5} anchor={{ x: 0.5, y: 0.5 }} zIndex={2} /> : null}
        {b ? <Y.Marker point={b} source={DEST} scale={0.5} anchor={{ x: 0.5, y: 0.5 }} zIndex={3} /> : null}
      </Y.Yamap>
    </View>
  );
}
