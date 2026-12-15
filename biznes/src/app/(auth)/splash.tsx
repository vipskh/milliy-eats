import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Defs, Line, LinearGradient as SvgGradient, Polygon, Stop } from 'react-native-svg';

import { EZ, kIdle } from '@/components/motion';
import { font } from '@/components/ui/text';
import { CarShadow, TopCar } from '@/features/auth/art';
import { AuthFrame, useAuthSize } from '@/features/auth/frame';
import { useTheme } from '@/theme/ThemeProvider';

/** Splash stages (`runSplash`): [time ms, stage]. Welcome follows at 3650ms. */
const STAGES: [number, number][] = [
  [120, 1],
  [650, 2],
  [1300, 3],
  [2900, 4],
];
const TO_WELCOME = 3650;

const LETTERS = 'Milliy'.split('');
const LETTER = 76;
const DRIVE = 3100;
const SPEED_LINES: [number, number][] = [
  [12, 56],
  [22, 80],
  [32, 44],
];

/**
 * Animated splash: "Milliy" rises letter by letter while a white car drives across a dashed
 * road, laying an accent line behind it with its headlight beam on; the tagline shows, the
 * letters exit upward and an accent wipe covers the screen before Welcome slides in.
 */
export default function SplashScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const { w, h, insets } = useAuthSize();
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const timers = STAGES.map(([t, n]) => setTimeout(() => setStage(n), t));
    timers.push(setTimeout(() => router.replace('/welcome'), TO_WELCOME));
    return () => timers.forEach(clearTimeout);
  }, [router]);

  // Horizontal positions are designed on a 390pt frame; vertical ones around the centre.
  const k = w / 390;
  const lettersTop = h / 2 - 122;
  const roadTop = h / 2 + 8;
  const driving = stage >= 1;

  return (
    <AuthFrame dark>
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: lettersTop,
          flexDirection: 'row',
          justifyContent: 'center',
        }}>
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel="Milliy"
          style={{
            flexDirection: 'row',
            overflow: 'hidden',
            paddingTop: 4,
            paddingHorizontal: 2,
            paddingBottom: 8,
          }}>
          {LETTERS.map((ch, i) => (
            <Animated.Text
              key={i}
              allowFontScaling={false}
              style={[
                font('d8', LETTER),
                {
                  color: '#FFFFFF',
                  lineHeight: LETTER,
                  includeFontPadding: false,
                  // letter-spacing: -.05em on each letter span
                  marginRight: -0.05 * LETTER,
                  opacity: stage < 2 ? 0 : 1,
                  transform: [{ translateY: stage < 2 ? 1.1 * LETTER : stage < 4 ? 0 : -1.15 * LETTER }],
                },
                stage < 4
                  ? {
                      transitionProperty: ['transform', 'opacity'],
                      transitionDuration: [720, 400],
                      transitionDelay: [i * 70, i * 70],
                      transitionTimingFunction: [EZ.ez, 'ease'],
                    }
                  : {
                      transitionProperty: 'transform',
                      transitionDuration: 420,
                      transitionDelay: i * 35,
                      transitionTimingFunction: EZ.exit,
                    },
              ]}>
              {ch}
            </Animated.Text>
          ))}
        </View>
      </View>

      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, right: 0, top: roadTop, height: 60 }}>
        <Svg width={w} height={2} style={{ position: 'absolute', left: 0, top: 29 }}>
          <Line
            x1={0}
            y1={1}
            x2={w}
            y2={1}
            stroke="rgba(255,255,255,0.14)"
            strokeWidth={2}
            strokeDasharray={[14, 12]}
          />
        </Svg>
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            top: 29,
            width: w,
            height: 2,
            backgroundColor: c.accent,
            transformOrigin: 'left center',
            transform: [{ scaleX: driving ? 1.5 : 0 }],
            transitionProperty: 'transform',
            transitionDuration: DRIVE,
            transitionTimingFunction: EZ.drive,
          }}
        />
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            top: 7,
            width: 90,
            height: 46,
            transform: [{ translateX: (driving ? 540 : -120) * k }],
            transitionProperty: 'transform',
            transitionDuration: DRIVE,
            transitionTimingFunction: EZ.drive,
          }}>
          {/* Headlight beam: accent → transparent, clipped to a wedge. */}
          <Animated.View
            style={{
              position: 'absolute',
              left: 84,
              top: -12,
              width: 150,
              height: 70,
              opacity: driving ? 1 : 0,
              transitionProperty: 'opacity',
              transitionDuration: 400,
            }}>
            <Svg width={150} height={70}>
              <Defs>
                <SvgGradient id="kBeam" x1={0} y1={0} x2={1} y2={0}>
                  <Stop offset={0} stopColor={c.accent} stopOpacity={0.42} />
                  <Stop offset={1} stopColor={c.accent} stopOpacity={0} />
                </SvgGradient>
              </Defs>
              <Polygon points="0,29.4 150,0 150,70 0,40.6" fill="url(#kBeam)" />
            </Svg>
          </Animated.View>
          {SPEED_LINES.map(([top, width]) => (
            <Animated.View
              key={top}
              style={{
                position: 'absolute',
                right: 96,
                top,
                width,
                height: 2,
                borderRadius: 1,
                overflow: 'hidden',
                opacity: driving ? 1 : 0,
                transitionProperty: 'opacity',
                transitionDuration: 250,
              }}>
              <LinearGradient
                colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.55)']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          ))}
          <Animated.View
            style={{
              width: 90,
              height: 46,
              animationName: kIdle,
              animationDuration: 1100,
              animationTimingFunction: 'ease-in-out',
              animationIterationCount: 'infinite',
            }}>
            <CarShadow width={90} height={46} shadow="0px 6px 10px rgba(0,0,0,0.6)" />
            <TopCar width={90} height={46} accent={c.accent} detail />
          </Animated.View>
        </Animated.View>
      </View>

      <Animated.Text
        style={[
          font('b6', 12),
          {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: Math.max(insets.bottom, 20) + 30,
            textAlign: 'center',
            letterSpacing: 0.24 * 12,
            textTransform: 'uppercase',
            color: 'rgba(255,255,255,0.62)',
            includeFontPadding: false,
            opacity: stage === 3 ? 1 : 0,
            transform: [{ translateY: stage === 3 ? 0 : 10 }],
            transitionProperty: ['opacity', 'transform'],
            transitionDuration: [500, 600],
            transitionTimingFunction: ['ease', EZ.ez],
          },
        ]}>
        Move the way you want
      </Animated.Text>

      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: c.accent,
            transformOrigin: 'left center',
            transform: [{ scaleX: stage >= 4 ? 1 : 0 }],
            transitionProperty: 'transform',
            transitionDuration: 720,
            transitionDelay: 120,
            transitionTimingFunction: EZ.wipe,
          },
        ]}
      />
    </AuthFrame>
  );
}
