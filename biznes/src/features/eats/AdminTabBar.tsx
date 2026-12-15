import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { GLYPHS, type IconName } from '@/components/ui/icon-glyphs';
import { haptic } from '@/components/ui/press';
import { font } from '@/components/ui/text';
import { useLayout } from '@/hooks/useLayout';
import { useTheme } from '@/theme/ThemeProvider';
import { useAdminBarBottom } from './ui';

export type AdminTabItem = { name: string; label: string; icon: IconName };

const LIQUID = Platform.OS === 'ios' && isLiquidGlassAvailable();
/** `cubic-bezier(.34,1.35,.64,1)` — the admin pill's slide. */
const PILL_EASE = cubicBezier(0.34, 1.35, 0.64, 1);
const BAR_H = 68;
const PAD = 6;

/**
 * Milliy's admin console tab bar (milliy-app/mobile/src/features/admin/AdminTabBar.tsx), copied as it is for the restaurant owner's tabs.
 * The admin console's floating glass tab bar: `left/right:16px; bottom:24px; height:68px; padding:6px;
 * radius 34`, frosted `--nav-glass` with a soft `--nav-pill` highlight that slides between tabs,
 * `--text-1` active / `--text-3` idle labels and bouncy filled icons. 540pt centred on wide layouts.
 */
export function AdminTabBar({ props, items }: { props: BottomTabBarProps; items: AdminTabItem[] }) {
  const { state, emitter, navigateToTab } = props;
  const { c, dark } = useTheme();
  const { wide, width } = useLayout();
  const bottom = useAdminBarBottom();
  const [barW, setBarW] = useState(0);

  const routes = items
    .map((it) => ({ it, route: state.routes.find((r) => r.name === it.name) }))
    .filter((x): x is { it: AdminTabItem; route: { key: string; name: string } } => !!x.route);
  const activeName = state.routes[state.index]?.name;
  const activeIdx = Math.max(0, routes.findIndex((x) => x.route.name === activeName));
  const n = routes.length || 1;
  // Absolute children sit inside the 1px border, so the pill track is the bar minus border and padding.
  const pillW = barW ? (barW - 2 - PAD * 2) / n : 0;

  const w = wide ? Math.min(540, width - 32) : width - 32;

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: (width - w) / 2, width: w, bottom, height: BAR_H }}>
      <View
        onLayout={(e) => setBarW(e.nativeEvent.layout.width)}
        style={{
          flex: 1,
          borderRadius: BAR_H / 2,
          padding: PAD,
          flexDirection: 'row',
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: c.glassLine,
          boxShadow: `inset 0px 1px 0px ${c.navHi}, inset 0px -1px 0px ${c.navLo}, ${c.navShadow}`,
        }}>
        {LIQUID ? (
          <GlassView style={StyleSheet.absoluteFill} glassEffectStyle="regular" colorScheme={dark ? 'dark' : 'light'} />
        ) : Platform.OS === 'ios' ? (
          <BlurView style={StyleSheet.absoluteFill} intensity={58} tint={dark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'} />
        ) : null}
        {/* Android has no backdrop blur behind navigator chrome, so the glass is made near-opaque there. */}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'android' ? (dark ? 'rgba(30,30,30,0.94)' : 'rgba(255,255,255,0.94)') : c.navGlass }]} />

        {pillW > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: PAD,
              bottom: PAD,
              left: PAD,
              width: pillW,
              borderRadius: 28,
              backgroundColor: c.navPill,
              boxShadow: `inset 0px 1px 0px ${c.navHi}`,
              transform: [{ translateX: activeIdx * pillW }],
              transitionProperty: 'transform',
              transitionDuration: 560,
              transitionTimingFunction: PILL_EASE,
            }}
          />
        ) : null}

        {routes.map(({ it, route }, i) => {
          const focused = i === activeIdx;
          const fg = focused ? c.text1 : c.text3;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={it.label}
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const ev = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !ev.defaultPrevented) {
                  haptic('select');
                  navigateToTab(route.key);
                }
              }}
              style={{ flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
              <Animated.Text
                accessible={false}
                allowFontScaling={false}
                style={{
                  fontFamily: focused ? 'MilliySymbolsFill' : 'MilliySymbols',
                  fontSize: 23,
                  lineHeight: 23,
                  width: 23,
                  height: 23,
                  textAlign: 'center',
                  includeFontPadding: false,
                  color: fg,
                  transform: [{ translateY: focused ? -1 : 0 }, { scale: focused ? 1.1 : 1 }],
                  transitionProperty: ['transform', 'color'],
                  transitionDuration: [420, 250],
                  transitionTimingFunction: [EZ.bounce, 'ease'],
                }}>
                {String.fromCodePoint(GLYPHS[it.icon])}
              </Animated.Text>
              <Animated.Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
                style={[
                  font(focused ? 'b7' : 'b6', 10.5),
                  { includeFontPadding: false, color: fg, transitionProperty: 'color', transitionDuration: 250 },
                ]}>
                {it.label}
              </Animated.Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
