import { useFocusEffect, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';

import { haptic } from '@/components/ui/press';
import { YandexMap } from '@/features/ride/map/YandexMap';
import { RideControls } from '@/features/ride/RideControls';
import { RideSheet } from '@/features/ride/RideSheet';
import { useRideLayout } from '@/features/ride/useRideLayout';
import { useRide } from '@/store/ride';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Home: the map (Yandex Maps 3.0, see features/ride/map/YandexMap.tsx) with the ride sheet. Phases (home → choose → pickup → finding → arriving →
 * trip) come from the ride store; the camera, markers, sheet height and controls follow them.
 */
export default function HomeScreen() {
  const { c, dark } = useTheme();
  const focused = useIsFocused();
  const ph = useRide((s) => s.ph);
  const { frame, sheetH, peek, homeBottomPad } = useRideLayout(ph);
  // The sheet can be pulled down to its top part to see the map; every phase starts open.
  const [open, setOpen] = useState(true);
  useEffect(() => setOpen(true), [ph]);
  const visibleH = open ? sheetH : peek;
  // TEMPORARY: layout figures for finding what shifts (read in the dev server log)
  useEffect(() => {
    if (__DEV__) console.log('[layout] ph', ph, 'H', frame.H, 'sheetH', sheetH, 'peek', peek, 'open', open);
  }, [ph, frame.H, sheetH, peek, open]);
  const fabBottom = frame.wide ? 24 : visibleH + 14;

  // A driver was matched → success haptic (the moment the sheet flips to "arriving").
  const prevPh = useRef(ph);
  useEffect(() => {
    if (prevPh.current === 'finding' && ph === 'arriving') haptic('success');
    prevPh.current = ph;
  }, [ph]);

  // Android back steps out of choose / pickup like the on-screen back button.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        const s = useRide.getState();
        if (s.ph === 'choose' || s.ph === 'pickup') {
          s.rideBack();
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, []),
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.mapBg, overflow: 'hidden' }}>
      {focused ? <StatusBar style={dark ? 'light' : 'dark'} /> : null}
      {/* the map's focus follows the open sheet, not the pulled-down one: pulling the sheet only uncovers the map, it does not move it */}
      <YandexMap ph={ph} sheetH={sheetH} />
      <RideControls ph={ph} top={frame.controlsTop} fabBottom={fabBottom} />
      <RideSheet ph={ph} height={sheetH} wide={frame.wide} homeBottomPad={homeBottomPad} open={open} peek={peek} onOpenChange={setOpen} />
    </View>
  );
}
