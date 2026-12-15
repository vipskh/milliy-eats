import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AuthBody, AuthFrame } from '@/features/auth/frame';
import { StepHeader } from '@/features/auth/parts';
import { useT } from '@/lib/i18n';
import { useApp, type BizType } from '@/store/app';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * "What is your business?" after signing in (Milliy's "What will you use Milliy for?" step, one choice): a wedding hall or a studio. The app
 * then speaks of it (its tab, its list, its button, its subscription). It can be changed later in Account.
 */
export default function BusinessScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const biz = useApp((s) => s.biz);
  const { change } = useLocalSearchParams<{ change?: string }>();
  const OPTIONS: [BizType, IconName, string, string][] = [
    ['hall', 'groups', t('bizHall'), t('bizHallSub')],
    ['studio', 'photo_camera', t('bizStudio'), t('bizStudioSub')],
    ['restaurant', 'restaurant', t('bizRest'), t('bizRestSub')],
  ];

  const go = () => {
    if (!biz) return;
    if (change) return router.back();
    useApp.getState().completeOnboarding();
    if (router.canDismiss()) router.dismissAll();
    router.replace('/(tabs)');
  };

  return (
    <AuthFrame>
      <AuthBody bottom={40} gap={14}>
        <StepHeader label={t('bizStep')} />
        <T w="d8" s={30} lh={1.05} ls={-0.03} accessibilityRole="header" style={{ marginTop: 10 }}>
          {t('bizTitle')}
        </T>
        <T w="b5" s={14.5} lh={1.45} color={c.text3}>
          {t('bizSub')}
        </T>

        <View style={{ gap: 10, marginTop: 8 }}>
          {OPTIONS.map(([k, icon, label, sub]) => {
            const on = biz === k;
            return (
              <Press key={k} onPress={() => useApp.getState().setBiz(k)} haptic="select" scale={0.97} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label}>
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
                  }}>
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
                    }}>
                    <Icon name="check" size={15} weight={700} color={c.bg} />
                  </Animated.View>
                </Animated.View>
              </Press>
            );
          })}
        </View>

        <View style={{ flexGrow: 1 }} />
        <Button title={t('continue')} onPress={go} dim={!biz} />
      </AuthBody>
    </AuthFrame>
  );
}
