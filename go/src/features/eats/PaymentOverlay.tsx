import { BlurView } from 'expo-blur';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ, kSpin } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { T } from '@/components/ui/text';
import { AnimatedGlyph, AnimatedLabel, withAlpha } from '@/features/eats/ui';
import { useLayout } from '@/hooks/useLayout';
import { useEntrance } from '@/hooks/useTabEntrance';
import { money } from '@/lib/format';
import { useEats, type PayStage } from '@/store/eats';
import { useTheme } from '@/theme/ThemeProvider';

const STEPS = ['Creating secure payment', 'Authorising with your bank', 'Confirming your order'];

/**
 * Full-screen "Processing payment" overlay (design: PAYMENT PROCESSING): blurred backdrop, spinner that
 * turns into a green check, and the three Stripe steps. Mounted once in the root layout; driven by
 * `useEats.payStage` (0 → 1 → 2 → 'done', hidden for null and the 3-D Secure challenge).
 */
export function PaymentOverlay() {
  const { c, dark } = useTheme();
  const { wide } = useLayout();
  const stage = useEats((s) => s.payStage);
  const payTotal = useEats((s) => s.payTotal);
  const on = stage !== null && stage !== '3ds';

  // Keep the last visible stage while fading out so the card doesn't flash back to "Processing".
  const [S, setS] = useState<Exclude<PayStage, null | '3ds'>>(0);
  if (stage !== null && stage !== '3ds' && stage !== S) setS(stage);

  const [mounted, setMounted] = useState(on);
  if (on && !mounted) setMounted(true);
  const shown = useEntrance(on);
  useEffect(() => {
    if (on) return;
    const t = setTimeout(() => setMounted(false), 360);
    return () => clearTimeout(t);
  }, [on]);

  if (!mounted) return null;

  const done = S === 'done';
  const stepIdx = done ? 3 : S;

  return (
    <Animated.View
      pointerEvents={on ? 'auto' : 'none'}
      accessibilityViewIsModal
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 77,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        opacity: shown ? 1 : 0,
        transitionProperty: 'opacity',
        transitionDuration: 320,
      }}>
      <BlurView
        intensity={Platform.OS === 'android' ? 30 : 40}
        tint={dark ? 'dark' : 'light'}
        style={StyleSheet.absoluteFill}
      />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(c.bg, 0.7) }]} />

      <Animated.View
        style={{
          width: '100%',
          maxWidth: wide ? 420 : undefined,
          paddingVertical: 26,
          paddingHorizontal: 22,
          borderRadius: 30,
          backgroundColor: c.bg,
          boxShadow: '0px 30px 80px rgba(0,0,0,0.28)',
          alignItems: 'center',
          gap: 18,
          transform: [{ scale: shown ? 1 : 0.92 }],
          transitionProperty: 'transform',
          transitionDuration: 520,
          transitionTimingFunction: EZ.card,
        }}>
        <View style={{ width: 84, height: 84, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 42, borderWidth: 4, borderColor: c.surface3 }} />
          <Animated.View
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              opacity: done ? 0 : 1,
              transitionProperty: 'opacity',
              transitionDuration: 250,
            }}>
            <Animated.View
              style={{
                flex: 1,
                borderRadius: 42,
                borderWidth: 4,
                borderColor: 'transparent',
                borderTopColor: c.text1,
                borderRightColor: c.text1,
                animationName: kSpin,
                animationDuration: 900,
                animationIterationCount: 'infinite',
                animationTimingFunction: 'linear',
              }}
            />
          </Animated.View>
          <Animated.View
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              borderRadius: 42,
              backgroundColor: c.ok,
              alignItems: 'center',
              justifyContent: 'center',
              transform: [{ scale: done ? 1 : 0 }],
              transitionProperty: 'transform',
              transitionDuration: 520,
              transitionTimingFunction: EZ.pop,
            }}>
            <Icon name="check" size={44} weight={700} color="#FFFFFF" />
          </Animated.View>
        </View>

        <View style={{ gap: 6, alignItems: 'center' }}>
          <T w="d8" s={22} lh={1.1} ls={-0.02} center>
            {done ? 'Payment confirmed' : 'Processing payment'}
          </T>
          <T w="b5" s={13.5} center className="text-text-3">
            {done ? money(payTotal) + ' charged · sending to the kitchen' : 'Please keep the app open'}
          </T>
        </View>

        <View style={{ alignSelf: 'stretch', gap: 10, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 20, backgroundColor: c.surface2 }}>
          {STEPS.map((l, i) => {
            const isDone = i < stepIdx;
            const cur = i === stepIdx;
            const icon: IconName = isDone ? 'check' : cur ? 'more_horiz' : 'circle';
            return (
              <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Animated.View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    backgroundColor: isDone ? c.ok : cur ? c.inv : c.surface3,
                    alignItems: 'center',
                    justifyContent: 'center',
                    transitionProperty: 'backgroundColor',
                    transitionDuration: 300,
                  }}>
                  <AnimatedGlyph name={icon} size={15} bold duration={300} color={isDone ? '#FFFFFF' : cur ? c.invInk : c.surface3} />
                </Animated.View>
                <AnimatedLabel w="b6" s={14} duration={300} color={isDone || cur ? c.text1 : c.text3} style={{ flex: 1 }}>
                  {l}
                </AnimatedLabel>
              </View>
            );
          })}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="lock" size={14} fill color={c.text3} />
          <T w="b6" s={11.5} className="text-text-3">
            Secured by Stripe
          </T>
        </View>
      </Animated.View>
    </Animated.View>
  );
}
