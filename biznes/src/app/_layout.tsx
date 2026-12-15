import '../global.css';

import {
  Archivo_500Medium,
  Archivo_600SemiBold,
  Archivo_700Bold,
  Archivo_800ExtraBold,
} from '@expo-google-fonts/archivo';
import { Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold } from '@expo-google-fonts/figtree';
import { useFonts } from 'expo-font';
import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useSyncExternalStore } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { FoldTransition } from '@/components/FoldTransition';
import { SheetHost } from '@/components/sheet/SheetHost';
import { ToastHost } from '@/components/ToastHost';
import { ICON_FONTS } from '@/components/ui/icon';
import { tr } from '@/lib/i18n';
import { startLive, stopLive } from '@/services/live';
import { dropPush, onPushReceived, onPushResponse, registerPush, setBookingButtons } from '@/services/push';
import { useAssistant } from '@/store/assistant';
import { authLost, hasToken } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useEats } from '@/store/eats';
import { useOwner } from '@/store/owner';
import { toast } from '@/store/ui';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

SplashScreen.preventAutoHideAsync().catch(() => {});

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
  const router = useRouter();
  const signedIn = useApp((s) => s.signedIn);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg).catch(() => {});
  }, [c.bg]);

  // the server turned the token down (or there never was one): back to sign-in
  useEffect(() => {
    authLost.fn = () => {
      if (!useApp.getState().signedIn) return;
      stopLive();
      useApp.getState().signOut();
      useOwner.setState({ me: null, bookings: [], wallet: null, loaded: false });
      if (router.canDismiss()) router.dismissAll();
      router.replace('/splash');
    };
    return () => {
      authLost.fn = null;
    };
  }, [router]);
  useEffect(() => {
    if (!signedIn) return;
    void hasToken().then((ok) => {
      if (!ok) return authLost.fn?.();
      void registerPush();
      // the live hub (services/live.ts): a new order or booking, or an order's step, is asked for once, at once; every (re)connect —
      // the app opened or back from the background, the network back after a drop — loads everything again, so nothing stays stale
      // or empty after the server could not be reached for a moment (it used to need the app opened again)
      startLive(
        (m) => {
          if (m.t === 'eats_new' || m.t === 'eats') {
            void useEats.getState().load().then(({ fresh }) => {
              if (fresh.length) toast(tr(useApp.getState().lang, 'oNewToast'), fresh.map((o) => o.number).join(', '), 'notifications');
            });
          } else if (m.t === 'hall_new') void useOwner.getState().loadBookings();
          // an operator answered in the support chat (app/assistant.tsx)
          else if (m.t === 'support') void useAssistant.getState().sync();
        },
        () => reloadAll(),
      );
    });
    return () => stopLive();
  }, [signedIn]);
  // a new booking: its message's "Tasdiqlash" / "Rad etish" answer it (services/push.ts), the message itself opens the bookings
  useEffect(() => {
    const a = onPushResponse(
      () => {
        if (useApp.getState().signedIn) router.navigate('/(tabs)' as never);
      },
      () => {
        void useAssistant.getState().sync();
        if (useApp.getState().signedIn) router.push('/assistant' as never);
      },
    );
    const b = onPushReceived((data) => (data.type === 'support' ? void useAssistant.getState().sync() : void useOwner.getState().loadBookings()));
    return () => {
      a();
      b();
    };
  }, [router]);
  // the buttons speak the owner's language
  const lang = useApp((s) => s.lang);
  useEffect(() => {
    void setBookingButtons();
  }, [lang]);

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
        <Stack.Screen name="(auth)" options={{ animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: '#000000' } }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade', gestureEnabled: false }} />
      </Stack>
      <SheetHost />
      <ToastHost />
    </FoldTransition>
  );
}

/** Everything the tabs show, again (at most once in 5 s: the first connect comes right after the tabs' own first load). */
let reloadedAt = 0;
function reloadAll() {
  if (Date.now() - reloadedAt < 5000) return;
  reloadedAt = Date.now();
  void useOwner.getState().load();
  void useOwner.getState().loadBookings();
  if (useApp.getState().biz === 'restaurant') {
    void useEats
      .getState()
      .load()
      .then(() => {
        for (const r of useEats.getState().rests) void useEats.getState().loadMenu(r.id);
      });
  }
}

/** Waits for the persisted app store (theme, onboarding, profile) to load. */
function useHydrated() {
  return useSyncExternalStore(useApp.persist.onFinishHydration, useApp.persist.hasHydrated);
}
