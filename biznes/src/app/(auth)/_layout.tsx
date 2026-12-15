import { Stack } from 'expo-router';

import { useTheme } from '@/theme/ThemeProvider';

/**
 * Onboarding flow: splash → welcome → phone → code → name → photo → interests → location.
 * Every step slides in from the right while the previous one parallaxes left (the
 * prototype's `translateX(100%) → 0` / `→ -30%`). Welcome replaces the splash the same way,
 * sliding in over the accent wipe.
 */
export default function AuthLayout() {
  const { c } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        gestureEnabled: true,
        fullScreenGestureEnabled: true,
        contentStyle: { backgroundColor: c.bg },
      }}>
      <Stack.Screen
        name="splash"
        options={{ animation: 'none', gestureEnabled: false, contentStyle: { backgroundColor: '#000000' } }}
      />
      <Stack.Screen
        name="welcome"
        options={{ gestureEnabled: false, contentStyle: { backgroundColor: '#000000' } }}
      />
    </Stack>
  );
}
