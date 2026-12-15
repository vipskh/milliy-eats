import '../global.css';
import { mapkitKey } from '@/lib/mapkitKey';
import { mapkitOn } from '@/features/ride/map/YandexMap';

import {
  Archivo_500Medium,
  Archivo_600SemiBold,
  Archivo_700Bold,
  Archivo_800ExtraBold,
} from '@expo-google-fonts/archivo';
import { Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold } from '@expo-google-fonts/figtree';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useSyncExternalStore } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { FoldTransition } from '@/components/FoldTransition';
import { SheetHost } from '@/components/sheet/SheetHost';
import { ToastHost } from '@/components/ToastHost';
import { ICON_FONTS } from '@/components/ui/icon';
import { PaymentOverlay } from '@/features/eats/PaymentOverlay';
import { ThreeDSecure } from '@/features/eats/ThreeDSecure';
import { useSimulation } from '@/hooks/useSimulation';
import { useApp } from '@/store/app';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Yandex MapKit needs its key once, before any map is shown (only in a native build; see YandexMap)
if (mapkitOn) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  (require('react-native-yamap-plus') as typeof import('react-native-yamap-plus')).YamapInstance.init(mapkitKey());
}
SplashScreen.setOptions({ duration: 300, fade: true });

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Archivo_500Medium,
    Archivo_600SemiBold,
    Archivo_700Bold,
    Archivo_800ExtraBold,
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
    ...ICON_FONTS,
  });
  const hydrated = useHydrated();
  const ready = fontsLoaded && hydrated;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <RootNavigator />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  const { c } = useTheme();
  useSimulation();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg).catch(() => {});
  }, [c.bg]);

  return (
    <FoldTransition>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
          contentStyle: { backgroundColor: c.bg },
        }}>
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        {/* "set on the map": the sheet closes and the map with its pin comes in place (Yandex Go), it does not slide in from the side */}
        <Stack.Screen name="pick-dest" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="(auth)" options={{ animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: '#000000' } }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="call" options={{ animation: 'slide_from_bottom', gestureEnabled: false, contentStyle: { backgroundColor: '#0B0B0B' } }} />
      </Stack>
      <PaymentOverlay />
      <ThreeDSecure />
      <SheetHost />
      <ToastHost />
    </FoldTransition>
  );
}

/** Waits for the persisted app store (theme, onboarding, profile) to load. */
function useHydrated() {
  return useSyncExternalStore(useApp.persist.onFinishHydration, useApp.persist.hasHydrated);
}
