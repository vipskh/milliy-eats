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
import { yandexOn } from '@/features/map/DriveMap';
import { ToastHost } from '@/components/ToastHost';
import { SheetHost } from '@/components/sheet/SheetHost';
import { ICON_FONTS } from '@/components/ui/icon';
import { startLive, stopLive } from '@/services/live';
import { ACCEPT, DECLINE, FOUND, NOT_FOUND, onPushOpened, onPushReceived, registerPush, setOfferButtons } from '@/services/push';
import { useLost } from '@/store/lost';
import { useAssistant } from '@/store/assistant';
import { authLost, hasToken, taxi, TaxiError } from '@/services/taxi';
import { tr } from '@/lib/i18n';
import { toast } from '@/store/ui';
import { useApp } from '@/store/app';
import { useApply } from '@/store/apply';
import { useDrive } from '@/store/drive';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Yandex MapKit needs its key once, before any map is shown (only in a native build; see DriveMap)
if (yandexOn) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  (require('react-native-yamap-plus') as typeof import('react-native-yamap-plus')).YamapInstance.init(process.env.EXPO_PUBLIC_YANDEX_MAPKIT_KEY as string);
}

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
      useApp.getState().signOut();
      useDrive.setState({ me: null, phase: 'offline', active: null, next: null, offer: null, summary: null });
      if (router.canDismiss()) router.dismissAll();
      router.replace('/splash');
    };
    return () => {
      authLost.fn = null;
    };
  }, [router]);
  useEffect(() => {
    if (signedIn)
      void hasToken().then((ok) => {
        if (!ok) authLost.fn?.();
        else {
          void registerPush();
          // live updates: a note from the server -> ask for that one thing now (services/live.ts)
          startLive(
            (n) => {
              const d = useDrive.getState();
              if (n.t === 'offer' || n.t === 'booking') void d.poll();
              else if (n.t === 'chat') void d.loadChat();
              else if (n.t === 'lost') void useLost.getState().load();
              // an operator answered in the support chat (app/assistant.tsx)
              else if (n.t === 'support') void useAssistant.getState().sync();
              else if (n.t === 'me') {
                void d.init();
                if (useApply.getState().view) void useApply.getState().load();
              }
            },
            // every (re)connect — the app opened or back from the background, the network back after a drop — catches up: the order,
            // and the profile with the balance; a start that could not reach the server (no profile yet) starts again here instead of
            // waiting for the app to be opened again
            () => {
              const d = useDrive.getState();
              void d.poll();
              if (!d.me) void d.init();
              else void d.loadBalance();
              void useLost.getState().load();
            },
          );
        }
      });
    else stopLive();
  }, [signedIn]);
  // the buttons of a new order's message speak the driver's language
  const langNow = useApp((st) => st.lang);
  useEffect(() => {
    void setOfferButtons();
  }, [langNow]);
  // a push (a new order) came or was pressed: ask the server at once instead of waiting for the next poll
  useEffect(() => {
    const poll = () => void useDrive.getState().poll();
    const a = onPushReceived((data) => (data.type === 'lost' ? void useLost.getState().load() : data.type === 'support' ? void useAssistant.getState().sync() : poll()));
    // a new order's buttons: accept or decline it straight away (the driver's state is read again after); the message itself: look now
    const b = onPushOpened((data, action) => {
      // an operator's answer: the support chat opens with it
      if (data.type === 'support') {
        void useAssistant.getState().sync();
        router.push('/assistant' as never);
        return;
      }
      // a lost item: answered from the message's buttons; the message itself opens home, where its card asks
      if (data.type === 'lost') {
        const lid = Number(data.lost_id);
        if (Number.isFinite(lid) && (action === FOUND || action === NOT_FOUND))
          void useLost
            .getState()
            .answer(lid, action)
            .then(() => toast(tr(useApp.getState().lang, 'lostThanks'), undefined, 'check_circle'))
            .catch(() => void useLost.getState().load());
        else void useLost.getState().load();
        return;
      }
      const id = Number(data.booking_id);
      if (data.type !== 'offer' || !Number.isFinite(id) || (action !== ACCEPT && action !== DECLINE)) return poll();
      const lang = useApp.getState().lang;
      if (action === ACCEPT)
        void taxi
          .accept(id)
          .then(() => useDrive.getState().init())
          .catch((e) => {
            toast(e instanceof TaxiError && e.code === 'offer_expired' ? tr(lang, 'offerTaken') : e instanceof TaxiError && e.code !== 'network' ? e.message : tr(lang, 'networkErr'), undefined, 'info');
            poll();
          });
      else void taxi.decline(id).catch(() => {}).then(poll);
    });
    return () => {
      a();
      b();
    };
  }, []);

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
        <Stack.Screen name="home" options={{ animation: 'fade', gestureEnabled: false }} />
      </Stack>
      <SheetHost />
      <ToastHost />
    </FoldTransition>
  );
}

/** Waits for the persisted app store (theme, onboarding, profile) to load. */
function useHydrated() {
  return useSyncExternalStore(useApp.persist.onFinishHydration, useApp.persist.hasHydrated);
}
