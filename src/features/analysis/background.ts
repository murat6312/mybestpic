import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { scanLibrary, videoAccess } from '../library/library';
import { notificationsAllowed, scheduleDigest } from '../notify/notify';
import { processQueue } from './queue';

export const BACKGROUND_SCAN_TASK = 'mybestpic-background-scan';

// Must run at module scope (imported from the app entry) so headless launches find the task.
// The scan only feeds the daily notification: with notifications off in the phone's settings it stops too.
TaskManager.defineTask(BACKGROUND_SCAN_TASK, async () => {
  try {
    if (!(await notificationsAllowed())) {
      // Takes back a pending summary the phone would drop, so its frames go into the next one.
      await scheduleDigest();
      return BackgroundTask.BackgroundTaskResult.Success;
    }
    if ((await videoAccess()) !== 'all') return BackgroundTask.BackgroundTaskResult.Success;
    await scanLibrary();
    await processQueue();
    await scheduleDigest();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (error) {
    console.warn('background scan failed', error);
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** iOS schedules processing tasks itself (usually overnight); Android re-checks hourly. */
export async function registerBackgroundScan(): Promise<void> {
  await BackgroundTask.registerTaskAsync(BACKGROUND_SCAN_TASK, {
    minimumInterval: Platform.OS === 'ios' ? 12 * 60 : 60,
  });
}

export async function unregisterBackgroundScan(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(BACKGROUND_SCAN_TASK)) {
    await BackgroundTask.unregisterTaskAsync(BACKGROUND_SCAN_TASK);
  }
}
