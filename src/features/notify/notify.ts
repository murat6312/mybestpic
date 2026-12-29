import * as Notifications from 'expo-notifications';
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

import { pendingDigest } from '../../db/db';
import { t } from '../../i18n/i18n';
import { canSchedule, deliveryTime, digestPeriod } from './schedule';

const CHANNEL = 'best-moments';
const DIGEST_ID = 'daily-digest';
const ENABLED_KEY = 'notify.enabled';
/** Epoch ms of the latest scheduled (or delivered) digest. */
const LAST_DELIVERY_KEY = 'notify.lastDelivery';
/** Where the latest digest's count starts: the digest before it (0 = none). */
const SINCE_KEY = 'notify.since';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export function notificationsEnabled(): boolean {
  return Storage.getItemSync(ENABLED_KEY) === '1';
}

const isGranted = (response: Notifications.NotificationPermissionsStatus) =>
  response.granted || response.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;

/** The app switch is on and the phone still allows notifications (they can be turned off in the phone's settings). */
export async function notificationsAllowed(): Promise<boolean> {
  return notificationsEnabled() && isGranted(await Notifications.getPermissionsAsync());
}

/** The phone no longer shows the permission prompt; only its settings can turn notifications back on. */
export async function notificationsBlocked(): Promise<boolean> {
  const response = await Notifications.getPermissionsAsync();
  return !isGranted(response) && !response.canAskAgain;
}

export async function enableNotifications(): Promise<boolean> {
  if (Platform.OS === 'android') {
    // Android 13+ shows the permission prompt only once a channel exists.
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: t('notification.title'),
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const granted = isGranted(await Notifications.requestPermissionsAsync());
  Storage.setItemSync(ENABLED_KEY, granted ? '1' : '0');
  return granted;
}

export async function disableNotifications(): Promise<void> {
  Storage.setItemSync(ENABLED_KEY, '0');
  await cancelPendingDigest();
}

function lastDelivery(): number {
  return Number(Storage.getItemSync(LAST_DELIVERY_KEY)) || 0;
}

/**
 * Schedules (or refreshes) the one daily digest for frames found since the last digest.
 * Daytime finds wait for the evening; a digest that already went out today blocks new ones.
 * From the foreground (allowImmediate = false) nothing is sent right away: the user is in the app.
 */
export async function scheduleDigest({ allowImmediate = true, now = new Date() } = {}): Promise<boolean> {
  if (!notificationsEnabled()) return false;
  const last = lastDelivery();
  const when = deliveryTime(now);
  if (!canSchedule(last, when, now)) return false;
  const immediate = when.getTime() <= now.getTime();
  if (immediate && !allowImmediate) return false;
  // Refreshing a digest that has not gone out keeps its starting point; a new one starts at the last delivery.
  const since = last > now.getTime() ? Number(Storage.getItemSync(SINCE_KEY)) || 0 : last;
  const { count, oldest, newest } = await pendingDigest(since);
  if (count <= 0) return false;

  await Notifications.scheduleNotificationAsync({
    identifier: DIGEST_ID,
    content: {
      title: t('notification.title'),
      body: t(`notification.${digestPeriod(oldest, newest, when)}`, { count }),
      data: { url: '/deck' },
    },
    trigger: immediate
      ? Platform.OS === 'android'
        ? { channelId: CHANNEL }
        : null
      : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL },
  });
  Storage.setItemSync(LAST_DELIVERY_KEY, String(when.getTime()));
  Storage.setItemSync(SINCE_KEY, String(since));
  return true;
}

/** The user already reviewed everything: drop a digest that has not gone out yet. */
export async function cancelPendingDigest(now = Date.now()): Promise<void> {
  const last = lastDelivery();
  if (last > now) {
    await Notifications.cancelScheduledNotificationAsync(DIGEST_ID);
    Storage.removeItemSync(LAST_DELIVERY_KEY);
  }
}
