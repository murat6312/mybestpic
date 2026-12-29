/* eslint-disable @typescript-eslint/no-require-imports -- jest mocks need require */
/** The daily digest against a real SQLite database: what it counts and what it says. */
const mockStore = new Map<string, string>();
const mockScheduled: { content: { body: string } }[] = [];
const mockPermission = { granted: true, canAskAgain: true, ios: undefined as { status: number } | undefined };

jest.mock('expo-sqlite', () => require('../../test/fakeSqlite'));
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (k: string) => mockStore.get(k) ?? null,
    setItemSync: (k: string, v: string) => mockStore.set(k, v),
    removeItemSync: (k: string) => mockStore.delete(k),
  },
}));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: () => {},
  scheduleNotificationAsync: async (request: { content: { body: string } }) => {
    mockScheduled.push(request);
  },
  cancelScheduledNotificationAsync: async () => {},
  SchedulableTriggerInputTypes: { DATE: 'date' },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  getPermissionsAsync: async () => mockPermission,
}));

// eslint-disable-next-line import/first
import { saveCandidates, upsertVideo } from '../../db/db';
// eslint-disable-next-line import/first
import { i18n } from '../../i18n/i18n';
// eslint-disable-next-line import/first
import { notificationsAllowed, scheduleDigest } from './notify';

/** A video recorded at `recordedAt`, analysed at `analysedAt` with `frames` frames. */
async function found(id: string, recordedAt: Date, analysedAt: Date, frames: number) {
  jest.setSystemTime(analysedAt);
  await upsertVideo(id, recordedAt.getTime(), 5000);
  await saveCandidates(id, 1, Array.from({ length: frames }, (_, i) => ({ timeMs: i, score: 1, cardPath: `${id}${i}.jpg`, features: {} })));
}

async function digestAt(now: Date): Promise<string | undefined> {
  jest.setSystemTime(now);
  mockScheduled.length = 0;
  await scheduleDigest({ now });
  return mockScheduled.at(-1)?.content.body;
}

beforeAll(() => {
  i18n.locale = 'en';
  mockStore.set('notify.enabled', '1');
  jest.useFakeTimers();
});
afterAll(() => jest.useRealTimers());

it('counts only the frames found since the last digest and names the right days', async () => {
  // Day 1: a video recorded this morning.
  await found('morning', new Date(2026, 11, 22, 9), new Date(2026, 11, 22, 10), 2);
  expect(await digestAt(new Date(2026, 11, 22, 10))).toBe("We picked 2 great frames from today's videos.");

  // Day 2, after day 1's digest went out at 20:30: an old video saved from a chat.
  await found('old', new Date(2024, 5, 1), new Date(2026, 11, 23, 10), 3);
  expect(await digestAt(new Date(2026, 11, 23, 10))).toBe('We picked 3 great frames from your videos.');

  // Later that day the pending digest is refreshed; day 1's unreviewed frames must not come back.
  await found('noon', new Date(2026, 11, 23, 11), new Date(2026, 11, 23, 12), 1);
  expect(await digestAt(new Date(2026, 11, 23, 12))).toBe('We picked 4 great frames from your videos.');

  // Day 3, late night: delivered tomorrow morning, about yesterday's video.
  await found('late', new Date(2026, 11, 24, 23), new Date(2026, 11, 24, 23, 30), 1);
  expect(await digestAt(new Date(2026, 11, 24, 23, 30))).toBe("We picked 1 great frame from yesterday's videos.");
});

describe('whether the daily notification (and with it the background scan) is on', () => {
  afterEach(() => {
    mockStore.set('notify.enabled', '1');
    Object.assign(mockPermission, { granted: true, ios: undefined });
  });

  it('is on when the app switch is on and the phone allows notifications', async () => {
    expect(await notificationsAllowed()).toBe(true);
  });

  it('is off when notifications were turned off in the phone settings, whatever the app switch says', async () => {
    mockPermission.granted = false;
    expect(await notificationsAllowed()).toBe(false);
  });

  it('counts a provisional iPhone permission as allowed', async () => {
    Object.assign(mockPermission, { granted: false, ios: { status: 3 } });
    expect(await notificationsAllowed()).toBe(true);
  });

  it('is off when the app switch is off', async () => {
    mockStore.set('notify.enabled', '0');
    expect(await notificationsAllowed()).toBe(false);
  });
});
