import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, type ReactNode } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { Screen, ScreenHeader, useBottomPad, useTopPad } from '@/components/ui/layout';
import { Press, type Haptic } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import type { ADriverStatus, ATripStatus } from '@/data/admin';
import { useLayout } from '@/hooks/useLayout';
import { useEntrance } from '@/hooks/useTabEntrance';
import { useAdmin, type AdminTab } from '@/store/admin';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/* ------------------------------------------------------------------------------------------------
 * Helpers
 * --------------------------------------------------------------------------------------------- */

/**
 * `color-mix(in oklch, <color> N%, transparent)` -> the colour at N alpha.
 * Accepts `#RRGGBB`, `#RGB` and `rgb()/rgba()` token values.
 */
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

export type AStatus = ATripStatus | ADriverStatus;

/** The prototype's `stCol` map, resolved against the current theme. */
export function useStatusColor() {
  const { c } = useTheme();
  return useCallback(
    (s: AStatus) => {
      const map: Record<AStatus, string> = {
        Requested: c.warn,
        Arriving: c.info,
        'On trip': c.ok,
        Completed: c.text3,
        Canceled: c.err,
        Online: c.ok,
        Offline: c.text3,
        Pending: c.warn,
      };
      return map[s];
    },
    [c],
  );
}

/** Sign out of Milliy Admin (its own app: there is no rider app to go back to). */
export function useExitAdmin() {
  return useCallback(() => {
    useAdmin.getState().signOut();
    toast('Signed out', 'Milliy Admin', 'logout');
  }, []);
}

/**
 * Whether `tab` is the selected admin tab (drives the tab entrance, KPI and bar-chart transitions).
 * Always `false` on the first render after mount so the transitions also play when a tab mounts.
 */
export function useAdminTabOn(tab: AdminTab) {
  return useEntrance(useAdmin((s) => s.atab === tab));
}

/** Bottom offset of the admin tab bar (design: 24px above the frame edge, i.e. inside the home-indicator zone). */
export function useAdminBarBottom() {
  const { insets } = useLayout();
  return Math.max(16, insets.bottom - 10);
}

/* ------------------------------------------------------------------------------------------------
 * Pieces
 * --------------------------------------------------------------------------------------------- */

/** "• MILLIY ADMIN" eyebrow: `font:800 11px var(--fd); letter-spacing:.12em; uppercase; --text-3` + 6px accent dot. */
export function AdminEyebrow() {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent }} />
      <T w="d8" s={11} ls={0.12} upper className="text-text-3">
        Milliy Admin
      </T>
    </View>
  );
}

/** Tab header: eyebrow + 32px title on the left, the round "Exit" pill on the right. */
export function AdminTabHeader({ title }: { title: string }) {
  const exit = useExitAdmin();
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
      <View style={{ flex: 1, gap: 6 }}>
        <AdminEyebrow />
        <T w="d8" s={32} lh={1} ls={-0.03}>
          {title}
        </T>
      </View>
      <Press
        onPress={exit}
        scale={0.95}
        accessibilityRole="button"
        accessibilityLabel="Exit Milliy Admin"
        style={{
          height: 38,
          paddingHorizontal: 12,
          borderRadius: 19,
          backgroundColor: c.surface2,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
        }}>
        <Icon name="logout" size={18} />
        <T w="b6" s={13}>
          Exit
        </T>
      </Press>
    </View>
  );
}

/** Pushed-screen title block: eyebrow, 30px title, optional lede. */
export function AdminTitle({ title, lede }: { title: string; lede?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <AdminEyebrow />
      <T w="d8" s={30} lh={1.02} ls={-0.03}>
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

/** Uppercase section label used inside admin columns (`font:700 12px; letter-spacing:.08em; margin-top:8px`). */
export function AdminSection({ children }: { children: string }) {
  return (
    <T w="b7" s={12} ls={0.08} upper className="text-text-3" style={{ marginTop: 8 }}>
      {children}
    </T>
  );
}

/**
 * Status pill: tinted capsule (`color-mix(in oklch, col 14%, transparent)`) with a 6px dot.
 * Colour changes animate over 300ms like the Eats-orders pipeline.
 */
export function StatusPill({ label, color, height = 24 }: { label: string; color: string; height?: 24 | 26 }) {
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
      }}>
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
        ]}>
        {label}
      </Animated.Text>
    </Animated.View>
  );
}

/** The admin switch (`tog()` at 48×28): 22px knob, springy 300ms slide, 250ms track colour. */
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
      }}>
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

/** Admin action button: radius 14, 700 weight label, optional 20px leading icon. */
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
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  const [bg, fg] = tone === 'inv' ? [c.inv, c.invInk] : tone === 'danger' ? [c.errSoft, c.err] : [c.surface2, c.text1];
  return (
    <Press
      onPress={onPress}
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
        },
        style,
      ]}>
      {icon ? <Icon name={icon} size={20} fill={fill} color={fg} /> : null}
      <T w="b7" s={size} color={fg}>
        {label}
      </T>
    </Press>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Screen shells
 * --------------------------------------------------------------------------------------------- */

/**
 * Admin tab screen: `padding:60px 20px 120px; gap:14px` scroll column whose content rises in
 * (opacity 380ms + 18px translate 560ms --ez, both 80ms late) every time the tab is selected.
 * On wide layouts the column is centred at ≤660pt.
 */
export function AdminTabScreen({ tab, title, children }: { tab: AdminTab; title: string; children: ReactNode }) {
  const { c, dark } = useTheme();
  const { wide } = useLayout();
  const on = useAdminTabOn(tab);
  const top = useTopPad(8);
  const barBottom = useAdminBarBottom();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <ScrollView
        showsVerticalScrollIndicator={false}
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
          <AdminTabHeader title={title} />
          {children}
        </Animated.View>
      </ScrollView>
    </View>
  );
}

/**
 * Pushed admin screen (trip/driver detail, Manage sub-pages): back button only
 * (`padding:56px 16px 0`), then a `padding:12px 20px 34px; gap:12px` scroll column.
 */
export function AdminStackScreen({ children }: { children: ReactNode }) {
  const bottom = useBottomPad(34);
  return (
    <Screen header={<ScreenHeader style={{ paddingBottom: 0 }} />} contentStyle={{ paddingTop: 12, paddingBottom: bottom, gap: 12 }}>
      {children}
    </Screen>
  );
}
