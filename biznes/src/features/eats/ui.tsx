import { StatusBar } from 'expo-status-bar';
import type { ReactElement, ReactNode } from 'react';
import { ScrollView, View, type RefreshControlProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { Screen, ScreenHeader, useBottomPad, useTopPad } from '@/components/ui/layout';
import { Press, type Haptic } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { useLayout } from '@/hooks/useLayout';
import { useTabEntrance } from '@/hooks/useTabEntrance';
import { useTheme } from '@/theme/ThemeProvider';

/*
 * The pieces of Milliy's admin console (milliy-app/mobile/src/features/admin/ui.tsx), copied as they are for the restaurant screens:
 * the status pill, the switch, the action button, the section label, and the pages opened from a tab (eyebrow, title, the screen).
 */

/** `color-mix(in oklch, <color> N%, transparent)` -> the colour at N alpha. Accepts `#RRGGBB`, `#RGB` and `rgb()/rgba()` token values. */
export function tint(color: string, a: number) {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (x) => x + x) : hex[1];
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(color);
  if (rgb) {
    const base = rgb[4] === undefined ? 1 : Number(rgb[4]);
    return `rgba(${rgb[1]},${rgb[2]},${rgb[3]},${Math.round(base * a * 1000) / 1000})`;
  }
  return color;
}

/** The accent dot and the app's name over a page title (Milliy's "Milliy Admin" eyebrow). */
export function AdminEyebrow() {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent }} />
      <T w="d8" s={11} ls={0.12} upper className="text-text-3">
        Milliy Biznes
      </T>
    </View>
  );
}

/** Bottom offset of the admin tab bar (design: 24px above the frame edge, i.e. inside the home-indicator zone). */
export function useAdminBarBottom() {
  const { insets } = useLayout();
  return Math.max(16, insets.bottom - 10);
}

/**
 * Admin tab screen (Milliy's AdminTabScreen): `padding:60px 20px 120px; gap:14px` scroll column whose content rises in (opacity 380ms
 * + 18px translate 560ms --ez, both 80ms late) every time the tab is selected; the eyebrow and the 32px title on top, `right` beside it.
 */
export function AdminTabScreen({
  tab,
  title,
  right,
  refreshControl,
  children,
}: {
  tab: string;
  title: string;
  right?: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
  children: ReactNode;
}) {
  const { c, dark } = useTheme();
  const { wide } = useLayout();
  const on = useTabEntrance(tab);
  const top = useTopPad(8);
  const barBottom = useAdminBarBottom();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
        style={{ flex: 1 }}
        contentContainerStyle={[
          { paddingTop: top, paddingHorizontal: 20, paddingBottom: barBottom + 96 },
          wide ? { maxWidth: 660, alignSelf: 'center', width: '100%' } : null,
        ]}>
        <Animated.View
          style={{
            gap: 14,
            opacity: on ? 1 : 0,
            transform: [{ translateY: on ? 0 : 18 }],
            transitionProperty: ['opacity', 'transform'],
            transitionDuration: [380, 560],
            transitionDelay: [80, 80],
            transitionTimingFunction: ['ease', EZ.ez],
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <AdminEyebrow />
              <T w="d8" s={32} lh={1} ls={-0.03} accessibilityRole="header">
                {title}
              </T>
            </View>
            {right}
          </View>
          {children}
        </Animated.View>
      </ScrollView>
    </View>
  );
}

/** A page's title: the eyebrow, the 30px title and an optional lede. */
export function AdminTitle({ title, lede }: { title: string; lede?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <AdminEyebrow />
      <T w="d8" s={30} lh={1.02} ls={-0.03} accessibilityRole="header">
        {title}
      </T>
      {lede ? (
        <T w="b5" s={14} lh={1.45} className="text-text-3">
          {lede}
        </T>
      ) : null}
    </View>
  );
}

/** A page pushed over the tabs (the back button, then the column with a 12px gap). */
export function AdminStackScreen({ children, scrollProps }: { children: ReactNode; scrollProps?: Parameters<typeof Screen>[0]['scrollProps'] }) {
  const bottom = useBottomPad(34);
  return (
    <Screen
      header={<ScreenHeader style={{ paddingBottom: 0 }} />}
      contentStyle={{ paddingTop: 12, paddingBottom: bottom, gap: 12 }}
      scrollProps={scrollProps}
    >
      {children}
    </Screen>
  );
}

/** Uppercase section label (`font:700 12px; letter-spacing:.08em; margin-top:8px`). */
export function AdminSection({ children }: { children: string }) {
  return (
    <T w="b7" s={12} ls={0.08} upper className="text-text-3" style={{ marginTop: 8 }}>
      {children}
    </T>
  );
}

/** Status pill: tinted capsule with a 6px dot; colour changes animate over 300ms. */
export function StatusPill({
  label,
  color,
  height = 24,
}: {
  label: string;
  color: string;
  height?: 24 | 26;
}) {
  const big = height === 26;
  return (
    <Animated.View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        height,
        paddingHorizontal: big ? 10 : 9,
        borderRadius: height / 2,
        backgroundColor: tint(color, 0.14),
        transitionProperty: 'backgroundColor',
        transitionDuration: 300,
      }}
    >
      <Animated.View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: color,
          transitionProperty: 'backgroundColor',
          transitionDuration: 300,
        }}
      />
      <Animated.Text
        maxFontSizeMultiplier={1.3}
        style={[
          font('b7', big ? 12 : 11.5),
          { includeFontPadding: false, color, transitionProperty: 'color', transitionDuration: 300 },
        ]}
      >
        {label}
      </Animated.Text>
    </Animated.View>
  );
}

