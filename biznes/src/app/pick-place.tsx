import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { Button, IconButton } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { pickMapPage } from '@/features/map/pick-map-page';
import { useT } from '@/lib/i18n';
import { usePlace } from '@/store/place';
import { toast } from '@/store/ui';

const PIN = require('../../assets/map/milliy-pin.png');
import { useTheme } from '@/theme/ThemeProvider';

// react-native-webview 14 types its props as never under React 19, so it is used untyped (as in the driver app)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Web = WebView as any;
const ORIGIN = 'https://xurmo.me/';

/**
 * "Place on the map": the owner moves the map until the pin in the middle stands on his hall, then saves. Opens on the hall's place,
 * or on the centre of its region.
 */
export default function PickPlaceScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const p = useLocalSearchParams<{ lat?: string; lng?: string; clat?: string; clng?: string }>();
  const start: [number, number] = p.lat && p.lng ? [Number(p.lng), Number(p.lat)] : [Number(p.clng || 69.2797), Number(p.clat || 41.3111)];
  // the page is built once; later moves go through goTo
  const html = useMemo(() => pickMapPage(start, p.lat ? 17 : 12), []); // eslint-disable-line react-hooks/exhaustive-deps
  const web = useRef<InstanceType<typeof WebView>>(null);
  const [center, setCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [moving, setMoving] = useState(false);

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.t === 'move') setMoving(true);
      if (m.t === 'center') {
        setMoving(false);
        setCenter({ lat: m.lat, lng: m.lng });
      }
    } catch {
      // not ours
    }
  };

  const me = async () => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return toast(t('locationErr'), undefined, 'location_off');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      web.current?.injectJavaScript(`goTo(${pos.coords.longitude}, ${pos.coords.latitude});true;`);
    } catch {
      toast(t('locationErr'), undefined, 'location_off');
    }
  };

  const save = () => {
    if (!center) return;
    usePlace.getState().pick(center);
    router.back();
  };

  return (
    <Screen
      scroll={false}
      animate={false}
      header={<ScreenHeader title={t('location')} />}
      footer={
        <BottomBar>
          <T w="b5" s={13} center className="text-text-3">
            {t('pickHint')}
          </T>
          <Button title={t('save')} onPress={save} radius={16} fontSize={16.5} dim={!center || moving} />
        </BottomBar>
      }>
      <View style={{ flex: 1, backgroundColor: '#f1eee8', overflow: 'hidden' }}>
        <Web
          ref={web}
          originWhitelist={['*']}
          source={{ html, baseUrl: ORIGIN }}
          style={{ flex: 1, backgroundColor: '#f1eee8' }}
          javaScriptEnabled
          domStorageEnabled
          scrollEnabled={false}
          onMessage={onMessage}
        />
        {/* Milliy Go's pin (go/src/features/ride/map/MapKitMap.tsx, assets/map/milliy-pin.png): its tip is the middle of the map; it lifts a
            little while the map moves */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Image source={PIN} style={{ width: 36, height: 52, transform: [{ translateY: moving ? -34 : -26 }] }} />
          <View style={{ position: 'absolute', width: 8, height: 4, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.3)' }} />
        </View>
        <View style={{ position: 'absolute', right: 16, bottom: 16 }}>
          <IconButton icon="my_location" label={t('myPlace')} variant="bg" iconSize={22} onPress={() => void me()} />
        </View>
      </View>
    </Screen>
  );
}
