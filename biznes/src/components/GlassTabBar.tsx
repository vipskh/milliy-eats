import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useLayout } from '@/hooks/useLayout';
import { useTheme } from '@/theme/ThemeProvider';
import { EZ } from './motion';
import { Icon, type IconName } from './ui/icon';
import { haptic } from './ui/press';
import { T } from './ui/text';

export type TabItem = { name: string; label: string; icon: IconName };

const LIQUID = Platform.OS === 'ios' && isLiquidGlassAvailable();

/**
 * Floating glass tab bar from the design: frosted capsule with a sliding --inv pill,
 * bouncy filled icons and a spring hide/show. Uses iOS 26 Liquid Glass when available,
 * falling back to a blur view.
 */
export function GlassTabBar({ props, items, hidden }: { props: BottomTabBarProps; items: TabItem[]; hidden?: boolean }) {
  const { state, emitter, navigateToTab } = props;
  const { c, dark } = useTheme();
  const { wide, width, insets } = useLayout();
  const [barW, setBarW] = useState(0);

  const routes = items
    .map((it) => ({ it, route: state.routes.find((r) => r.name === it.name) }))
    .filter((x): x is { it: TabItem; route: { key: string; name: string } } => !!x.route);
  const activeName = state.routes[state.index]?.name;
  const activeIdx = Math.max(0, routes.findIndex((x) => x.route.name === activeName));
  const n = routes.length || 1;
  const pillW = barW ? (barW - 14) / n : 0;

  const w = wide ? Math.min(540, width - 32) : width - 28;
  const bottom = Math.max(14, insets.bottom - 12);

  return (
    <Animated.View
      pointerEvents={hidden ? 'none' : 'box-none'}
      style={{
        position: 'absolute',
        left: (width - w) / 2,
        width: w,
        bottom,
        height: 72,
        opacity: hidden ? 0 : 1,
        transform: [{ translateY: hidden ? 110 : 0 }, { scale: hidden ? 0.92 : 1 }],
        transitionProperty: ['transform', 'opacity'],
        transitionDuration: [520, 300],
        transitionTimingFunction: [EZ.ez, 'ease'],
      }}>
      <View
        onLayout={(e) => setBarW(e.nativeEvent.layout.width)}
        style={{
          flex: 1,
          borderRadius: 36,
          padding: 7,
          flexDirection: 'row',
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: c.glassLine,
          boxShadow: `inset 0px 1px 0px ${c.navHi}, inset 0px -1px 0px ${c.navLo}, ${c.navShadow}`,
        }}>
        {LIQUID ? (
          <GlassView style={StyleSheet.absoluteFill} glassEffectStyle="regular" colorScheme={dark ? 'dark' : 'light'} />
        ) : Platform.OS === 'ios' ? (
          <BlurView style={StyleSheet.absoluteFill} intensity={60} tint={dark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'} />
        ) : null}
        {/* Android has no backdrop blur behind navigator chrome, so the glass is made near-opaque there. */}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'android' ? (dark ? 'rgba(30,30,30,0.94)' : 'rgba(255,255,255,0.94)') : c.navGlass }]} />

        {pillW > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 7,
              bottom: 7,
              left: 7,
              width: pillW,
              borderRadius: 29,
              backgroundColor: c.inv,
              boxShadow: '0px 6px 18px rgba(0,0,0,0.22)',
              transform: [{ translateX: activeIdx * pillW }],
              transitionProperty: 'transform',
              transitionDuration: 560,
              transitionTimingFunction: EZ.pill,
            }}
          />
        ) : null}

        {routes.map(({ it, route }, i) => {
          const focused = i === activeIdx;
          const fg = focused ? c.invInk : c.text2;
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
              <Animated.View
                style={{
                  transform: [{ translateY: focused ? -1 : 0 }, { scale: focused ? 1.1 : 1 }],
                  transitionProperty: 'transform',
                  transitionDuration: 420,
                  transitionTimingFunction: EZ.bounce,
                }}>
                <Icon name={it.icon} size={23} fill={focused} color={fg} />
              </Animated.View>
              <T w={focused ? 'b7' : 'b6'} s={10.5} color={fg} numberOfLines={1}>
                {it.label}
              </T>
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
}
