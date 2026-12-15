import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { toPathD, type Pt } from '@/lib/geo';
import { useTheme } from '@/theme/ThemeProvider';
import { CarShadow, TopCar } from './art';

/** The welcome hero is drawn on the design's 390×844 frame and scaled to cover the screen. */
const FW = 390;
const FH = 844;

/** Highlighted route (`M-30 430 L90 430 L90 300 L230 300 L230 196 L430 196`). */
const ROUTE: readonly Pt[] = [
  [-30, 430],
  [90, 430],
  [90, 300],
  [230, 300],
  [230, 196],
  [430, 196],
];
const ROUTE_D = toPathD(ROUTE);
const DASH = 820;

const GRID_MAJOR =
  'M0 120H390M0 300H390M0 430H390M0 570H390M30 0V844M90 0V844M160 0V844M230 0V844M300 0V844M360 0V844';
const GRID_MINOR = 'M0 196H390M0 250H390M0 365H390M0 500H390';
const GRID_DIAG = 'M-40 660 L420 150';

/** Car sprite on the route (36×20). */
const CAR_W = 36;
const CAR_H = 20;

const APath = Animated.createAnimatedComponent(Path);

/**
 * Worklet copy of `along()` from `@/lib/geo`: position + heading (0° = north, clockwise)
 * at fraction `t` of a polyline.
 */
function alongW(pts: readonly Pt[], t: number) {
  'worklet';
  let tot = 0;
  for (let i = 1; i < pts.length; i++)
    tot += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  let d = Math.max(0, Math.min(1, t)) * tot;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= l || i === pts.length - 1) {
      const f = l ? Math.min(1, d / l) : 0;
      return {
        x: a[0] + (b[0] - a[0]) * f,
        y: a[1] + (b[1] - a[1]) * f,
        a: (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI,
      };
    }
    d -= l;
  }
  const last = pts[pts.length - 1];
  return { x: last[0], y: last[1], a: 90 };
}

/**
 * Welcome background: accent glow, dark street grid, the accent route that draws itself
 * (k-draw 820 → 0 over 1.8s, .35s delay) with a soft glow, start ring + end square, and a
 * small car that follows the route forever (9s linear loop from 1.4s).
 * `on` mirrors the prototype's `wel.on`: the route and car mount with it, the layers fade.
 */
export function WelcomeMap({ on, w, h }: { on: boolean; w: number; h: number }) {
  const { c } = useTheme();
  // `xMidYMid slice` of the 390×844 frame onto the canvas.
  const s = Math.max(w / FW, h / FH);
  const ox = (w - FW * s) / 2;
  const oy = (h - FH * s) / 2;
  return (
    <>
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: ox - 90 * s,
          top: oy + 110 * s,
          width: 460 * s,
          height: 460 * s,
          opacity: on ? 1 : 0,
          transitionProperty: 'opacity',
          transitionDuration: 1400,
        }}>
        <Svg width="100%" height="100%" viewBox="0 0 460 460">
          <Defs>
            <RadialGradient id="kWelGlow" cx={230} cy={230} r={230} gradientUnits="userSpaceOnUse">
              <Stop offset={0} stopColor={c.accent} stopOpacity={0.2} />
              <Stop offset={1} stopColor={c.accent} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={230} cy={230} r={230} fill="url(#kWelGlow)" />
        </Svg>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { opacity: on ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 1200 },
        ]}>
        <Svg width={w} height={h} viewBox={`0 0 ${FW} ${FH}`} preserveAspectRatio="xMidYMid slice">
          <Path d={GRID_MAJOR} stroke="#151515" strokeWidth={11} strokeLinecap="square" fill="none" />
          <Path d={GRID_MINOR} stroke="#101010" strokeWidth={5} strokeLinecap="square" fill="none" />
          <Path d={GRID_DIAG} stroke="#171717" strokeWidth={13} strokeLinecap="square" fill="none" />
          {on ? <RouteDraw accent={c.accent} /> : null}
          <Circle cx={90} cy={430} r={7} fill="#000000" stroke={c.accent} strokeWidth={3.5} />
          <Rect x={223} y={189} width={14} height={14} fill="#FFFFFF" />
        </Svg>
      </Animated.View>

      {on ? <RouteCar s={s} ox={ox} oy={oy} accent={c.accent} /> : null}
    </>
  );
}

/** The accent route drawing itself, with a two-layer glow standing in for `drop-shadow(0 0 6px)`. */
function RouteDraw({ accent }: { accent: string }) {
  const off = useSharedValue(DASH);
  useEffect(() => {
    off.set(withDelay(350, withTiming(0, { duration: 1800, easing: Easing.bezier(0.6, 0, 0.2, 1) })));
    return () => cancelAnimation(off);
  }, [off]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: off.get() }));
  return (
    <>
      <APath
        d={ROUTE_D}
        fill="none"
        stroke={accent}
        strokeOpacity={0.12}
        strokeWidth={16}
        strokeLinejoin="round"
        strokeDasharray={[DASH, DASH]}
        animatedProps={props}
      />
      <APath
        d={ROUTE_D}
        fill="none"
        stroke={accent}
        strokeOpacity={0.28}
        strokeWidth={9}
        strokeLinejoin="round"
        strokeDasharray={[DASH, DASH]}
        animatedProps={props}
      />
      <APath
        d={ROUTE_D}
        fill="none"
        stroke={accent}
        strokeWidth={4}
        strokeLinejoin="round"
        strokeDasharray={[DASH, DASH]}
        animatedProps={props}
      />
    </>
  );
}

/** Car following the route (`offset-path` + `offset-rotate: auto`, `k-route 9s linear 1.4s infinite`). */
function RouteCar({ s, ox, oy, accent }: { s: number; ox: number; oy: number; accent: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(1400, withRepeat(withTiming(1, { duration: 9000, easing: Easing.linear }), -1, false)));
    return () => cancelAnimation(t);
  }, [t]);
  const style = useAnimatedStyle(() => {
    const p = alongW(ROUTE, t.get());
    return {
      transform: [
        { translateX: ox + p.x * s - CAR_W / 2 },
        { translateY: oy + p.y * s - CAR_H / 2 },
        // The sprite's nose points east; `a` is measured from north.
        { rotate: `${p.a - 90}deg` },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: 0, top: 0, width: CAR_W, height: CAR_H }, style]}>
      <View style={StyleSheet.absoluteFill}>
        <CarShadow width={CAR_W} height={CAR_H} shadow="0px 3px 6px rgba(0,0,0,0.6)" />
        <TopCar width={CAR_W} height={CAR_H} accent={accent} />
      </View>
    </Animated.View>
  );
}
