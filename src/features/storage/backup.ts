import { defaultDatabaseDirectory } from 'expo-sqlite';
import { Platform } from 'react-native';

import FrameAnalyzer from '../../../modules/frame-analyzer';

/**
 * Nothing of the app goes into a backup, on either platform. Android: the manifest rules
 * (plugins/withNoBackup.js). iOS backs up Documents by default, so the whole SQLite folder there
 * (analysis database, settings store and their -wal/-shm files) is excluded. A new phone therefore
 * starts with an empty Saved list; the photos saved to the gallery stay with the gallery.
 */
export function keepDatabasesOutOfBackup(): void {
  if (Platform.OS !== 'ios') return;
  try {
    FrameAnalyzer.excludeFromBackup(defaultDatabaseDirectory);
  } catch (error) {
    console.warn('could not keep the databases out of backup', error);
  }
}
