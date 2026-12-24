const mockStore = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (k: string) => mockStore.get(k) ?? null,
    setItemSync: (k: string, v: string) => mockStore.set(k, v),
  },
}));

// eslint-disable-next-line import/first
import { recentErrors, recordError } from './errorLog';

it('keeps the five most recent errors, newest first', () => {
  for (let i = 1; i <= 7; i++) recordError(new Error(`error ${i}`), i);
  expect(recentErrors().map((e) => e.message)).toEqual(['error 7', 'error 6', 'error 5', 'error 4', 'error 3']);
});

it('survives an unreadable log', () => {
  mockStore.set('errors.recent', '{broken');
  recordError(new Error('after'), 1);
  expect(recentErrors().map((e) => e.message)).toEqual(['after']);
});
