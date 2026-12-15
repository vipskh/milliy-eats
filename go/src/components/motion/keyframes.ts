import { css, cubicBezier } from 'react-native-reanimated';

import { EASE } from '@/theme/tokens';

/**
 * The design's CSS @keyframes, ported to Reanimated 4 CSS animations.
 * Use as `style={{ animationName: kPulse, animationDuration: '2.2s', animationIterationCount: 'infinite' }}`
 * on any `Animated.*` component.
 */

const cb = (p: readonly [number, number, number, number]) => cubicBezier(p[0], p[1], p[2], p[3]);

/** Easing curves from the design as Reanimated CSS timing functions. */
export const EZ = {
  ez: cb(EASE.ez),
  sheet: cb(EASE.sheet),
  camera: cb(EASE.camera),
  spring: cb(EASE.spring),
  pop: cb(EASE.pop),
  pill: cb(EASE.pill),
  bounce: cb(EASE.bounce),
  /** k-slide indeterminate progress. */
  slide: cubicBezier(0.6, 0, 0.4, 1),
  /** Splash letter exit. */
  exit: cubicBezier(0.7, 0, 0.3, 1),
  /** Splash wipe. */
  wipe: cubicBezier(0.7, 0, 0.2, 1),
  /** Splash car drive. */
  drive: cubicBezier(0.42, 0, 0.62, 1),
  /** Payment processing card pop. */
  card: cubicBezier(0.34, 1.4, 0.64, 1),
};

/** k-pulse: expanding, fading ring. */
export const kPulse = css.keyframes({
  from: { transform: [{ scale: 1 }], opacity: 0.55 },
  to: { transform: [{ scale: 3.4 }], opacity: 0 },
});

/** k-spin */
export const kSpin = css.keyframes({
  from: { transform: [{ rotate: '0deg' }] },
  to: { transform: [{ rotate: '360deg' }] },
});

/** k-bob: pin bobbing. */
export const kBob = css.keyframes({
  '0%': { transform: [{ translateY: 0 }] },
  '50%': { transform: [{ translateY: -7 }] },
  '100%': { transform: [{ translateY: 0 }] },
});

/** k-blink: typing dots / live dot. */
export const kBlink = css.keyframes({
  '0%': { opacity: 0.25 },
  '50%': { opacity: 1 },
  '100%': { opacity: 0.25 },
});

/** k-idle: idling engine wobble. */
export const kIdle = css.keyframes({
  '0%': { transform: [{ translateY: 0 }] },
  '50%': { transform: [{ translateY: -1.5 }] },
  '100%': { transform: [{ translateY: 0 }] },
});

/** k-pop: scale in from nothing. */
export const kPop = css.keyframes({
  from: { transform: [{ scale: 0 }] },
  to: { transform: [{ scale: 1 }] },
});

/** k-float: glass cards drifting. */
export const kFloat = css.keyframes({
  '0%': { transform: [{ translateY: 0 }] },
  '50%': { transform: [{ translateY: -8 }] },
  '100%': { transform: [{ translateY: 0 }] },
});

/** k-caret: blinking text caret (use with steps(1)). */
export const kCaret = css.keyframes({
  '0%': { opacity: 1 },
  '50%': { opacity: 0 },
  '100%': { opacity: 1 },
});

/** k-up: the house "rise in" (18px). */
export const kUp = css.keyframes({
  from: { opacity: 0, transform: [{ translateY: 18 }] },
  to: { opacity: 1, transform: [{ translateY: 0 }] },
});

/** k-up's way out: up and gone (a price that was just replaced rolls away above the new one). */
export const kOutUp = css.keyframes({
  from: { opacity: 1, transform: [{ translateY: 0 }] },
  to: { opacity: 0, transform: [{ translateY: -18 }] },
});

/** k-up variant used inside sheets (22px). */
export const kUp22 = css.keyframes({
  from: { opacity: 0, transform: [{ translateY: 22 }] },
  to: { opacity: 1, transform: [{ translateY: 0 }] },
});

/** k-up variant used for stack-screen content (28px). */
export const kUp28 = css.keyframes({
  from: { opacity: 0, transform: [{ translateY: 28 }] },
  to: { opacity: 1, transform: [{ translateY: 0 }] },
});

/** Simple fade in. */
export const kFade = css.keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});
