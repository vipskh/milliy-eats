import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { ScrollView, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { useTopPad } from '@/components/ui/layout';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { useLayout } from '@/hooks/useLayout';
import { useT } from '@/lib/i18n';
import { auth } from '@/services/auth';
import { stopLive } from '@/services/live';
import { dropPush } from '@/services/push';
import { useApp } from '@/store/app';
import { useDrive } from '@/store/drive';
import { useTheme } from '@/theme/ThemeProvider';

/** Ends the shift and the session: offline on the server, the token forgotten, back to the splash. */
export function useSignOut() {
  const router = useRouter();
  return async () => {
    await useDrive.getState().goOffline().catch(() => {});
    stopLive();
    await dropPush();
    await auth().signOut();
    useDrive.setState({ me: null, phase: 'offline', active: null, next: null, offer: null, summary: null, earnings: null });
    useApp.getState().signOut();
    if (router.canDismiss()) router.dismissAll();
    router.replace('/splash');
  };
}

/** `height:52px; border-radius:16px; background:var(--err-soft); color:var(--err)` sign-out button. */
export function SignOutButton({ style }: { style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const t = useT();
  const signOut = useSignOut();
  return (
    <Press
      onPress={signOut}
      scale={0.98}
      haptic="medium"
      accessibilityRole="button"
      accessibilityLabel={t('logout')}
      style={[{ height: 52, borderRadius: 16, backgroundColor: c.errSoft, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, style]}>
      <Icon name="logout" size={20} color={c.err} />
      <T w="b7" s={15} color={c.err}>
        {t('logout')}
      </T>
    </Press>
  );
}

/** Labelled input cell used inside a `ListGroup`: `padding:10px 16px; gap:3px` — label 600 11.5px --text-3, value 600 16px. */
export function Field({
  label,
  size = 16,
  style,
  readOnly,
  right,
  padRight,
  ...input
}: Omit<TextInputProps, 'style'> & { label: string; size?: number; style?: StyleProp<ViewStyle>; readOnly?: boolean; right?: { node: ReactNode; inset: number }; padRight?: number }) {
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
        editable={!readOnly}
        {...input}
        style={[font('b6', size), { color: readOnly ? c.text3 : c.text1, padding: 0, margin: 0, minHeight: Math.round(size * 1.25), paddingRight: padRight ?? 0 }]}
      />
      {right ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', right: right.inset, top: 0, bottom: 0, justifyContent: 'center' }}>
          {right.node}
        </View>
      ) : null}
    </View>
  );
}

/** Scroll container for the account screens: design top padding and the wide layout centring content at ≤660pt. */
export function TabScroll({ top, bottom, gap, children }: { top: number; bottom: number; gap: number; children: ReactNode }) {
  const { c, dark } = useTheme();
  const { wide } = useLayout();
  const pad = useTopPad(top - 56 + 4);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ paddingTop: pad, paddingHorizontal: 20, paddingBottom: bottom }}>
        <View style={[{ gap }, wide ? { maxWidth: 660, width: '100%', alignSelf: 'center' } : null]}>{children}</View>
      </ScrollView>
    </View>
  );
}
