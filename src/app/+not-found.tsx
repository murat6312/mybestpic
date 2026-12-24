import { Redirect } from 'expo-router';

/** A link to a screen that does not exist (for example from another app) opens the home screen. */
export default function NotFound() {
  return <Redirect href="/" />;
}
