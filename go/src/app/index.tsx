import { Redirect } from 'expo-router';

import { useApp } from '@/store/app';

/** Entry: signed-in riders land on Home, everyone else starts onboarding at the animated splash. */
export default function Index() {
  const signedIn = useApp((s) => s.signedIn);
  return <Redirect href={signedIn ? '/(tabs)' : '/splash'} />;
}
