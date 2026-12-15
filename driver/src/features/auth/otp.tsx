import { useEffect, type Ref } from 'react';
import { Platform, TextInput, View, type TextInputInstance } from 'react-native';
import Animated, {
  Easing,
  steps,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { EZ, kCaret } from '@/components/motion';
import { font } from '@/components/ui/text';
import { useTheme } from '@/theme/ThemeProvider';
import { mix } from './parts';

export const OTP_LEN = 4;

/**
 * Code boxes (`otpBoxes`): four 80pt boxes as in the design, or six narrower ones for 6-digit
 * provider codes (Firebase). The active box gets a --text-1 border, the accent-soft
 * glow and a blinking caret; digits pop in; everything turns green once complete. A hidden
 * one-time-code `TextInput` covers the boxes so taps focus it and SMS autofill works.
 */
export function OtpBoxes({
  value,
  active,
  onChange,
  inputRef,
  length = OTP_LEN,
  done: doneProp,
}: {
  value: string;
  /** Number of digits (default 4). */
  length?: number;
  /** Show the verified (green) state; defaults to "all digits entered". */
  done?: boolean;
  /** Screen focused (`auth === 'otp'`) — shows the caret on the next box. */
  active: boolean;
  onChange: (v: string) => void;
  inputRef?: Ref<TextInputInstance>;
}) {
  const { c } = useTheme();
  const done = doneProp ?? value.length === length;
  const doneBg = mix(c.ok, c.surface2, 0.12);
  const six = length > 4;
  return (
    <View style={{ flexDirection: 'row', gap: six ? 8 : 12 }}>
      {Array.from({ length }, (_, i) => {
        const d = value[i] ?? '';
        const act = value.length === i && active;
        const bd = done ? c.ok : act ? c.text1 : d ? c.lineStrong : 'rgba(0,0,0,0)';
        return (
          <View key={i} style={{ flex: 1, height: six ? 68 : 80 }}>
            {/* box-shadow: 0 0 0 5px var(--accent-soft) */}
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: -5,
                left: -5,
                right: -5,
                bottom: -5,
                borderRadius: 27,
                backgroundColor: c.accentSoft,
                opacity: act ? 1 : 0,
                transitionProperty: 'opacity',
                transitionDuration: 300,
              }}
            />
            <Animated.View
              style={{
                flex: 1,
                borderRadius: six ? 18 : 22,
                borderWidth: 2,
                borderColor: bd,
                backgroundColor: done ? doneBg : c.surface2,
                alignItems: 'center',
                justifyContent: 'center',
                transitionProperty: ['borderColor', 'backgroundColor'],
                transitionDuration: [250, 300],
              }}
            >
              <Animated.Text
                allowFontScaling={false}
                style={[
                  font('d8', six ? 28 : 34),
                  {
                    color: c.text1,
                    includeFontPadding: false,
                    opacity: d ? 1 : 0,
                    transform: [{ scale: d ? 1 : 0.3 }],
                    transitionProperty: ['transform', 'opacity'],
                    transitionDuration: [420, 200],
                    transitionTimingFunction: [EZ.pop, 'ease'],
                  },
                ]}
              >
                {d}
              </Animated.Text>
              {act ? (
                <Animated.View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    width: 2,
                    height: 32,
                    borderRadius: 1,
                    backgroundColor: c.text1,
                    animationName: kCaret,
                    animationDuration: 1000,
                    animationTimingFunction: steps(1),
                    animationIterationCount: 'infinite',
                  }}
                />
              ) : null}
            </Animated.View>
          </View>
        );
      })}
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, length))}
        keyboardType="number-pad"
        inputMode="numeric"
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === 'ios' ? 'one-time-code' : 'sms-otp'}
        maxLength={length}
        caretHidden
        selectionColor="rgba(0,0,0,0)"
        accessibilityLabel="Verification code"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          opacity: 0.015,
          color: 'rgba(0,0,0,0)',
          fontSize: 16,
        }}
      />
    </View>
  );
}

const RING = 62.83;
const ACircle = Animated.createAnimatedComponent(Circle);

/** Resend countdown ring (r=10, `stroke-dashoffset` stepping linearly each second). */
export function ResendRing({ left, total }: { left: number; total: number }) {
  const { c } = useTheme();
  const target = RING * (1 - left / total);
  const off = useSharedValue(target);
  useEffect(() => {
    off.set(withTiming(target, { duration: 1000, easing: Easing.linear }));
  }, [target, off]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: off.get() }));
  return (
    <View style={{ width: 26, height: 26, transform: [{ rotate: '-90deg' }] }}>
      <Svg width={26} height={26} viewBox="0 0 26 26">
        <Circle cx={13} cy={13} r={10} fill="none" stroke={c.surface3} strokeWidth={3} />
        <ACircle
          cx={13}
          cy={13}
          r={10}
          fill="none"
          stroke={c.text1}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={[RING, RING]}
          animatedProps={props}
        />
      </Svg>
    </View>
  );
}
