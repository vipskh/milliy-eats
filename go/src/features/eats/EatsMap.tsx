import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { bearing, carArt, CAR_PX, MAP_STYLE, PIN, road, VIA, type P } from '@/features/ride/map/MapKitMap';

// the library is loaded only in a native build with MapKit (the order screen decides): Expo Go has none, and there the old drawing stays
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Y = require('react-native-yamap-plus') as typeof import('react-native-yamap-plus');

/**
 * The map of an Eats order on Yandex MapKit, drawn the way the taxi's map is (its style, the Milliy pin for the address, the stop dot for the
 * restaurant, its road from Yandex, the courier's car gliding to each new place): the restaurant, the customer's address, the road between,
 * and the courier once there is one (live from his phone).
 */
export function EatsMap({ restaurant, home, courier, heading }: { restaurant: P; home: P; courier: P | null; heading?: number | null }) {
  const map = useRef<import('react-native-yamap-plus').YamapRef>(null);
  const carRef = useRef<import('react-native-yamap-plus').MarkerRef>(null);
  const [line, setLine] = useState<P[] | null>(null);
  const key = restaurant.lat.toFixed(5) + restaurant.lon.toFixed(5) + '>' + home.lat.toFixed(5) + home.lon.toFixed(5);

  // the road from the restaurant to the address, asked once for this pair (Yandex's, as the taxi's)
  useEffect(() => {
    let off = false;
    setLine(null);
    void road([restaurant, home]).then((r) => {
      if (!off && r) setLine(r.pts);
    });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // the camera holds what matters: the two places, and the courier when he is on the map
  const hasCourier = !!courier;
  useEffect(() => {
    const pts = [restaurant, home, ...(courier ? [courier] : [])];
    const id = setTimeout(() => map.current?.fitMarkers(pts, 0.6), 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, hasCourier]);

  // the courier: placed where he first is, then glides to each new place and turns to where he goes
  const [placed, setPlaced] = useState<P | null>(courier);
  const prev = useRef<P | null>(courier);
  useEffect(() => {
    if (!courier) {
      prev.current = null;
      setPlaced(null);
      return;
    }
    if (!prev.current) {
      setPlaced(courier);
    } else if (prev.current.lat !== courier.lat || prev.current.lon !== courier.lon) {
      carRef.current?.animatedRotateTo(heading ?? bearing(prev.current, courier), 400);
      carRef.current?.animatedMoveTo(courier, 1000);
    }
    prev.current = courier;
  }, [courier?.lat, courier?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  const car = carArt(null);
  return (
    <View style={StyleSheet.absoluteFill}>
      <Y.Yamap
        ref={map}
        style={{ flex: 1 }}
        mapStyle={MAP_STYLE}
        initialRegion={{ lat: (restaurant.lat + home.lat) / 2, lon: (restaurant.lon + home.lon) / 2, zoom: 13 }}
        focusInsets={{ bottom: 40, top: 70 }}
        rotateGesturesDisabled
        logoPosition={{ horizontal: 'right', vertical: 'bottom' }}
        logoPadding={{ horizontal: 12, vertical: 32 }}>
        {line && line.length >= 2 ? <Y.Polyline points={line} strokeColor="#111111" strokeWidth={5} outlineColor="#FFFFFF" outlineWidth={1.5} zIndex={1} /> : null}
        <Y.Marker point={restaurant} source={VIA} scale={0.5} anchor={{ x: 0.5, y: 0.5 }} zIndex={2} />
        <Y.Marker point={home} source={PIN} scale={0.45} anchor={{ x: 0.5, y: 1 }} zIndex={3} />
        {placed ? <Y.Marker ref={carRef} point={placed} source={car.src} scale={CAR_PX / car.h} rotated anchor={{ x: 0.5, y: 0.5 }} zIndex={4} /> : null}
      </Y.Yamap>
    </View>
  );
}
