/* eslint-disable @typescript-eslint/no-require-imports -- jest mocks need require */
/** The app's own files (cards, picker copies) against a real SQLite database and a fake disk. */
jest.mock('expo-sqlite', () => require('../../test/fakeSqlite'));
jest.mock('expo-file-system', () => require('../../test/fakeFileSystem'));
const mockStore = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (k: string) => mockStore.get(k) ?? null,
    setItemSync: (k: string, v: string) => mockStore.set(k, v),
    removeItemSync: (k: string) => mockStore.delete(k),
  },
}));
jest.mock('../../../modules/frame-analyzer', () => ({ __esModule: true, default: { cardsDirectory: 'file:///cards/' } }));

// eslint-disable-next-line import/first
import * as dbModule from '../../db/db';
// eslint-disable-next-line import/first
import { db, deck, listVideos, queuedVideos, recordSwipe, saveCandidates, upsertVideo } from '../../db/db';
// eslint-disable-next-line import/first
import { disk as mockDisk, modified as mockModified } from '../../test/fakeFileSystem';
// eslint-disable-next-line import/first
import { recentErrors, recordError } from '../errors/errorLog';
// eslint-disable-next-line import/first
import { whilePicking } from '../library/picking';
// eslint-disable-next-line import/first
import { cleanUp, clearAnalysisData, storageUsed } from './cleanup';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 24, 12);
const card = (name: string) => `file:///cards/${name}`;

/** A video analysed `analysedDaysAgo` days ago with one card per name. */
async function analysed(assetId: string, cards: string[], analysedDaysAgo = 0) {
  await upsertVideo(assetId, NOW - 400 * DAY, 5000);
  jest.setSystemTime(NOW - analysedDaysAgo * DAY);
  await saveCandidates(assetId, 1, cards.map((cardPath, i) => ({ timeMs: i * 1000, score: 1, cardPath, features: {} })));
  for (const name of cards) mockDisk.set(card(name), 200_000);
  jest.setSystemTime(NOW);
}

async function swipe(cardPath: string, decision: 'left' | 'right', daysAgo: number) {
  const row = (await deck()).find((c) => c.card_path === cardPath)!;
  jest.setSystemTime(NOW - daysAgo * DAY);
  await recordSwipe(row.id, decision, 0, decision === 'right' ? 'gallery-1' : null);
  jest.setSystemTime(NOW);
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  db().execSync('DELETE FROM swipes; DELETE FROM candidates; DELETE FROM videos;');
  mockDisk.clear();
  mockModified.clear();
});
afterEach(() => jest.useRealTimers());

it('deletes the card of a frame skipped more than a day ago, keeps recent skips and kept frames', async () => {
  await analysed('content://v/1', ['old-skip.jpg', 'new-skip.jpg', 'kept.jpg', 'waiting.jpg']);
  await swipe('old-skip.jpg', 'left', 2);
  await swipe('new-skip.jpg', 'left', 0);
  await swipe('kept.jpg', 'right', 2);

  await cleanUp(NOW);

  expect([...mockDisk.keys()].sort()).toEqual([card('kept.jpg'), card('new-skip.jpg'), card('waiting.jpg')]);
});

it('drops frames nobody reviewed within 30 days and hides their video', async () => {
  await analysed('content://v/old', ['stale.jpg'], 31);
  await analysed('content://v/new', ['fresh.jpg'], 29);

  await cleanUp(NOW);

  expect([...mockDisk.keys()]).toEqual([card('fresh.jpg')]);
  expect((await deck()).map((c) => c.card_path)).toEqual(['fresh.jpg']);
  expect((await listVideos()).map((v) => v.asset_id)).toEqual(['content://v/new']);
});

it('deletes the copy of a picked video once its frames are all reviewed', async () => {
  const done = 'file:///cache/ImagePicker/done.mp4';
  const waiting = 'file:///cache/ImagePicker/waiting.mp4';
  mockDisk.set(done, 30_000_000);
  mockDisk.set(waiting, 30_000_000);
  await analysed(done, ['a.jpg']);
  await analysed(waiting, ['b.jpg']);
  await swipe('a.jpg', 'right', 2);

  await cleanUp(NOW);

  expect(mockDisk.has(done)).toBe(false);
  expect(mockDisk.has(waiting)).toBe(true);
});

it('collects picker copies no video points to once they are a day old, and keeps copies in use', async () => {
  // iOS with full access analyses the library asset; a copy the picker wrote anyway belongs to nobody.
  const old = 'file:///cache/ImagePicker/old-orphan.mov';
  const fresh = 'file:///cache/ImagePicker/just-picked.mov';
  const inUse = 'file:///cache/ImagePicker/in-use.mov';
  for (const [uri, age] of [[old, 2 * DAY], [fresh, 60 * 60 * 1000], [inUse, 5 * DAY]] as const) {
    mockDisk.set(uri, 30_000_000);
    mockModified.set(uri, NOW - age);
  }
  await upsertVideo(inUse, NOW, 5000);

  await cleanUp(NOW);

  expect(mockDisk.has(old)).toBe(false);
  expect(mockDisk.has(fresh)).toBe(true);
  expect(mockDisk.has(inUse)).toBe(true);
});

