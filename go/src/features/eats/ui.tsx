import { Image } from 'expo-image';
import { eatsOn } from '@/services/eatsApi';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { GLYPHS } from '@/components/ui/icon-glyphs';
import { font, T, type FontW } from '@/components/ui/text';
import { money } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';

/** `#RRGGBB` (or `rgba()`/named colour) → same colour at `alpha`. Used for `color-mix(… x%, transparent)`. */
export function withAlpha(color: string, alpha: number) {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (m) {
    const n = parseInt(m[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }
  const r = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(color);
  if (r) return `rgba(${r[1]},${r[2]},${r[3]},${alpha})`;
  return color;
}

/** `true` one frame after mount — lets CSS transitions play an entrance (the prototype's `cop`/`ctf`). */
export function useMounted() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return on;
}

/**
 * Whether `tab` is the selected tab of the surrounding tab navigator. Unlike `useIsFocused`, a stack
 * screen pushed on top (restaurant, cart…) does not make it false — exactly like the prototype, whose
 * tab content only re-plays its entrance when you switch tabs.
 */
export function useTabActive(tab: string) {
  const navigation = useNavigation();
  const [active, setActive] = useState(false);
  useEffect(() => {
    const read = () => {
      const st = navigation.getState();
      return !!st && st.routes[st.index]?.name === tab;
    };
    let raf = 0;
    const apply = () => {
      cancelAnimationFrame(raf);
      const now = read();
      if (now) raf = requestAnimationFrame(() => setActive(true));
      else setActive(false);
    };
    apply();
    const unsub = navigation.addListener('state', apply);
    return () => {
      cancelAnimationFrame(raf);
      unsub();
    };
  }, [navigation, tab]);
  return active;
}

/**
 * Entrance driven by CSS transitions — `opacity <op>ms <delay>, transform <tf>ms var(--ez) <delay>` with
 * a `translateY(dy)` start. Plays on mount, or follows `active` when given (tab content).
 */
export function Enter({
  children,
  delay = 0,
  dy = 28,
  op = 420,
  tf = 620,
  active,
  style,
}: {
  children?: ReactNode;
  delay?: number;
  dy?: number;
  op?: number;
  tf?: number;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const mounted = useMounted();
  const on = active ?? mounted;
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: on ? 1 : 0,
          transform: [{ translateY: on ? 0 : dy }],
          transitionProperty: ['opacity', 'transform'],
          transitionDuration: [op, tf],
          transitionDelay: [delay, delay],
          transitionTimingFunction: ['ease', EZ.ez],
        },
      ]}>
      {children}
    </Animated.View>
  );
}

/**
 * Dish/restaurant picture, or the design's no-image fallback: `linear-gradient(135deg, --surface-2, --surface-3)`
 * with the restaurant's logo glyph at weight 300 in `--text-3`.
 */
export function Thumb({
  img,
  logo,
  width,
  height,
  radius,
  iconSize,
  style,
}: {
  img: string;
  logo: IconName;
  width: number | `${number}%`;
  height: number;
  radius: number;
  iconSize: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  return (
    <View style={[{ width, height, borderRadius: radius, overflow: 'hidden', backgroundColor: c.surface2 }, style]}>
      {img ? (
        <Image source={{ uri: img }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" transition={200} />
      ) : (
        <LinearGradient
          colors={[c.surface2, c.surface3]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={logo} size={iconSize} weight={300} color={c.text3} />
        </LinearGradient>
      )}
    </View>
  );
}

/** The round add / quantity bubble on menu items (34pt, --bg, soft shadow). */
export function AddBubble({ qty, style }: { qty: number; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          right: 8,
          bottom: 8,
          minWidth: 34,
          height: 34,
          paddingHorizontal: 6,
          borderRadius: 17,
          backgroundColor: c.bg,
          boxShadow: '0px 3px 10px rgba(0,0,0,0.22)',
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}>
      {qty > 0 ? (
        <T w="b7" s={13.5}>
          {String(qty)}
        </T>
      ) : (
        <Icon name="add" size={20} />
      )}
    </View>
  );
}

/** Material Symbols glyph whose colour animates (`transition: color <ms>`). */
export function AnimatedGlyph({
  name,
  size,
  color,
  duration = 400,
  fill,
  bold,
}: {
  name: IconName;
  size: number;
  color: string;
  duration?: number;
  fill?: boolean;
  /** `font-weight: 700` glyph. */
  bold?: boolean;
}) {
  return (
    <Animated.Text
      accessible={false}
      allowFontScaling={false}
      style={{
        fontFamily: fill ? 'MilliySymbolsFill' : bold ? 'MilliySymbolsBold' : 'MilliySymbols',
        fontSize: size,
        lineHeight: size,
        width: size,
        height: size,
        textAlign: 'center',
        includeFontPadding: false,
        color,
        transitionProperty: 'color',
        transitionDuration: duration,
      }}>
      {String.fromCodePoint(GLYPHS[name])}
    </Animated.Text>
  );
}

/** Text whose colour animates (`transition: color <ms>`). */
export function AnimatedLabel({
  children,
  w,
  s,
  color,
  duration = 400,
  style,
}: {
  children: ReactNode;
  w: FontW;
  s: number;
  color: string;
  duration?: number;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <Animated.Text
      maxFontSizeMultiplier={1.3}
      style={[font(w, s), { includeFontPadding: false, color, transitionProperty: 'color', transitionDuration: duration }, style]}>
      {children}
    </Animated.Text>
  );
}

/** Horizontal dashed hairline (`border-top: 1px dashed`), which RN can't draw on a single edge. */
export function DashedRule({ color, style }: { color: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ height: 1, overflow: 'hidden' }, style]}>
      <View style={{ height: 3, marginHorizontal: -1, borderWidth: 1, borderColor: color, borderStyle: 'dashed' }} />
    </View>
  );
}

/** "$$" price level. */
export const priceLevel = (n: number) => '$'.repeat(n);

/** Delivery fee label: "$0 delivery" / "$1.49 delivery". */
export const feeLabel = (fee: number) => (fee ? money(fee) + ' delivery' : eatsOn ? 'Free delivery' : '$0 delivery');
/** The stars of a restaurant: with the server one that nobody has reviewed yet is "New", not 0.0. */
export const ratingText = (r: { rating: number; reviews: number }) => (eatsOn && !r.reviews ? 'New' : r.rating.toFixed(1));
/** The share that liked it, from the average stars (the demo made one up). */
export const likedText = (r: { rating: number; reviews: number }) => (eatsOn ? (r.reviews ? Math.round((r.rating / 5) * 100) + '% liked' : 'New') : 88 + (r.reviews % 9) + '% liked');
/** What the second tile of the restaurant page says: the smallest order. */
export const minOrderText = (r: { minOrder?: number }) => (eatsOn ? (r.minOrder ? 'min order ' + money(r.minOrder) : 'no minimum') : 'over $10');
