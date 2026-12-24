import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { catchUp } from '../features/analysis/catchUp';
import { ErrorScreen } from '../features/errors/ErrorScreen';
import { colors } from '../theme';

/** expo-router renders this when any screen throws while rendering. */
export { ErrorScreen as ErrorBoundary };

export default function RootLayout() {
  useEffect(() => {
    // Whenever the app comes to the foreground, pick up new videos and finish pending analysis.
    catchUp();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') catchUp();
    });
    const tapped = Notifications.addNotificationResponseReceivedListener((response) => {
      const url = response.notification.request.content.data?.url;
      if (typeof url === 'string') router.push(url as '/deck');
    });
    return () => {
      appState.remove();
      tapped.remove();
    };
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* The palette is light, so status bar icons must be dark. */}
      <StatusBar style="dark" />
      <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      </Stack>
    </GestureHandlerRootView>
  );
}
