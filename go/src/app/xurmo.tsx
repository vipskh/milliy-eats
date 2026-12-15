import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, View } from 'react-native';
import { WebView, type WebViewNavigation } from 'react-native-webview';

import { Icon } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useTheme } from '@/theme/ThemeProvider';

// react-native-webview 14 types its props as never under React 19, so it is used untyped
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Web = WebView as any;

/** The Xurmo site (listings: homes, cars, jobs, goods), shown inside the app. */
const XURMO_URL = process.env.EXPO_PUBLIC_XURMO_URL ?? 'https://xurmo.me/';
const HOSTS = (() => {
  try {
    const h = new URL(XURMO_URL).hostname.replace(/^www\./, '');
    return [h, 'www.' + h];
  } catch {
    return ['xurmo.me', 'www.xurmo.me'];
  }
})();

/** Xurmo in the Services grid: the site opens here; a link to anywhere else (a payment page, a phone number, a map) goes to the phone's own app. */
export default function XurmoScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const web = useRef<{ goBack: () => void; reload: () => void } | null>(null);
  const [canBack, setCanBack] = useState(false);
  const [failed, setFailed] = useState(false);

  // the phone's Back key goes back in the site first, and leaves the screen from its first page
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canBack && web.current) {
        web.current.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canBack]);

  const inside = (url: string) => {
    if (url === 'about:blank') return true;
    try {
      const u = new URL(url);
      return (u.protocol === 'https:' || u.protocol === 'http:') && HOSTS.includes(u.hostname);
    } catch {
      return false;
    }
  };

  return (
    <Screen
      scroll={false}
      animate={false}
      header={
        <ScreenHeader
          title="Xurmo"
          border
          style={{ paddingBottom: 10 }}
          right={
            <Press onPress={() => web.current?.reload()} scale={0.9} accessibilityRole="button" accessibilityLabel="Reload" style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="refresh" size={22} />
            </Press>
          }
        />
      }>
      {failed ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32 }}>
          <Icon name="error" size={36} color={c.text3} />
          <T w="b6" s={15} className="text-text-2" style={{ textAlign: 'center' }}>
            Xurmo did not open. Check the connection and try again.
          </T>
          <Button
            title="Try again"
            onPress={() => {
              setFailed(false);
              web.current?.reload();
            }}
            style={{ alignSelf: 'stretch' }}
          />
        </View>
      ) : (
        <Web
          ref={web}
          source={{ uri: XURMO_URL }}
          style={{ flex: 1, backgroundColor: c.bg }}
          javaScriptEnabled
          domStorageEnabled
          setSupportMultipleWindows={false}
          allowsBackForwardNavigationGestures
          startInLoadingState
          renderLoading={() => (
            <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
              <ActivityIndicator color={c.text1} />
            </View>
          )}
          onNavigationStateChange={(s: WebViewNavigation) => setCanBack(s.canGoBack)}
          onShouldStartLoadWithRequest={(r: { url: string }) => {
            if (inside(r.url)) return true;
            void Linking.openURL(r.url).catch(() => {});
            return false;
          }}
          onError={() => setFailed(true)}
          onHttpError={(e: { nativeEvent: { statusCode: number } }) => {
            if (e.nativeEvent.statusCode >= 500) setFailed(true);
          }}
        />
      )}
    </Screen>
  );
}
