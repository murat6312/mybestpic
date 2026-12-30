import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

import { upsertVideo } from '../../db/db';
import { lengthStatus } from '../analysis/length';
import { pickMark, whilePicking } from './picking';

const CURSOR_KEYS = {
  [MediaLibrary.AssetField.CREATION_TIME]: 'library.cursor.created',
  [MediaLibrary.AssetField.MODIFICATION_TIME]: 'library.cursor.modified',
} as const;
type CursorField = keyof typeof CURSOR_KEYS;
/** On the very first scan, look this far back. */
const FIRST_SCAN_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
/** Upper bound for one query; queuing is cheap, the analysis queue paces the real work. */
export const QUERY_LIMIT = 500;
const LIMITED_MAX_VIDEOS = 50;

/** A length nobody knows is left to the analysis, which reads it from the video itself. */
const statusFor = (durationMs: number | null) => (durationMs == null ? 'queued' : lengthStatus(durationMs));

export type Access = 'all' | 'limited' | 'none';

export async function videoAccess(request = false): Promise<Access> {
  const response = request
    ? await MediaLibrary.requestPermissionsAsync(false, ['video'])
    : await MediaLibrary.getPermissionsAsync(false, ['video']);
  if (!response.granted) return 'none';
  return response.accessPrivileges === 'limited' ? 'limited' : 'all';
}

/**
 * Oldest first. The comparison is inclusive because Android stores modification times in whole
 * seconds: several videos saved in the same second would otherwise be skipped after a page break.
 * Rows read twice are harmless (the queue ignores known videos). The cursor only moves past rows
 * actually read, so a backlog larger than one query is picked up by the next scan.
 */
async function videosAfter(field: CursorField, now: number) {
  const stored = Number(Storage.getItemSync(CURSOR_KEYS[field]));
  const since = stored > 0 ? stored : now - FIRST_SCAN_WINDOW_MS;
  const rows = await new MediaLibrary.Query()
    .eq(MediaLibrary.AssetField.MEDIA_TYPE, MediaLibrary.MediaType.VIDEO)
    .gte(field, since)
    .orderBy({ key: field, ascending: true })
    .limit(QUERY_LIMIT)
    .exeForMetadata();
  const last = rows.at(-1);
  const lastTime = field === MediaLibrary.AssetField.CREATION_TIME ? last?.creationTime : last?.modificationTime;
  const next = rows.length === QUERY_LIMIT && lastTime != null ? lastTime : now;
  return { rows, commit: () => Storage.setItemSync(CURSOR_KEYS[field], String(next)) };
}

/** With limited access the user hand-picked the visible videos, often old ones: take them all. */
async function allAccessibleVideos() {
  const rows = await new MediaLibrary.Query()
    .eq(MediaLibrary.AssetField.MEDIA_TYPE, MediaLibrary.MediaType.VIDEO)
    .orderBy({ key: MediaLibrary.AssetField.CREATION_TIME, ascending: false })
    .limit(LIMITED_MAX_VIDEOS)
    .exeForMetadata();
  return { rows, commit: () => {} };
}

/**
 * Queues videos recorded OR added/changed since the last scan (saved WhatsApp/AirDrop videos keep
 * an old capture date but get a fresh modification time). With limited access every visible video
 * is queued instead. Returns how many were queued.
 */
export async function scanLibrary({ access = 'all' as Access, now = Date.now() } = {}): Promise<number> {
  const [recorded, changed] =
    access === 'limited'
      ? [await allAccessibleVideos(), { rows: [], commit: () => {} }]
      : await Promise.all([
          videosAfter(MediaLibrary.AssetField.CREATION_TIME, now),
          videosAfter(MediaLibrary.AssetField.MODIFICATION_TIME, now),
        ]);
  const rows = [...new Map([...recorded.rows, ...changed.rows].map((r) => [r.id, r])).values()];

  let queued = 0;
  for (const row of rows) {
    const durationMs = row.duration ?? (await lengthOf(row.id));
    const status = statusFor(durationMs);
    await upsertVideo(row.id, row.creationTime ?? row.modificationTime ?? now, durationMs ?? 0, status);
    if (status === 'queued') queued++;
  }
  recorded.commit();
  changed.commit();
  return queued;
}

/** Below Android 10 the library query leaves the length out; the video's own record still has it. */
async function lengthOf(id: string): Promise<number | null> {
  try {
    return await new MediaLibrary.Asset(id).getDuration();
  } catch (error) {
    console.warn('could not read video length', id, error);
    return null;
  }
}

function removeCopy(uri: string): void {
  try {
    const copy = new File(uri);
    if (copy.exists) copy.delete();
  } catch (error) {
    // The clean-up collects copies that could not be deleted here.
    console.warn('could not delete picker copy', uri, error);
  }
}

/** Lets the user choose videos with the system picker (works without library access). */
export function pickVideos(now = Date.now()): Promise<number> {
  // On iPhone a second picker replaces the first, whose result would then never arrive.
  if (pickMark() === null) return Promise.resolve(0);
  return whilePicking(() => storePicked(now));
}

async function storePicked(now: number): Promise<number> {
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
    // The picker copied the whole video into the cache anyway; nothing points to that copy.
    if (id !== asset.uri) removeCopy(asset.uri);
    await upsertVideo(id, now, asset.duration ?? 0, statusFor(asset.duration ?? null));
  }
  return result.assets.length;
}
