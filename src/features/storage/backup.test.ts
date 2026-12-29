/** The analysis database and the settings store stay out of iPhone backups, like everything on Android. */
import { Platform } from 'react-native';

const mockExcluded: string[] = [];
jest.mock('expo-sqlite', () => ({ defaultDatabaseDirectory: '/var/mobile/Containers/Data/Application/X/Documents/SQLite' }));
jest.mock('../../../modules/frame-analyzer', () => ({
  __esModule: true,
  default: { excludeFromBackup: (path: string) => mockExcluded.push(path) },
}));

// eslint-disable-next-line import/first
import { keepDatabasesOutOfBackup } from './backup';

const originalOs = Platform.OS;
afterEach(() => {
  mockExcluded.length = 0;
  Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
});

it('on iPhone excludes the whole SQLite folder, so the -wal and -shm files go with the databases', () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  keepDatabasesOutOfBackup();
  expect(mockExcluded).toEqual(['/var/mobile/Containers/Data/Application/X/Documents/SQLite']);
});

it('on Android leaves it to the manifest, which already backs up nothing', () => {
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  keepDatabasesOutOfBackup();
  expect(mockExcluded).toEqual([]);
});
