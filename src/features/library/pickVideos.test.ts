/* eslint-disable @typescript-eslint/no-require-imports -- jest mocks need require */
/** Videos picked with the system picker: which copy the app keeps, and which it deletes at once. */
import { Platform } from 'react-native';

const mockPicked: { assetId: string | null; uri: string; duration: number }[] = [];
const mockRows = new Map<string, string>();
const mockAccess = { granted: true, accessPrivileges: 'all' };

jest.mock('expo-file-system', () => require('../../test/fakeFileSystem'));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: async () => ({ canceled: false, assets: mockPicked }),
}));
jest.mock('expo-media-library', () => ({
  getPermissionsAsync: async () => mockAccess,
  AssetField: { CREATION_TIME: 'creationTime', MODIFICATION_TIME: 'modificationTime' },
}));
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: {} }));
jest.mock('../../db/db', () => ({
  upsertVideo: async (id: string, _createdAt: number, _durationMs: number, status: string) => {
    mockRows.set(id, status);
  },
}));

// eslint-disable-next-line import/first
import { disk as mockDisk } from '../../test/fakeFileSystem';
// eslint-disable-next-line import/first
import { pickVideos } from './library';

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
