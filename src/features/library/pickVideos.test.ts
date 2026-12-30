/* eslint-disable @typescript-eslint/no-require-imports -- jest mocks need require */
/** Videos picked with the system picker: which copy the app keeps, and which it deletes at once. */
import { Platform } from 'react-native';

const mockPicked: { assetId: string | null; uri: string; duration: number }[] = [];
const mockRows = new Map<string, string>();
const mockAccess = { granted: true, accessPrivileges: 'all' };
/** Whether a pick was marked as running, seen from inside the picker and from each stored video. */
const mockSeen: boolean[] = [];
const mockPicker = { fails: false, launches: 0, wait: Promise.resolve() };

jest.mock('expo-file-system', () => require('../../test/fakeFileSystem'));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: async () => {
    mockSeen.push(require('./picking').pickMark() === null);
    mockPicker.launches++;
    await mockPicker.wait;
    if (mockPicker.fails) throw new Error('picker failed');
    return { canceled: false, assets: mockPicked };
  },
}));
jest.mock('expo-media-library', () => ({
  getPermissionsAsync: async () => mockAccess,
  AssetField: { CREATION_TIME: 'creationTime', MODIFICATION_TIME: 'modificationTime' },
}));
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: {} }));
jest.mock('../../db/db', () => ({
  upsertVideo: async (id: string, _createdAt: number, _durationMs: number, status: string) => {
    mockSeen.push(require('./picking').pickMark() === null);
    mockRows.set(id, status);
  },
}));

// eslint-disable-next-line import/first
import { disk as mockDisk } from '../../test/fakeFileSystem';
// eslint-disable-next-line import/first
import { pickVideos } from './library';
// eslint-disable-next-line import/first
import { pickMark } from './picking';

const COPY = 'file:///cache/ImagePicker/IMG_0001.mov';
const originalOs = Platform.OS;

function pick(os: 'ios' | 'android', access: 'all' | 'limited') {
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
  mockAccess.accessPrivileges = access;
  mockPicked.splice(0, mockPicked.length, { assetId: 'ABC/L0/001', uri: COPY, duration: 8000 });
  mockDisk.set(COPY, 50_000_000);
  return pickVideos();
}

beforeEach(() => {
  mockRows.clear();
  mockDisk.clear();
  mockSeen.length = 0;
  Object.assign(mockPicker, { fails: false, launches: 0, wait: Promise.resolve() });
});
afterAll(() => Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true }));

it('on iPhone with full access reads the library video and deletes the copy the picker made', async () => {
  await pick('ios', 'all');
  expect([...mockRows.keys()]).toEqual(['ph://ABC/L0/001']);
  expect(mockDisk.has(COPY)).toBe(false);
});

it('on iPhone with selected videos only keeps the copy, because the library video cannot be opened', async () => {
  await pick('ios', 'limited');
  expect([...mockRows.keys()]).toEqual([COPY]);
  expect(mockDisk.has(COPY)).toBe(true);
});

it('on Android keeps the copy and analyses it', async () => {
  await pick('android', 'all');
  expect([...mockRows.keys()]).toEqual([COPY]);
  expect(mockDisk.has(COPY)).toBe(true);
});

it('marks the pick as running from the picker until its last video is stored, so the clean-up keeps the copies', async () => {
  await pick('android', 'all');
  expect(mockSeen).toEqual([true, true]);
  expect(pickMark()).not.toBeNull();
});

it('ends the mark even when the picker fails', async () => {
  mockPicker.fails = true;
  await expect(pick('android', 'all')).rejects.toThrow('picker failed');
  expect(pickMark()).not.toBeNull();
});

it('opens no second picker while one is open, so a double tap cannot leave a pick that never ends', async () => {
  // On iPhone a second picker replaces the first, whose result then never arrives.
  let close = () => {};
  mockPicker.wait = new Promise<void>((resolve) => (close = resolve));
  const first = pick('android', 'all');
  expect(await pickVideos()).toBe(0);
  close();
  expect(await first).toBe(1);
  expect(mockPicker.launches).toBe(1);
  expect(pickMark()).not.toBeNull();
});
