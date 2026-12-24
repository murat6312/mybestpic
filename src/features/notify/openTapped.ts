import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

function open(response: Notifications.NotificationResponse): void {
  const url = response.notification.request.content.data?.url;
  if (typeof url === 'string') router.push(url as '/deck');
  // The same tap must not open the deck again when the app restarts in this process.
  Notifications.clearLastNotificationResponse();
}

/**
 * Opens the screen a tapped notification points to. A tap that launched the app arrives before
 * any listener exists, so it is read once at start.
 */
export function openTappedNotifications(): () => void {
  const launch = Notifications.getLastNotificationResponse();
  if (launch) open(launch);
  const tapped = Notifications.addNotificationResponseReceivedListener(open);
  return () => tapped.remove();
}
