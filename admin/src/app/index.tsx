import { Redirect } from 'expo-router';

/** Milliy Admin is its own app (the console of Milliy Go, apart from the passengers' app): it opens straight into the console. */
export default function Index() {
  return <Redirect href={'/admin' as never} />;
}
