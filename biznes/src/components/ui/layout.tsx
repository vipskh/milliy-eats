import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useLayout } from '@/hooks/useLayout';
import { useTheme } from '@/theme/ThemeProvider';
import { FadeUp } from '../motion';
import { IconButton } from './press';
import { T } from './text';

/** Top padding that clears the status bar / Dynamic Island (design: 56px on a 390×844 frame). */
export function useTopPad(extra = 4) {
  const { insets } = useLayout();
  return Math.max(insets.top, 24) + extra;
}

/** Bottom padding for sticky footers (design: 32px, i.e. the home-indicator zone). */
export function useBottomPad(min = 16) {
  const { insets } = useLayout();
  return Math.max(insets.bottom, min);
}

/**
 * Pushed-screen header: back button, centred title (700 17px Archivo), optional right slot.
 */
export function ScreenHeader({
  title,
  right,
  onBack,
  border,
  bg,
  style,
  backVariant = 'surface',
  titleSize = 17,
}: {
  title?: string;
  right?: ReactNode;
  onBack?: () => void;
  border?: boolean;
  bg?: string;
  style?: StyleProp<ViewStyle>;
  backVariant?: 'surface' | 'bg';
  titleSize?: number;
}) {
  const router = useRouter();
  const { c } = useTheme();
  const top = useTopPad();
  return (
    <View
      style={[
        {
          paddingTop: top,
          paddingHorizontal: 16,
          paddingBottom: 8,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          backgroundColor: bg,
        },
        border ? { borderBottomWidth: 1, borderBottomColor: c.line } : null,
        style,
      ]}>
      <IconButton icon="arrow_back" label="Back" variant={backVariant} iconSize={22} onPress={onBack ?? (() => router.back())} />
      {title ? (
        <T w="d7" s={titleSize} center numberOfLines={1} style={{ flex: 1 }}>
          {title}
        </T>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      {right ?? <View style={{ width: 44 }} />}
    </View>
  );
}

/** Sticky footer: `padding:12px 20px 32px; border-top:1px solid var(--line)`. */
export function BottomBar({ children, style, border = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; border?: boolean }) {
  const { c } = useTheme();
  const bottom = useBottomPad();
  return (
    <View
      style={[
        { paddingTop: 12, paddingHorizontal: 20, paddingBottom: bottom, gap: 8, backgroundColor: c.bg },
        border ? { borderTopWidth: 1, borderTopColor: c.line } : null,
        style,
      ]}>
      {children}
    </View>
  );
}

type ScreenProps = {
  children: ReactNode;
  /** Fixed header (e.g. <ScreenHeader/>). */
  header?: ReactNode;
  /** Sticky footer (e.g. <BottomBar/>). */
  footer?: ReactNode;
  /** Background token. */
  bg?: 'bg' | 'surface2' | 'black';
  /** Wrap children in a ScrollView (default true). */
  scroll?: boolean;
  /** Content container style for the scroll view. Defaults to the design's `padding: 8px 20px 40px; gap: 14px`. */
  contentStyle?: StyleProp<ViewStyle>;
  /** Play the stack-screen content entrance (opacity + 28px rise, 120ms delay). */
  animate?: boolean;
  /** Status bar text colour. */
  statusBar?: 'auto' | 'light' | 'dark';
  /** Avoid the keyboard (screens with inputs near the bottom). */
  keyboard?: boolean;
  scrollProps?: Omit<ScrollViewProps, 'contentContainerStyle'>;
  /** Absolutely positioned overlays (floating buttons, sticky headers). */
  overlay?: ReactNode;
};

/**
 * Android draws edge to edge, so the window no longer shrinks for the keyboard (adjustResize does nothing): the screen is lifted by the
 * keyboard's height as it moves, the way the ride sheets are (components/sheet/Sheet.tsx useAnimatedKeyboard). The save bar rides on
 * the keyboard, and the scroll view, now shorter, brings the field being typed in into view (Android's ScrollView does that on resize).
 */
function KeyboardLift({ children }: { children: ReactNode }) {
  const kb = useAnimatedKeyboard({ isStatusBarTranslucentAndroid: true, isNavigationBarTranslucentAndroid: true });
  const lift = useAnimatedStyle(() => ({ paddingBottom: kb.height.value }));
  return <Animated.View style={[{ flex: 1 }, lift]}>{children}</Animated.View>;
}

/**
 * Base for every pushed (stack) screen. Handles background, header/footer, scrolling,
 * the content entrance animation, keyboard avoidance and the iPhone Duo wide layout
 * (screen becomes a centred 620pt column over the desk colour).
 */
export function Screen({
  children,
  header,
  footer,
  bg = 'bg',
  scroll = true,
  contentStyle,
  animate = true,
  statusBar = 'auto',
  keyboard,
  scrollProps,
  overlay,
}: ScreenProps) {
  const { c, dark } = useTheme();
  const { wide, stackWidth } = useLayout();
  const bottom = useBottomPad(20);
  const background = bg === 'surface2' ? c.surface2 : bg === 'black' ? '#0B0B0B' : c.bg;

  const content = scroll ? (
    <ScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      {...scrollProps}
      style={[{ flex: 1 }, scrollProps?.style]}
      contentContainerStyle={[
        { paddingTop: 8, paddingHorizontal: 20, paddingBottom: footer ? 24 : bottom + 20, gap: 14 },
        contentStyle,
      ]}>
      {animate ? (
        <FadeUp dy={28} delay={120} duration={560} style={{ gap: (flatten(contentStyle)?.gap as number) ?? 14 }}>
          {children}
        </FadeUp>
      ) : (
        children
      )}
    </ScrollView>
  ) : animate ? (
    <FadeUp dy={28} delay={120} duration={560} style={{ flex: 1 }}>
      {children}
    </FadeUp>
  ) : (
    <View style={{ flex: 1 }}>{children}</View>
  );

  const body = (
    <View style={{ flex: 1, backgroundColor: background }}>
      {header}
      {content}
      {footer}
      {overlay}
    </View>
  );

  const inner = keyboard ? (
    Platform.OS === 'ios' ? (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {body}
      </KeyboardAvoidingView>
    ) : (
      <KeyboardLift>{body}</KeyboardLift>
    )
  ) : (
    body
  );

  const sb = statusBar === 'auto' ? (bg === 'black' ? 'light' : dark ? 'light' : 'dark') : statusBar;

  if (!wide)
    return (
      <View style={{ flex: 1, backgroundColor: background }}>
        <StatusBar style={sb} />
        {inner}
      </View>
    );

  return (
    <View style={{ flex: 1, backgroundColor: c.desk, alignItems: 'center' }}>
      <StatusBar style={sb} />
      <View
        style={{
          flex: 1,
          width: stackWidth,
          backgroundColor: background,
          boxShadow: `0px 0px 0px 1px ${c.line}, 0px 30px 80px rgba(0,0,0,0.18)`,
        }}>
        {inner}
      </View>
    </View>
  );
}

function flatten(s: StyleProp<ViewStyle>): ViewStyle | undefined {
  if (!s) return undefined;
  if (Array.isArray(s)) return Object.assign({}, ...s.map((x) => flatten(x as StyleProp<ViewStyle>)));
  return s as ViewStyle;
}

/** Large page title block: `font:800 32px/1.02; letter-spacing:-.035em` + optional lede. */
export function PageTitle({ title, lede, size = 32 }: { title: string; lede?: string; size?: number }) {
  return (
    <View style={{ gap: 8, paddingTop: 4, paddingHorizontal: 2, paddingBottom: 4 }}>
      <T w="d8" s={size} lh={1.02} ls={-0.035}>
        {title}
      </T>
      {lede ? (
        <T w="b5" s={14.5} lh={1.5} className="text-text-2">
          {lede}
        </T>
      ) : null}
    </View>
  );
}
