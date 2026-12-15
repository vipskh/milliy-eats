import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  TextInput,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  type SharedValue,
  Easing,
  interpolate,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  makeMutable,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon, type IconName } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useLayout } from '@/hooks/useLayout';
import { closeSheet } from '@/store/ui';
import { EASE } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { FadeUp } from '../motion';

const SHEET_EASE = Easing.bezier(...EASE.sheet);

/**
 * The keyboard goes with a dragged sheet. Android lowers its keyboard at its own pace (an app cannot make it faster), so it starts
 * going at the finger's first move, not when the sheet is let go; the field it was typing into is remembered and focused again if the
 * sheet springs back up. Let go to close with the keyboard (still) up: the sheet goes down a little with the keyboard as it closes
 * (~0.25 s), then the sheet closes; without a keyboard, Milliy's own close.
 */
let typedIn: { focus: () => void } | null = null;
function keyboardDown() {
  const field = TextInput.State.currentlyFocusedInput() as unknown as { focus: () => void } | null;
  typedIn = Keyboard.isVisible() && field ? field : null;
  if (typedIn) Keyboard.dismiss();
}
function closeWithKeyboard(drag: SharedValue<number>) {
  const up = typedIn != null || Keyboard.isVisible();
  typedIn = null;
  if (!up) return closeSheet();
  Keyboard.dismiss();
  drag.value = withTiming(drag.value + 120, { duration: 250, easing: Easing.out(Easing.quad) }, (done) => {
    if (done) scheduleOnRN(closeSheet);
  });
}
function keyboardBack() {
  const field = typedIn;
  typedIn = null;
  field?.focus();
}

/** Builds a drag-to-dismiss pan for the current sheet (one instance per GestureDetector). */
function makeDragPan(drag: SharedValue<number>) {
  // once per touch: the first move (a plain tap leaves the keyboard alone)
  const moved = makeMutable(false);
  return Gesture.Pan()
    .activeOffsetY(8)
    .failOffsetX([-24, 24])
    .onTouchesDown(() => {
      moved.value = false;
    })
    .onTouchesMove(() => {
      if (moved.value) return;
      moved.value = true;
      scheduleOnRN(keyboardDown);
    })
    .onUpdate((e) => {
      drag.value = Math.max(0, e.translationY) + Math.min(0, e.translationY) * 0.15;
    })
    .onEnd((e) => {
      if (e.translationY > 110 || e.velocityY > 900) {
        scheduleOnRN(closeWithKeyboard, drag);
      } else {
        drag.value = withSpring(0, { damping: 20, stiffness: 240 });
        scheduleOnRN(keyboardBack);
      }
    });
}

const SheetDrag = createContext<SharedValue<number> | null>(null);

/**
 * Makes its child a drag handle for the enclosing sheet. The pan only activates after 8pt of
 * vertical movement, so taps on buttons inside (e.g. the close button) keep working.
 */
export function SheetDragArea({ children }: { children: ReactNode }) {
  const drag = useContext(SheetDrag);
  const pan = useMemo(() => (drag ? makeDragPan(drag) : null), [drag]);
  if (!pan) return <>{children}</>;
  return <GestureDetector gesture={pan}>{children}</GestureDetector>;
}

type SheetProps = {
  open: boolean;
  /** Called after the close animation finishes. */
  onExited?: () => void;
  /** Max height as a fraction of the window (design: .90 – .94). */
  maxHeight?: number;
  zIndex?: number;
  radius?: number;
  /** A tall sheet with its own list: it stays where it is when the keyboard comes (it would be lifted out of the screen), and pads its list. */
  stayOnKeyboard?: boolean;
  children: ReactNode;
};

/**
 * Bottom sheet panel from the design: slides up 520ms cubic-bezier(.2,.95,.15,1),
 * radius 32 top corners, big soft shadow, drag handle. Drag down to dismiss.
 * On wide (unfolded Duo) layouts it floats as a centred 520pt card.
 */
