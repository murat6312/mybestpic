import * as Notifications from 'expo-notifications';
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

import { t } from '../../i18n/i18n';
import { dayKey, deliveryTime } from './schedule';

const CHANNEL = 'best-moments';
const ENABLED_KEY = 'notify.enabled';
const LAST_DAY_KEY = 'notify.lastDay';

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

export async function enableNotifications(): Promise<boolean> {
  if (Platform.OS === 'android') {
    // Android 13+ shows the permission prompt only once a channel exists.
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: t('notification.title'),
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const response = await Notifications.requestPermissionsAsync();
  const granted =
    response.granted || response.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  Storage.setItemSync(ENABLED_KEY, granted ? '1' : '0');
  return granted;
}

export function disableNotifications(): void {
  Storage.setItemSync(ENABLED_KEY, '0');
}

/** At most one notification per day; overnight results wait for the morning. */
export async function notifyBestMoments(count: number, now = new Date()): Promise<boolean> {
  if (!notificationsEnabled() || count <= 0) return false;
  const when = deliveryTime(now);
  const day = dayKey(when);
  if (Storage.getItemSync(LAST_DAY_KEY) === day) return false;

  const morning = when.getTime() > now.getTime();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: t('notification.title'),
      body: t(morning ? 'notification.morningBody' : 'notification.body', { count }),
      data: { url: '/deck' },
    },
    trigger: morning
      ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL }
      : Platform.OS === 'android'
        ? { channelId: CHANNEL }
        : null,
  });
  Storage.setItemSync(LAST_DAY_KEY, day);
  return true;
}
