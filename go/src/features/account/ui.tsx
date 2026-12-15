import { useRouter, type ImperativeRouter } from 'expo-router';
import { stopLive } from '@/services/live';
import { dropPush } from '@/services/push';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { ScrollView, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { useTopPad } from '@/components/ui/layout';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { useLayout } from '@/hooks/useLayout';
import { taxiOn } from '@/services/taxi';
import { useApp } from '@/store/app';
import { openSheet } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** Ends the session like the prototype's `acct.signOut`: back to the welcome screen. */
export function signOutAndExit(router: ImperativeRouter) {
  stopLive();
  void dropPush();
  useApp.getState().signOut();
  if (router.canDismiss()) router.dismissAll();
  router.replace('/welcome');
}

/** `height:52px; border-radius:16px; background:var(--err-soft); color:var(--err)` sign-out button. */
export function SignOutButton({ style }: { style?: StyleProp<ViewStyle> }) {
  const router = useRouter();
  const { c } = useTheme();
  return (
    <Press
      onPress={() => signOutAndExit(router)}
      scale={0.98}
      haptic="medium"
      accessibilityRole="button"
      accessibilityLabel="Sign out"
      style={[
        { height: 52, borderRadius: 16, backgroundColor: c.errSoft, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
        style,
      ]}>
      <Icon name="logout" size={20} color={c.err} />
      <T w="b7" s={15} color={c.err}>
        Sign out
      </T>
    </Press>
  );
}

/**
 * "Delete account" (taxi server): asks once, then the server removes the name, phone, addresses and favourites and keeps the orders (the
 * restaurants' and couriers' books must add up). An open order or trip must be finished or cancelled first (the server says so).
 */
export function DeleteAccountButton({ style }: { style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  if (!taxiOn) return null;
  return (
    <Press
      onPress={() => openSheet('deleteAccount')}
      scale={0.98}
      accessibilityRole="button"
      accessibilityLabel="Delete account"
      style={[{ height: 44, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, style]}>
      <Icon name="delete" size={18} color={c.err} />
      <T w="b6" s={13.5} color={c.err}>
        Delete account
      </T>
    </Press>
  );
}

/**
 * Labelled input cell used inside a `ListGroup` (Edit profile, Business, Add card):
 * `padding:10px 16px; gap:3px` — label 600 11.5px --text-3, value 600 16px.
 */
export function Field({
  label,
  size = 16,
  numeric,
  right,
  padRight,
  style,
  ...input
}: Omit<TextInputProps, 'style'> & {
  label: string;
  /** Value font size (16 profile fields, 16.5 card fields). */
  size?: number;
  /** Card-style digits: `letter-spacing:.03em; font-variant-numeric: tabular-nums`. */
  numeric?: boolean;
  /** Absolutely positioned trailing element (Verified pill, Verify button), vertically centred. */
  right?: { node: ReactNode; inset: number };
  padRight?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  return (
    <View style={[{ gap: 3, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: c.surface2 }, style]}>
      <T w="b6" s={11.5} className="text-text-3">
        {label}
      </T>
      <TextInput
        placeholderTextColor={c.text3}
        selectionColor={c.text1}
        cursorColor={c.text1}
        maxFontSizeMultiplier={1.3}
        {...input}
        style={[
          font('b6', size, undefined, numeric ? 0.03 : undefined),
          { color: c.text1, padding: 0, margin: 0, minHeight: Math.round(size * 1.25), paddingRight: padRight ?? 0 },
          numeric ? { fontVariant: ['tabular-nums'] } : null,
        ]}
      />
      {right ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', right: right.inset, top: 0, bottom: 0, justifyContent: 'center' }}>
          {right.node}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Scroll container for a tab screen (Services, Account): design top padding, room for the
 * floating tab bar, and the wide (iPhone Duo) layout centring content at ≤660pt.
 */
export function TabScroll({ top, bottom, gap, children }: { top: number; bottom: number; gap: number; children: ReactNode }) {
  const { c, dark } = useTheme();
  const { wide } = useLayout();
  const pad = useTopPad(top - 56 + 4);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: pad, paddingHorizontal: 20, paddingBottom: bottom }}>
        <View style={[{ gap }, wide ? { maxWidth: 660, width: '100%', alignSelf: 'center' } : null]}>{children}</View>
      </ScrollView>
    </View>
  );
}
