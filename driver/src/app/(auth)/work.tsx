import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AuthBody, AuthFrame } from '@/features/auth/frame';
import { nextStep } from '@/features/apply/flow';
import { StepHeader } from '@/features/auth/parts';
import { useT } from '@/lib/i18n';
import { useApp, type WorkKind } from '@/store/app';
import { useApply } from '@/store/apply';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * "What will you work in?" after signing in (Milliy's "What will you use Milliy for?" step: several can be picked): a taxi, deliveries, cargo.
 * The kinds picked get their application forms (Profile -> Work); each is approved by the admin on its own.
 */
export default function WorkScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const kinds = useApp((s) => s.kinds);
  const { change, apply } = useLocalSearchParams<{ change?: string; apply?: string }>();
  // from the application: start from what it already has
  useEffect(() => {
    const want = useApply.getState().view?.want_kinds;
    if (apply && want?.length) useApp.setState({ kinds: want as WorkKind[] });
  }, [apply]);
  const OPTIONS: [WorkKind, IconName, string, string][] = [
    ['taxi', 'local_taxi', t('kindTaxi'), t('kindTaxiSub')],
    ['delivery', 'package_2', t('kindDelivery'), t('kindDeliverySub')],
    ['cargo', 'local_shipping', t('kindCargo'), t('kindCargoSub')],
  ];

  const go = () => {
    if (!kinds.length) return;
    if (apply) {
      void useApply.getState().save({ kinds }).then((ok) => ok && nextStep(router, useApply.getState().view, 'kinds'));
      return;
    }
    if (change) return router.back();
    router.push('/location');
  };

  return (
    <AuthFrame>
      <AuthBody bottom={40} gap={14}>
        <StepHeader label={t('workStep')} />
        <T w="d8" s={30} lh={1.05} ls={-0.03} accessibilityRole="header" style={{ marginTop: 10 }}>
          {t('workTitle')}
        </T>
        <T w="b5" s={14.5} lh={1.45} color={c.text3}>
          {t('workSub')}
        </T>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 }}>
          {OPTIONS.map(([k, icon, label, sub]) => {
            const on = kinds.includes(k);
            return (
              <View key={k} style={{ flexGrow: 1, flexBasis: '40%', minWidth: 0 }}>
                <Press
                  onPress={() => useApp.getState().toggleKind(k)}
                  haptic="select"
                  scale={0.97}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={label}
                >
                  <Animated.View
                    style={{
                      height: 104,
                      padding: 14,
                      borderRadius: 20,
                      borderWidth: 2,
                      borderColor: on ? c.text1 : c.line,
                      backgroundColor: on ? c.surface2 : 'rgba(0,0,0,0)',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      transitionProperty: ['borderColor', 'backgroundColor'],
                      transitionDuration: 200,
                    }}
                  >
                    <Icon name={icon} size={28} />
                    <View style={{ gap: 2 }}>
                      <T w="b7" s={15} numberOfLines={1}>
                        {label}
                      </T>
                      <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
                        {sub}
                      </T>
                    </View>
                    <Animated.View
                      style={{
                        position: 'absolute',
                        top: 12,
                        right: 12,
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        backgroundColor: c.text1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: on ? 1 : 0,
                        transform: [{ scale: on ? 1 : 0 }],
                        transitionProperty: ['opacity', 'transform'],
                        transitionDuration: [200, 300],
                        transitionTimingFunction: ['ease', EZ.bounce],
                      }}
                    >
                      <Icon name="check" size={15} weight={700} color={c.bg} />
                    </Animated.View>
                  </Animated.View>
                </Press>
              </View>
            );
          })}
        </View>

        <View style={{ flexGrow: 1 }} />
        <Button title={t('continue')} onPress={go} dim={!kinds.length} />
      </AuthBody>
    </AuthFrame>
  );
}
