import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { PulseRing } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AuthBody, AuthFrame } from '@/features/auth/frame';
import { tr } from '@/lib/i18n';
import { taxiOn } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useApply } from '@/store/apply';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** Last onboarding step: location permission, then into the app. */
export default function LocationScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const [asking, setAsking] = useState(false);
  const lang = useApp((s) => s.lang);

  const finish = (located: boolean) => {
    const app = useApp.getState();
    app.completeOnboarding();
    router.replace('/home');
    // a driver not approved yet goes on to the application (the kinds picked at sign-up are its first step)
    if (taxiOn)
      void useApply
        .getState()
        .load()
        .then(async () => {
          const v = useApply.getState().view;
          if (!v || v.status === 'approved') return;
          if (v.status === 'draft' && !v.want_kinds.length && app.kinds.length) await useApply.getState().save({ kinds: app.kinds });
          router.push('/apply' as never);
        });
    if (located) toast(tr(app.lang, 'welcomeBack', { name: app.user.first }), undefined, 'waving_hand');
    else toast(tr(app.lang, 'gpsDenied'), undefined, 'location_off');
  };

  const allow = async () => {
    if (asking) return;
    setAsking(true);
    let granted = true;
    try {
      granted = (await Location.requestForegroundPermissionsAsync()).granted;
    } catch {
      // No permission prompt available (e.g. web without geolocation) — continue as allowed.
    }
    finish(granted);
  };

  return (
    <AuthFrame>
      <AuthBody bottom={40} gap={14} center>
        <View style={{ flexGrow: 1 }} />
        <View style={{ width: 180, height: 180, alignItems: 'center', justifyContent: 'center' }}>
          <PulseRing
            duration={2400}
            style={{ left: 60, top: 60, width: 60, height: 60, borderRadius: 30, backgroundColor: c.accent }}
          />
          <PulseRing
            duration={2400}
            delay={1200}
            style={{ left: 60, top: 60, width: 60, height: 60, borderRadius: 30, backgroundColor: c.accent }}
          />
          <View
            style={{
              width: 84,
              height: 84,
              borderRadius: 42,
              backgroundColor: c.inv,
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: c.shadow,
            }}>
            <Icon name="near_me" size={40} fill color={c.invInk} />
          </View>
        </View>
        <T w="d8" s={30} lh={1.05} ls={-0.03} center accessibilityRole="header" style={{ marginTop: 20 }}>
          {tr(lang, 'locTitle')}
        </T>
        <T w="b5" s={15} lh={1.5} center color={c.text2} style={{ maxWidth: 300 }}>
          {tr(lang, 'locBody')}
        </T>
        <View style={{ flexGrow: 1 }} />
        <View style={{ alignSelf: 'stretch' }}>
          <Button title={tr(lang, 'locAllow')} onPress={allow} />
        </View>
        <Press
          onPress={() => finish(false)}
          accessibilityRole="button"
          style={{ height: 44, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' }}>
          <T w="b6" s={15}>
            {tr(lang, 'locLater')}
          </T>
        </Press>
      </AuthBody>
    </AuthFrame>
  );
}
