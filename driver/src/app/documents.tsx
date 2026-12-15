import { Redirect, type Href } from 'expo-router';

/** Kinds, the car and the documents now live in the application (app/apply). */
export default function Moved() {
  return <Redirect href={'/apply/docs' as Href} />;
}
