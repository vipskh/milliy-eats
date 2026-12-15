import { Stack } from 'expo-router';
import { useEffect } from 'react';
import Animated, { css } from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { AdminLogin } from '@/features/admin/Login';
import { adminLive } from '@/services/adminApi';
import { useAdmin } from '@/store/admin';
import { useTheme } from '@/theme/ThemeProvider';

/** The console settles in from `scale(1.04)` (opacity comes from the root stack's fade). */
const kAdminIn = css.keyframes({
  from: { transform: [{ scale: 1.04 }] },
  to: { transform: [{ scale: 1 }] },
});

/** Milliy Admin — operations console opened from Account. */
export default function AdminLayout() {
  const { c } = useTheme();
  const auth = useAdmin((s) => s.auth);

  // live mode: sign in with the admin password, then keep the numbers fresh while the console is open
  useEffect(() => {
    void useAdmin.getState().init();
  }, []);
  useEffect(() => {
    if (!adminLive || auth !== 'ready') return;
    const t = setInterval(() => void useAdmin.getState().load(), 20000);
    return () => clearInterval(t);
  }, [auth]);

  if (adminLive && auth !== 'ready') return <AdminLogin checking={auth === 'checking'} />;
  return (
    <Animated.View
      style={{
        flex: 1,
        backgroundColor: c.bg,
        animationName: kAdminIn,
        animationDuration: 520,
        animationTimingFunction: EZ.ez,
        animationFillMode: 'both',
      }}>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          fullScreenGestureEnabled: true,
          contentStyle: { backgroundColor: c.bg },
        }}>
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
      </Stack>
    </Animated.View>
  );
}
