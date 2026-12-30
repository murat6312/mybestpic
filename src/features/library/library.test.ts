/**
 * Library scan against a fake media store that behaves like Android's: modification times are
 * stored in whole seconds, so many videos saved in the same second share one value.
 */
type Row = { id: string; creationTime: number; modificationTime: number; duration: number | null };

const mockRows: Row[] = [];
const mockStore = new Map<string, string>();
const mockQueued = new Set<string>();
const mockStatus = new Map<string, string>();
/** Lengths only the video itself knows (Android 9 and older leave them out of the query). */
const mockLengths = new Map<string, number>();

jest.mock('expo-media-library', () => {
  const AssetField = { CREATION_TIME: 'creationTime', MODIFICATION_TIME: 'modificationTime', MEDIA_TYPE: 'mediaType' };
  class Query {
    private field = '';
    private since = -Infinity;
    private inclusive = false;
    private max = Infinity;
    eq() { return this; }
    orderBy() { return this; }
    gt(field: string, value: number) { this.field = field; this.since = value; this.inclusive = false; return this; }
    gte(field: string, value: number) { this.field = field; this.since = value; this.inclusive = true; return this; }
    limit(n: number) { this.max = n; return this; }
    async exeForMetadata() {
      // Android compares modification times in seconds.
      const unit = this.field === 'modificationTime' ? 1000 : 1;
      const key = (r: Row) => Math.floor((r as never)[this.field] / unit);
      const since = Math.floor(this.since / unit);
      return mockRows
        .filter((r) => (this.inclusive ? key(r) >= since : key(r) > since))
        .sort((a, b) => key(a) - key(b))
        .slice(0, this.max)
        .map((r) => ({ ...r, mediaType: 'video' }));
    }
  }
  class Asset {
    assetId: string;
    constructor(assetId: string) {
      this.assetId = assetId;
    }
    async getDuration() {
      return mockLengths.get(this.assetId) ?? null;
    }
  }
  return { AssetField, MediaType: { VIDEO: 'video' }, Query, Asset };
});
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (k: string) => mockStore.get(k) ?? null,
    setItemSync: (k: string, v: string) => mockStore.set(k, v),
  },
}));
jest.mock('expo-image-picker', () => ({}));
jest.mock('../../db/db', () => ({
  upsertVideo: async (id: string, _createdAt: number, _durationMs: number, status = 'queued') => {
    mockStatus.set(id, status);
    if (status === 'queued') mockQueued.add(id);
  },
}));

// eslint-disable-next-line import/first
import { scanLibrary } from './library';

const NOW = Date.UTC(2026, 9, 11, 12, 0, 0);
const OLD = Date.UTC(2020, 4, 6);

function addClips(count: number, modifiedAt: number, prefix: string) {
  for (let i = 0; i < count; i++) {
    // Copies made within one second: same whole-second modification time, different ms.
    mockRows.push({ id: `${prefix}${i}`, creationTime: OLD, modificationTime: modifiedAt + i, duration: 10_000 });
  }
}

beforeEach(() => {
  mockRows.length = 0;
  mockStore.clear();
  mockQueued.clear();
  mockStatus.clear();
  mockLengths.clear();
});

it('leaves a video whose length nobody knows to the analysis instead of calling it too short', async () => {
  const id = 'content://media/external/video/media/16';
  mockRows.push({ id, creationTime: OLD, modificationTime: NOW - 60_000, duration: null });
  await scanLibrary({ now: NOW });
  expect(mockStatus.get(id)).toBe('queued');
});

it('on Android 9 and older, where the query gives no length, reads it from the video instead of calling it too short', async () => {
  const id = 'content://media/external/video/media/15';
  mockRows.push({ id, creationTime: OLD, modificationTime: NOW - 60_000, duration: null });
  mockLengths.set(id, 18_894);
  await scanLibrary({ now: NOW });
  expect(mockStatus.get(id)).toBe('queued');
});

it('queues every clip saved in the same second, even when they arrive between scans', async () => {
  addClips(5, NOW - 60_000, 'a');
  await scanLibrary({ now: NOW });
  // 25 more copies saved in the same second, all after the cursor.
  addClips(25, NOW + 5_000, 'b');
  await scanLibrary({ now: NOW + 10_000 });
  expect(mockQueued.size).toBe(30);
});

it('does not miss same-second clips when the cursor lands on that second', async () => {
  addClips(25, NOW - 500, 'c');
  // Cursor stored exactly at the second the clips share.
  mockStore.set('library.cursor.modified', String(NOW - 400));
  mockStore.set('library.cursor.created', String(NOW));
  await scanLibrary({ now: NOW });
  expect(mockQueued.size).toBe(25);
});

it('lists clips that are too short or too long without analysing them', async () => {
  mockRows.push({ id: 'short', creationTime: NOW - 1, modificationTime: NOW - 1, duration: 800 });
  mockRows.push({ id: 'long', creationTime: NOW - 1, modificationTime: NOW - 1, duration: 11 * 60_000 });
  mockRows.push({ id: 'ok', creationTime: NOW - 1, modificationTime: NOW - 1, duration: 5_000 });
  await scanLibrary({ now: NOW });
  expect([...mockQueued]).toEqual(['ok']);
  expect(Object.fromEntries(mockStatus)).toEqual({ short: 'too_short', long: 'too_long', ok: 'queued' });
});
