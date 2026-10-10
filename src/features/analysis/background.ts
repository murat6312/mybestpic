import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { scanLibrary, videoAccess } from '../library/library';
import { notifyBestMoments } from '../notify/notify';
import { processQueue } from './queue';

export const BACKGROUND_SCAN_TASK = 'mybestpic-background-scan';

// Must run at module scope (imported from the app entry) so headless launches find the task.
TaskManager.defineTask(BACKGROUND_SCAN_TASK, async () => {
  try {
    if ((await videoAccess()) !== 'all') return BackgroundTask.BackgroundTaskResult.Success;
    await scanLibrary();
    const found = await processQueue();
    await notifyBestMoments(found);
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