it('keeps picker copies, whatever their date, while a pick is still storing its videos', async () => {
  // A copy can carry the original video's date, and its video row is stored only after the picker closes.
  const copy = 'file:///cache/ImagePicker/being-stored.mov';
  mockDisk.set(copy, 30_000_000);
  mockModified.set(copy, NOW - 400 * DAY);

  await whilePicking(() => cleanUp(NOW));

  expect(mockDisk.has(copy)).toBe(true);
});

it('keeps the copy of a pick that starts and ends while the clean-up reads which copies are in use', async () => {
  const copy = 'file:///cache/ImagePicker/stored-meanwhile.mov';
  mockDisk.set(copy, 30_000_000);
  mockModified.set(copy, NOW - 400 * DAY);
  const read = dbModule.pickedCopies;
  jest.spyOn(dbModule, 'pickedCopies').mockImplementationOnce(async () => {
    const rows = await read(); // read before the pick stores its video
    await whilePicking(() => upsertVideo(copy, NOW, 5000));
    return rows;
  });

  await cleanUp(NOW);

  expect(mockDisk.has(copy)).toBe(true);
});

it('Delete analysis data keeps a video a pick stored while it read the copies, and that video is still analysed', async () => {
  const copy = 'file:///cache/ImagePicker/picked-during-clear.mov';
  mockDisk.set(copy, 30_000_000);
  const read = dbModule.pickedCopiesUpTo;
  jest.spyOn(dbModule, 'pickedCopiesUpTo').mockImplementationOnce(async () => {
    const rows = await read();
    await whilePicking(() => upsertVideo(copy, NOW, 5000));
    return rows;
  });

  await clearAnalysisData();
  expect(mockDisk.has(copy)).toBe(true);
  expect((await queuedVideos()).map((v) => v.asset_id)).toContain(copy);

  await cleanUp(NOW);
  expect(mockDisk.has(copy)).toBe(true);
});

it('finds a copy by its name when the stored path is from an older app container', async () => {
  // iOS can move the app's folder on an update; the copies move with it, the stored paths do not.
  const stored = 'file:///old-container/cache/ImagePicker/moved.mov';
  const actual = 'file:///cache/ImagePicker/moved.mov';
  mockDisk.set(actual, 30_000_000);
  await analysed(stored, ['m.jpg']);
  expect(await storageUsed()).toBe(30_000_000 + 200_000);

  await swipe('m.jpg', 'left', 2);
  await cleanUp(NOW);
  expect(mockDisk.has(actual)).toBe(false);
});

it('Delete analysis data deletes a copy whose stored path is from an older app container', async () => {
  const actual = 'file:///cache/ImagePicker/moved-too.mov';
  mockDisk.set(actual, 30_000_000);
  await analysed('file:///old-container/cache/ImagePicker/moved-too.mov', ['n.jpg']);

  // While picking, only the lookup by name can find this copy.
  await whilePicking(() => clearAnalysisData());

  expect(mockDisk.has(actual)).toBe(false);
});

it('Delete analysis data also empties the picker folder and counts it in the space used', async () => {
  const orphan = 'file:///cache/ImagePicker/orphan.mov';
  mockDisk.set(orphan, 40_000_000);
  mockModified.set(orphan, NOW);
  expect(await storageUsed()).toBe(40_000_000);

  await clearAnalysisData();

  expect(mockDisk.has(orphan)).toBe(false);
  expect(await storageUsed()).toBe(0);
});

it('clears all analysis data without analysing the same videos again', async () => {
  const picked = 'file:///cache/ImagePicker/p.mp4';
  mockDisk.set(picked, 30_000_000);
  await analysed('content://v/1', ['a.jpg', 'b.jpg']);
  await analysed(picked, ['c.jpg']);
  await swipe('a.jpg', 'right', 0);
  mockDisk.set(card('orphan.jpg'), 100);
  recordError(new Error('render failed'));
  expect(await storageUsed()).toBe(30_000_000 + 3 * 200_000 + 100);

  await clearAnalysisData();

  expect(mockDisk.size).toBe(0);
  expect(recentErrors()).toEqual([]);
  expect(await storageUsed()).toBe(0);
  expect(await deck()).toEqual([]);
  expect(await listVideos()).toEqual([]);
  await upsertVideo('content://v/1', NOW, 5000);
  expect(await queuedVideos()).toEqual([]);
});

it('survives two catch-ups cleaning up at the same time', async () => {
  // App start and returning to the foreground both run a catch-up; they finish together.
  await analysed('content://v/old', ['stale.jpg'], 31);
  await analysed('content://v/other', ['other.jpg'], 31);
  await expect(Promise.all([cleanUp(NOW), cleanUp(NOW), clearAnalysisData()])).resolves.toBeDefined();
  expect(mockDisk.size).toBe(0);
});
