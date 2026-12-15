import { Redirect } from 'expo-router';

import { useApp } from '@/store/app';

/** Entry: a signed-in owner lands on his bookings, everyone else starts at the animated splash. */
export default function Index() {
  const signedIn = useApp((s) => s.signedIn);
  return <Redirect href={signedIn ? '/(tabs)' : '/splash'} />;
}
