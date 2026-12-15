import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ, kFloat } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { useTopPad } from '@/components/ui/layout';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { Glass } from '@/features/auth/art';
import { AuthFrame, useAuthSize } from '@/features/auth/frame';
import { Rise, Shine, useFocusActive } from '@/features/auth/motion';
import { alpha } from '@/features/auth/parts';
import { WelcomeMap } from '@/features/auth/WelcomeMap';
import { tr } from '@/lib/i18n';
import { useApp } from '@/store/app';
import { useTheme } from '@/theme/ThemeProvider';

const WORD_H = 28;
const MUTED = 'rgba(255,255,255,0.62)';

/**
 * Welcome: live route hero with floating glass cards, rotating tagline and the
 * "Get started" CTA. Content eases in 90ms after the screen gains focus (`welIn`).
 */
export default function WelcomeScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const { w, h, short, insets } = useAuthSize();
  const top = useTopPad();
  const on = useFocusActive(90);
  const [word, setWord] = useState(0);
  const lang = useApp((s) => s.lang);
  const WORDS = [tr(lang, 'w1'), tr(lang, 'w2'), tr(lang, 'w3')];

  useEffect(() => {
    const t = setInterval(() => setWord((i) => (i + 1) % 3), 3000);
    return () => clearInterval(t);
  }, []);

  const start = () => router.push('/phone');

  return (
    <AuthFrame dark>
      <WelcomeMap on={on} w={w} h={h} />
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0)', '#000000', '#000000']}
        locations={[0, 0.42, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 500 }}
      />

      <Rise
        on={on}
        dy={30}
        style={{
          position: 'absolute',
          top: top + 6,
          left: 24,
          right: 24,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
        <View
          style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}
          accessibilityRole="header"
          accessibilityLabel="Milliy">
          <T w="d8" s={26} lh={1} ls={-0.04} color="#FFFFFF">
            Milliy
          </T>
          <View
            style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: c.accent, marginBottom: 3 }}
          />
        </View>
        <Press onPress={start} accessibilityRole="button" accessibilityLabel={tr(lang, 'wSignIn')}>
          <Glass radius={18} style={{ height: 36, paddingHorizontal: 14, justifyContent: 'center' }}>
            <T w="b6" s={13.5} color="#FFFFFF">
              {tr(lang, 'wSignIn')}
            </T>
          </Glass>
        </Press>
      </Rise>

      <Rise
        on={on}
        delay={200}
        dy={34}
        scale={0.94}
        pointerEvents="none"
        style={{ position: 'absolute', left: 24, top: top + (short ? 52 : 68) }}>
        <Float duration={5000}>
          <Glass
            radius={20}
            style={{ width: 236, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                backgroundColor: '#2A2A2A',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Icon name="event_available" size={20} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T w="b7" s={14} color="#FFFFFF" numberOfLines={1}>
                {tr(lang, 'stPending')}
              </T>
              <T w="b5" s={12} color={MUTED} numberOfLines={1}>
                {tr(lang, 'guests', { n: 250 })}
              </T>
            </View>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: c.accent,
                boxShadow: `0px 0px 0px 4px ${alpha(c.accent, 0.25)}`,
              }}
            />
          </Glass>
        </Float>
      </Rise>

      {/* Hidden on short viewports (`data-hideshort`). */}
      {!short ? (
        <Rise
          on={on}
          delay={320}
          dy={34}
          scale={0.94}
          pointerEvents="none"
          style={{ position: 'absolute', right: 20, top: top + 280 }}>
          <Float duration={6000} delay={1000}>
            <Glass
              radius={20}
              style={{ width: 210, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: '#222222', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="groups" size={22} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T w="b7" s={14} color="#FFFFFF" numberOfLines={1}>
                  {tr(lang, 'confirmedT')}
                </T>
                <T w="b5" s={12} color={MUTED} numberOfLines={1}>
                  {tr(lang, 'tabHalls')}
                </T>
              </View>
            </Glass>
          </Float>
        </Rise>
      ) : null}

      <View style={{ position: 'absolute', left: 24, right: 24, bottom: Math.max(insets.bottom, 20) }}>
        <Rise on={on} delay={380} dy={20} style={{ alignSelf: 'flex-start' }}>
          <Glass
            radius={14}
            style={{ height: 28, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {[tr(lang, 'tabHalls'), tr(lang, 'tabBookings'), tr(lang, 'tabWallet')].map((l, i) => (
              <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {i ? (
                  <View style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: c.accent }} />
                ) : null}
                <T w="b7" s={11} ls={0.14} upper color="#FFFFFF">
                  {l}
                </T>
              </View>
            ))}
          </Glass>
        </Rise>

        <Rise on={on} delay={440} dy={30} style={{ marginTop: short ? 14 : 18 }}>
          <T w="d8" s={short ? 42 : 50} lh={0.96} ls={-0.05} color="#FFFFFF" accessibilityRole="header">
            {tr(lang, 'wTitle')}
          </T>
        </Rise>

        <Rise on={on} delay={520} dy={24} style={{ height: WORD_H, marginTop: 14, overflow: 'hidden' }}>
          {WORDS.map((l, i) => {
            const cur = i === word;
            const prev = i === (word + WORDS.length - 1) % WORDS.length;
            return (
              <Animated.Text
                key={l}
                numberOfLines={1}
                maxFontSizeMultiplier={1.15}
                accessibilityElementsHidden={!cur}
                importantForAccessibility={cur ? 'auto' : 'no-hide-descendants'}
                style={[
                  font('b5', 18),
                  {
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    lineHeight: WORD_H,
                    color: 'rgba(255,255,255,0.72)',
                    includeFontPadding: false,
                    opacity: cur ? 1 : 0,
                    transform: [{ translateY: cur ? 0 : (prev ? -1.1 : 1.1) * WORD_H }],
                    transitionProperty: ['opacity', 'transform'],
                    transitionDuration: [500, 700],
                    transitionTimingFunction: ['ease', EZ.ez],
                  },
                ]}>
                {l}
              </Animated.Text>
            );
          })}
        </Rise>

        <Rise on={on} delay={600} dy={24} style={{ marginTop: 28 }}>
          <Press
            onPress={start}
            scale={0.98}
            haptic="medium"
            accessibilityRole="button"
            accessibilityLabel={tr(lang, 'wStart')}
            style={{
              height: 62,
              paddingLeft: 24,
              paddingRight: 8,
              borderRadius: 31,
              backgroundColor: '#FFFFFF',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              overflow: 'hidden',
            }}>
            <Shine />
            <T w="b7" s={17} color="#000000">
              {tr(lang, 'wStart')}
            </T>
            <View
              style={{
                width: 46,
                height: 46,
                borderRadius: 23,
                backgroundColor: '#000000',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Icon name="arrow_forward" size={22} color={c.accent} />
            </View>
          </Press>
        </Rise>

        <Rise on={on} delay={660} dy={24} style={{ marginTop: 10 }}>
          <Press
            onPress={start}
            scale={0.98}
            accessibilityRole="button"
            accessibilityLabel="I already have an account"
            style={{ height: 46, alignItems: 'center', justifyContent: 'center' }}>
            <T w="b6" s={15} color="#FFFFFF">
              I already have an account
            </T>
          </Press>
        </Rise>

        <Rise on={on} delay={720} dy={24} style={{ marginTop: 6 }}>
          <T w="b5" s={11.5} lh={1.5} center color="rgba(255,255,255,0.45)">
            By continuing you agree to the Terms and Privacy Notice
          </T>
        </Rise>
      </View>
    </AuthFrame>
  );
}

/** k-float: gentle 8pt drift of the glass cards. */
function Float({ duration, delay = 0, children }: { duration: number; delay?: number; children: ReactNode }) {
  return (
    <Animated.View
      style={{
        animationName: kFloat,
        animationDuration: duration,
        animationDelay: delay,
        animationTimingFunction: 'ease-in-out',
        animationIterationCount: 'infinite',
      }}>
      {children}
    </Animated.View>
  );
}
