import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { type CSSAnimationKeyframes, type CSSKeyframesRule } from 'react-native-reanimated';

import { EZ, kBlink, kPulse, kUp, kUp22, kUp28 } from './keyframes';

// NOTE: Reanimated components are intentionally NOT registered with NativeWind's cssInterop.
// The interop flattens style arrays, which makes Reanimated drop static styles whenever a
// `useAnimatedStyle` result is in the array. Style Animated.* components with `style` only;
// put `className` on a plain View inside or around them.

export * from './keyframes';

type Keyframes = CSSKeyframesRule | CSSAnimationKeyframes;

/**
 * Rise-in on mount — the design's `animation: k-up 520ms var(--ez) <delay> both`.
 * `dy` picks the travel distance (18 default, 22 sheets, 28 stack screens).
 */
export function FadeUp({
  children,
  delay = 0,
  duration = 520,
  dy = 18,
  style,
}: {
  children?: ReactNode;
  delay?: number;
  duration?: number;
  dy?: 18 | 22 | 28;
  style?: StyleProp<ViewStyle>;
}) {
  const name: Keyframes = dy === 28 ? kUp28 : dy === 22 ? kUp22 : kUp;
  return (
    <Animated.View
      style={[
        style,
        {
          animationName: name,
          animationDuration: duration,
          animationDelay: delay,
          animationTimingFunction: EZ.ez,
          animationFillMode: 'both',
        },
      ]}>
      {children}
    </Animated.View>
  );
}

/**
 * Expanding ring (k-pulse) positioned absolutely over its parent.
 * Size/colour come from `style` (e.g. `{ width: 22, height: 22, borderRadius: 11, backgroundColor }`).
 */
export function PulseRing({
  duration = 2400,
  delay = 0,
  style,
}: {
  duration?: number;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute' },
        style,
        {
          animationName: kPulse,
          animationDuration: duration,
          animationDelay: delay,
          animationIterationCount: 'infinite',
          animationTimingFunction: 'ease-out',
          animationFillMode: 'backwards',
        },
      ]}
    />
  );
}

/** Three blinking dots (typing indicator). */
export function TypingDots({ color }: { color: string }) {
  return (
    <>
      {[0, 200, 400].map((d) => (
        <Animated.View
          key={d}
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: color,
            animationName: kBlink,
            animationDuration: 1000,
            animationDelay: d,
            animationIterationCount: 'infinite',
          }}
        />
      ))}
    </>
  );
}