/** The admin switch (48×28): 22px knob, springy 300ms slide, 250ms track colour. */
export function AToggle({ on }: { on: boolean }) {
  const { c } = useTheme();
  return (
    <Animated.View
      style={{
        width: 48,
        height: 28,
        borderRadius: 14,
        padding: 3,
        backgroundColor: on ? c.text1 : c.surface3,
        transitionProperty: 'backgroundColor',
        transitionDuration: 250,
      }}
    >
      <Animated.View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          backgroundColor: on ? c.bg : '#FFFFFF',
          boxShadow: '0px 1px 3px rgba(0,0,0,0.25)',
          transform: [{ translateX: on ? 20 : 0 }],
          transitionProperty: 'transform',
          transitionDuration: 300,
          transitionTimingFunction: EZ.spring,
        }}
      />
    </Animated.View>
  );
}

type AButtonTone = 'inv' | 'surface' | 'danger';

/** Action button: radius 14, 700 weight label, optional 20px leading icon. */
export function AButton({
  label,
  icon,
  fill,
  onPress,
  tone = 'inv',
  height = 52,
  size = 15,
  radius = 14,
  scale = 0.98,
  haptic = 'medium',
  disabled,
  style,
}: {
  label: string;
  icon?: IconName;
  fill?: boolean;
  onPress: () => void;
  tone?: AButtonTone;
  height?: number;
  size?: number;
  radius?: number;
  scale?: number;
  haptic?: Haptic;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  const [bg, fg] =
    tone === 'inv' ? [c.inv, c.invInk] : tone === 'danger' ? [c.errSoft, c.err] : [c.surface2, c.text1];
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      scale={scale}
      haptic={haptic}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        {
          height,
          borderRadius: radius,
          backgroundColor: bg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          opacity: disabled ? 0.5 : 1,
        },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={20} fill={fill} color={fg} /> : null}
      <T w="b7" s={size} color={fg}>
        {label}
      </T>
    </Press>
  );
}

/** A row in a white card (the orders' empty state and the "not linked" state). */
export function EmptyCard({ icon, title, sub }: { icon: IconName; title: string; sub: string }) {
  const { c } = useTheme();
  return (
    <View
      style={{
        paddingVertical: 36,
        paddingHorizontal: 20,
        borderRadius: 20,
        backgroundColor: c.surface2,
        alignItems: 'center',
        gap: 10,
      }}
    >
      <Icon name={icon} size={44} weight={300} />
      <T w="d7" s={17} center>
        {title}
      </T>
      <T w="b5" s={13.5} center className="text-text-3">
        {sub}
      </T>
    </View>
  );
}
