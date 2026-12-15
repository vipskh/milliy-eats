import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useTopPad } from '@/components/ui/layout';
import { useLayout } from '@/hooks/useLayout';
import { useTheme } from '@/theme/ThemeProvider';

/** Width of the centred onboarding column on wide layouts (iPhone Duo `[data-wide] [data-auth]`). */
const COLUMN = 420;

/** Size of the onboarding canvas: the full window, or the centred 420pt column when wide. */
export function useAuthSize() {
  const { width, height, wide, short, insets } = useLayout();
  return { w: wide ? Math.min(COLUMN, width) : width, h: height, wide, short, insets };
}

/**
 * Root of every onboarding screen. `dark` = the always-black splash / welcome screens.
 * Wide layouts centre the screen as a 420pt column with a hairline outline over the
 * same background (the Duo's `authBg`).
 */
export function AuthFrame({ dark, children }: { dark?: boolean; children: ReactNode }) {
  const { c, dark: night } = useTheme();
  const { wide, w } = useAuthSize();
  const bg = dark ? '#000000' : c.bg;
  return (
    <View style={{ flex: 1, backgroundColor: bg, alignItems: wide ? 'center' : 'stretch' }}>
      <StatusBar style={dark || night ? 'light' : 'dark'} />
      <View
        style={
          wide ? { flex: 1, width: w, boxShadow: '0px 0px 0px 1px rgba(127,127,127,0.18)' } : { flex: 1 }
        }>
        <View style={{ flex: 1, overflow: 'hidden', backgroundColor: bg }}>{children}</View>
      </View>
    </View>
  );
}

/**
 * Column layout of the light onboarding screens (`padding: 56px 24px <bottom>px`).
 * Scrolls when the viewport is short or the keyboard is up (`[data-short] [data-auth]`),
 * keeps inputs above the keyboard and dismisses it on taps outside controls.
 */
export function AuthBody({
  children,
  bottom = 40,
  gap = 0,
  center,
  style,
}: {
  children: ReactNode;
  /** Design bottom padding on a 34pt home-indicator phone (30 or 40). */
  bottom?: number;
  gap?: number;
  center?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const top = useTopPad();
  const { insets } = useLayout();
  const pb = Math.max(insets.bottom, 20) + bottom - 34;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          { flexGrow: 1, paddingTop: top, paddingHorizontal: 24, paddingBottom: pb, gap },
          center ? { alignItems: 'center' } : null,
          style,
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        overScrollMode="never">
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