export function Sheet({ open, onExited, maxHeight = 0.9, zIndex = 71, radius = 32, stayOnKeyboard, children }: SheetProps) {
  const { c } = useTheme();
  const { height: winH, wide, sheetWidth, width } = useLayout();
  const p = useSharedValue(0);
  const drag = useSharedValue(0);
  const h = useSharedValue(winH);
  // The app is edge-to-edge: saying so keeps the hook from resizing the window (a one-frame jump of the whole screen on Android)
  // every time a sheet opens or closes.
  const kb = useAnimatedKeyboard({ isStatusBarTranslucentAndroid: true, isNavigationBarTranslucentAndroid: true });

  useEffect(() => {
    // Only an opening starts from rest. Closing keeps the drag offset, so a sheet let go of low on the screen carries on down from
    // where it is (resetting it here made the sheet jump back up, then slide down, whenever it was closed by a slow drag).
    if (open) drag.value = 0;
    p.value = withTiming(open ? 1 : 0, { duration: 520, easing: SHEET_EASE }, (done) => {
      if (done && !open && onExited) scheduleOnRN(onExited);
    });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pan = useMemo(() => makeDragPan(drag), [drag]);

  const panel = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(p.value, [0, 1], [h.value * 1.1 + 40, 0]) + drag.value - (stayOnKeyboard ? 0 : kb.height.value) },
    ],
  }));

  return (
    <Animated.View
      pointerEvents={open ? 'box-none' : 'none'}
      onLayout={(e) => (h.value = e.nativeEvent.layout.height)}
      style={[
        {
          position: 'absolute',
          zIndex,
          maxHeight: wide ? winH - 70 : winH * maxHeight,
          backgroundColor: c.bg,
          overflow: 'hidden',
          boxShadow: '0px -24px 70px rgba(0,0,0,0.3)',
        },
        wide
          ? { bottom: 14, left: (width - sheetWidth) / 2, width: sheetWidth, borderRadius: 30 }
          : { bottom: 0, left: 0, right: 0, borderTopLeftRadius: radius, borderTopRightRadius: radius },
        panel,
      ]}
    >
      {/* Thin grab strip over the handle zone only (above any header buttons). Headers add their own drag area. */}
      <GestureDetector gesture={pan}>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 24, zIndex: 2 }} />
      </GestureDetector>
      <SheetDrag.Provider value={drag}>{children}</SheetDrag.Provider>
    </Animated.View>
  );
}

/** Grab handle: 40×5, radius 3, --line-strong. */
export function SheetHandle() {
  const { c } = useTheme();
  return (
    <View
      style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.lineStrong }}
    />
  );
}

/**
 * Standard sheet header: handle, 48px icon tile, title (800 22px Archivo), subtitle, close button.
 */
export function SheetHeader({
  icon,
  iconFill = true,
  tone = 'accent',
  title,
  sub,
  right,
  close = true,
  children,
}: {
  icon?: IconName;
  iconFill?: boolean;
  tone?: 'accent' | 'surface';
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  close?: boolean;
  children?: ReactNode;
}) {
  const { c } = useTheme();
  return (
    <SheetDragArea>
      <View style={{ paddingTop: 10, paddingHorizontal: 20, paddingBottom: 14, gap: 14 }}>
        <SheetHandle />
        <FadeUp
          dy={22}
          delay={40}
          duration={600}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}
        >
          {icon ? (
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                backgroundColor: tone === 'accent' ? c.accent : c.surface2,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name={icon} size={25} fill={iconFill} color={tone === 'accent' ? c.accentInk : c.text1} />
            </View>
          ) : null}
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            {typeof title === 'string' ? (
              <T w="d8" s={22} lh={1.05} ls={-0.02}>
                {title}
              </T>
            ) : (
              title
            )}
            {sub ? (
              typeof sub === 'string' ? (
                <T w="b5" s={13} lh={1.35} className="text-text-3">
                  {sub}
                </T>
              ) : (
                sub
              )
            ) : null}
          </View>
          {right}
          {close ? (
            <IconButton icon="close" label="Close" size={40} iconSize={20} onPress={closeSheet} />
          ) : null}
        </FadeUp>
        {children}
      </View>
    </SheetDragArea>
  );
}

/** Scrollable sheet body: `padding:0 20px 18px; gap:12px`. Shrinks to content up to the sheet's max height. */
export function SheetBody({
  children,
  style,
  ...rest
}: { children: ReactNode; style?: StyleProp<ViewStyle> } & Omit<ScrollViewProps, 'contentContainerStyle'>) {
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0, flexShrink: 1 }}
      contentContainerStyle={[{ paddingHorizontal: 20, paddingBottom: 18, gap: 12 }, style]}
      {...rest}
    >
      {children}
    </ScrollView>
  );
}

/** Sheet footer: `padding:12px 20px 30px; border-top:1px solid var(--line)`. */
export function SheetFooter({
  children,
  style,
  row,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  row?: boolean;
}) {
  const { c } = useTheme();
  const { insets, wide } = useLayout();
  return (
    <View
      style={[
        {
          paddingTop: 12,
          paddingHorizontal: 20,
          paddingBottom: wide ? 18 : Math.max(insets.bottom, 18),
          borderTopWidth: 1,
          borderTopColor: c.line,
          backgroundColor: c.bg,
          gap: 8,
          flexDirection: row ? 'row' : 'column',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Staggered entrance for sheet content (`shIn` in the prototype). */
export function SheetIn({
  delay,
  children,
  style,
}: {
  delay: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <FadeUp dy={22} delay={delay} duration={600} style={style}>
      {children}
    </FadeUp>
  );
}

/** Full-screen dimmer behind sheets. */
export function Scrim({
  visible,
  onPress,
  zIndex = 70,
}: {
  visible: boolean;
  onPress: () => void;
  zIndex?: number;
}) {
  const { c } = useTheme();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  if (!mounted) return null;
  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex,
        backgroundColor: c.scrim,
        opacity: visible ? 1 : 0,
        transitionProperty: 'opacity',
        transitionDuration: 300,
      }}
      onCSSTransitionEnd={() => !visible && setMounted(false)}
    >
      <Pressable accessibilityLabel="Close" style={{ flex: 1 }} onPress={onPress} />
    </Animated.View>
  );
}
