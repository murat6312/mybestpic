import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

import { upsertVideo } from '../../db/db';

const CURSOR_KEYS = {
  [MediaLibrary.AssetField.CREATION_TIME]: 'library.cursor.created',
  [MediaLibrary.AssetField.MODIFICATION_TIME]: 'library.cursor.modified',
} as const;
type CursorField = keyof typeof CURSOR_KEYS;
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

/**
 * Oldest first, one page at a time. The cursor only moves past rows actually read, so a backlog
 * larger than one page is picked up by the next scans instead of being skipped.
 */
async function videosAfter(field: CursorField, now: number) {
  const stored = Number(Storage.getItemSync(CURSOR_KEYS[field]));
  const since = stored > 0 ? stored : now - FIRST_SCAN_WINDOW_MS;
  const rows = await new MediaLibrary.Query()
    .eq(MediaLibrary.AssetField.MEDIA_TYPE, MediaLibrary.MediaType.VIDEO)
    .gt(field, since)
    .orderBy({ key: field, ascending: true })
    .limit(MAX_PER_SCAN)
    .exeForMetadata();
  const last = rows.at(-1);
  const lastTime = field === MediaLibrary.AssetField.CREATION_TIME ? last?.creationTime : last?.modificationTime;
  const next = rows.length === MAX_PER_SCAN && lastTime != null ? lastTime : now;
  return { rows, commit: () => Storage.setItemSync(CURSOR_KEYS[field], String(next)) };
}

/**
 * Queues videos recorded OR added/changed since the last scan (saved WhatsApp/AirDrop videos keep
 * an old capture date but get a fresh modification time). Returns how many were queued.
 */
export async function scanLibrary(now = Date.now()): Promise<number> {
  const [recorded, changed] = await Promise.all([
    videosAfter(MediaLibrary.AssetField.CREATION_TIME, now),
    videosAfter(MediaLibrary.AssetField.MODIFICATION_TIME, now),
  ]);
  const rows = [...new Map([...recorded.rows, ...changed.rows].map((r) => [r.id, r])).values()];

  let queued = 0;
  for (const row of rows) {
    const durationMs = row.duration ?? 0;
    if (durationMs < MIN_DURATION_MS || durationMs > MAX_DURATION_MS) continue;
    await upsertVideo(row.id, row.creationTime ?? row.modificationTime ?? now, durationMs);
    queued++;
  }
  recorded.commit();
  changed.commit();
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
  // A picked asset id can only be opened with full library access; otherwise use the picker's copy.
  const libraryReadable = Platform.OS === 'ios' && (await videoAccess()) === 'all';
  for (const asset of result.assets) {
    // iOS with full access: the library asset keeps date and location and needs no copy.
    const id = libraryReadable && asset.assetId ? `ph://${asset.assetId}` : asset.uri;
    await upsertVideo(id, now, asset.duration ?? 0);
  }
  return result.assets.length;
}
