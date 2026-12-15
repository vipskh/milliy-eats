import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { useBottomPad, useTopPad } from '@/components/ui/layout';
import { Button, IconButton } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { PICKUP_GEO, type Place } from '@/data/places';
import { YandexMap } from '@/features/ride/map/YandexMap';
import { taxi } from '@/services/taxi';
import { useRide } from '@/store/ride';
import { useAccount } from '@/store/account';
import { toast, openSheet } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const km = (aLat: number, aLng: number, bLat: number, bLng: number) => {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLng - aLng) * r) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};

/** "Set location on map": the passenger moves the map under a pin, and the address of the spot is read out for it. */
export default function PickDestScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ for?: string; keep?: string }>();
  const mode = params.for;
  // from the Eats checkout: back to it with the new address, the search sheet stays closed
  const keep = params.keep === '1';
  const forPickup = mode === 'pickup';
  // from "Saved places" (Add a saved place → Set location on map): the spot is saved
  const forSave = mode === 'save';
  // the pin starts where the place being chosen is now: the pickup for the pickup; for the destination the destination already picked (so a
  // small move on the map changes it), else where the person is
  const picked = useRide.getState().dest;
  const start0 = forPickup ? useRide.getState().pickup : !forSave && picked && picked.lat != null && picked.lng != null ? { lat: picked.lat, lng: picked.lng } : PICKUP_GEO;
  const { c } = useTheme();
  const top = useTopPad(6);
  const bottom = useBottomPad(16);
  const [at, setAt] = useState<{ lat: number; lng: number }>({ lat: start0.lat, lng: start0.lng });
  const [name, setName] = useState('');
  const [addr, setAddr] = useState('');
  const [busy, setBusy] = useState(true);
  const [panelH, setPanelH] = useState(190);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  // the address of the spot, asked for once the map has stopped
  const name_it = (lat: number, lng: number, retry = true) => {
    if (timer.current) clearTimeout(timer.current);
    const mine = ++seq.current;
    setBusy(true);
    timer.current = setTimeout(() => {
      taxi
        .reverse(lat, lng)
        .then(({ place }) => {
          if (mine !== seq.current) return;
          setName(place.name);
          setAddr(place.addr);
        })
        .catch(() => {
          if (mine !== seq.current) return;
          // the geocoder is slow or busy at times: one more try before giving up
          if (retry) {
            name_it(lat, lng, false);
            return;
          }
          setName('');
          setAddr('');
        })
        .finally(() => mine === seq.current && setBusy(false));
    }, retry ? 250 : 700);
  };
  useEffect(() => {
    name_it(at.lat, at.lng);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirm = () => {
    if (forPickup) {
      // the spot the person marked is where the driver comes to; the ride sheet stays as it was
      useRide.getState().setPickup({ lat: at.lat, lng: at.lng, text: name || 'Pinned location', addr: addr || name || '' }, { focus: true });
      if (router.canGoBack()) router.back();
      // no destination yet: the search opens again with the destination field ready (as in Yandex Go), so the person does not have to tap it again
      if (!keep && !useRide.getState().dest) setTimeout(() => openSheet('search'), 350);
      return;
    }
    const p: Place = {
      id: 'pin' + Date.now(),
      name: name || 'Pinned location',
      addr: addr || name || '',
      km: Math.max(0.3, Math.round(km(PICKUP_GEO.lat, PICKUP_GEO.lng, at.lat, at.lng) * 1.35 * 10) / 10),
      icon: 'pin_drop',
      lat: at.lat,
      lng: at.lng,
    };
    if (forSave) {
      if (useAccount.getState().addSaved({ ...p, id: 'my' + Date.now(), icon: 'bookmark' })) toast('Saved', p.name, 'bookmark');
      else toast('Already saved', p.name, 'bookmark');
      if (router.canGoBack()) router.back();
      return;
    }
    useRide.getState().pickDest(p);
    if (router.canGoBack()) router.back();
    router.navigate('/(tabs)');
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <YandexMap
        ph="pick"
        sheetH={panelH}
        start={[start0.lng, start0.lat]}
        onCenter={(lat, lng) => {
          setAt({ lat, lng });
          name_it(lat, lng);
        }}
      />
      <View style={{ position: 'absolute', top, left: 16 }}>
        <IconButton icon="arrow_back" label="Back" variant="bg" iconSize={22} onPress={() => router.back()} />
      </View>
      <View
        onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 18, paddingHorizontal: 20, paddingBottom: bottom + 8, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: c.bg, boxShadow: '0 -4px 24px rgba(0,0,0,0.14)', gap: 14 }}>
        <T w="d8" s={22} lh={1.1}>
          {forPickup ? 'Set pickup on the map' : forSave ? 'Save a place on the map' : 'Set drop-off on the map'}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
          <Icon name="location_on" size={24} fill />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T w="b7" s={16} numberOfLines={1}>
              {busy ? '…' : name || 'Pinned location'}
            </T>
            {addr ? (
              <T w="b5" s={13} className="text-text-3" numberOfLines={1}>
                {addr}
              </T>
            ) : null}
          </View>
        </View>
        <Button title={forPickup ? 'Confirm pickup' : forSave ? 'Save the place' : 'Confirm drop-off'} onPress={confirm} disabled={busy} dim={busy} />
      </View>
    </View>
  );
}
