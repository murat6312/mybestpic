import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { processQueue } from '../features/analysis/queue';
import { scanLibrary, videoAccess } from '../features/library/library';
import { isOnboarded } from '../features/settings/settings';
import { colors } from '../theme';

/** Whenever the app comes to the foreground, pick up new videos and finish pending analysis. */
async function catchUp() {
  if (!isOnboarded()) return;
  if ((await videoAccess()) === 'all') await scanLibrary();
  await processQueue();
}

export default function RootLayout() {
  useEffect(() => {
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
      <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      </Stack>
    </GestureHandlerRootView>
  );
}
