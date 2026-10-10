import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

import { upsertVideo } from '../../db/db';

const LAST_SCAN_KEY = 'library.lastScanMs';
/** On the very first scan, look this far back. */
const FIRST_SCAN_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_PER_SCAN = 20;
const MIN_DURATION_MS = 1500;
const MAX_DURATION_MS = 10 * 60 * 1000;

export type Access = 'all' | 'limited' | 'none';

export async function videoAccess(request = false): Promise<Access> {
  const response = request
    ? await MediaLibrary.requestPermissionsAsync(false, ['video'])
    : await MediaLibrary.getPermissionsAsync(false, ['video']);
  if (!response.granted) return 'none';
  return response.accessPrivileges === 'limited' ? 'limited' : 'all';
}

/** Queues videos recorded since the last scan. Returns how many were queued. */
export async function scanLibrary(now = Date.now()): Promise<number> {
  const stored = Number(Storage.getItemSync(LAST_SCAN_KEY));
  const since = stored > 0 ? stored : now - FIRST_SCAN_WINDOW_MS;
  const rows = await new MediaLibrary.Query()
    .eq(MediaLibrary.AssetField.MEDIA_TYPE, MediaLibrary.MediaType.VIDEO)
    .gt(MediaLibrary.AssetField.CREATION_TIME, since)
    .orderBy({ key: MediaLibrary.AssetField.CREATION_TIME, ascending: false })
    .limit(MAX_PER_SCAN)
    .exeForMetadata();

  let queued = 0;
  for (const row of rows) {
    const durationMs = row.duration ?? 0;
    if (durationMs < MIN_DURATION_MS || durationMs > MAX_DURATION_MS) continue;
    await upsertVideo(row.id, row.creationTime ?? row.modificationTime ?? now, durationMs);
    queued++;
  }
  Storage.setItemSync(LAST_SCAN_KEY, String(now));
  return queued;
}

/** Lets the user choose videos with the system picker (works without library access). */
export async function pickVideos(now = Date.now()): Promise<number> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'],
    allowsMultipleSelection: true,
    selectionLimit: 10,
  });
  if (result.canceled) return 0;
  for (const asset of result.assets) {
    // iOS: prefer the library asset (keeps date/location, no copy). Android: the picker's local copy.
    const id = Platform.OS === 'ios' && asset.assetId ? `ph://${asset.assetId}` : asset.uri;
    await upsertVideo(id, now, asset.duration ?? 0);
  }
  return result.assets.length;
}
