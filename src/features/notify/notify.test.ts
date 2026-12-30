/* eslint-disable @typescript-eslint/no-require-imports -- jest mocks need require */
/** The daily digest against a real SQLite database: what it counts and what it says. */
const mockStore = new Map<string, string>();
const mockScheduled: { content: { body: string } }[] = [];
const mockPermission = { granted: true, canAskAgain: true, ios: undefined as { status: number } | undefined };
/** What the system prompt answers; null = the test fails if the prompt is shown. */
const mockPrompt = { answer: null as typeof mockPermission | null, shown: 0 };
/** The app's notification category as the phone keeps it (null = not created yet). */
const mockChannel = { current: { importance: 4 } as { importance: number } | null, created: 0 };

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
  cancelScheduledNotificationAsync: async () => {
    mockScheduled.length = 0;
  },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  getPermissionsAsync: async () => mockPermission,
  requestPermissionsAsync: async () => {
    mockPrompt.shown++;
    if (!mockPrompt.answer) throw new Error('the permission prompt was shown');
    Object.assign(mockPermission, mockPrompt.answer);
    return mockPermission;
  },
  setNotificationChannelAsync: async () => {
    mockChannel.created++;
    // Android keeps a category the user changed as it is.
    mockChannel.current ??= { importance: 4 };
    return mockChannel.current;
  },
  getNotificationChannelAsync: async () => mockChannel.current,
  AndroidImportance: { DEFAULT: 5, NONE: 2 },
}));

// eslint-disable-next-line import/first
import { saveCandidates, upsertVideo } from '../../db/db';
// eslint-disable-next-line import/first
import { i18n } from '../../i18n/i18n';
// eslint-disable-next-line import/first
import { Platform } from 'react-native';
// eslint-disable-next-line import/first
import { disableNotifications, notificationsAllowed, scheduleDigest, switchNotificationsOn } from './notify';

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
afterEach(() => {
  Object.assign(mockPermission, { granted: true, canAskAgain: true, ios: undefined });
  mockStore.set('notify.enabled', '1');
  mockPrompt.answer = null;
});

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

it('schedules no summary while the phone blocks notifications, so those frames go into the first one after', async () => {
  mockPermission.granted = false; // the app switch stays on
  await found('unseen', new Date(2026, 11, 26, 9), new Date(2026, 11, 26, 10), 2);
  expect(await digestAt(new Date(2026, 11, 26, 10))).toBeUndefined();

  // The next day the phone allows notifications again.
  mockPermission.granted = true;
  await found('allowed', new Date(2026, 11, 27, 9), new Date(2026, 11, 27, 10), 1);
  expect(await digestAt(new Date(2026, 11, 27, 10))).toMatch(/^We picked 3 great frames /);
});

it('takes back a pending summary once the phone blocks notifications, so its frames go into the next one', async () => {
  await found('before-block', new Date(2026, 11, 28, 13), new Date(2026, 11, 28, 13, 30), 2);
  expect(await digestAt(new Date(2026, 11, 28, 14))).toMatch(/^We picked 2 great frames /);

  // The phone blocks notifications before the 20:30 summary goes out; the phone would drop it.
  mockPermission.granted = false;
  await found('during-block', new Date(2026, 11, 28, 15), new Date(2026, 11, 28, 16), 3);
  jest.setSystemTime(new Date(2026, 11, 28, 16));
  await scheduleDigest({ now: new Date(2026, 11, 28, 16) });
  expect(mockScheduled).toEqual([]);

  // Allowed again the next morning: nothing found since, but the 5 unannounced frames are still owed.
  mockPermission.granted = true;
  expect(await digestAt(new Date(2026, 11, 29, 10))).toMatch(/^We picked 5 great frames /);
});

it('a "Don\'t Allow" in the prompt also takes back a pending summary, so its frames are not lost', async () => {
  await found('before-refusal', new Date(2026, 11, 30, 13), new Date(2026, 11, 30, 13, 30), 2);
  expect(await digestAt(new Date(2026, 11, 30, 14))).toMatch(/^We picked 2 great frames /);

  // Revoked in the phone settings (the phone can still ask), then refused when the switch asked again.
  Object.assign(mockPermission, { granted: false, canAskAgain: true });
  mockPrompt.answer = { granted: false, canAskAgain: true, ios: undefined };
  expect(await switchNotificationsOn()).toBe('denied');
  jest.setSystemTime(new Date(2026, 11, 30, 15));
  await scheduleDigest({ now: new Date(2026, 11, 30, 15), allowImmediate: false });
  expect(mockScheduled).toEqual([]);

  // The next day the switch goes on again and the phone allows it.
  mockPrompt.answer = { granted: true, canAskAgain: true, ios: undefined };
  expect(await switchNotificationsOn()).toBe('granted');
  expect(await digestAt(new Date(2026, 11, 31, 10))).toMatch(/^We picked 2 great frames /);
});

it('turning the switch off and on again keeps the count to frames the last summary did not announce', async () => {
  await found('announced', new Date(2027, 0, 1, 9), new Date(2027, 0, 1, 9, 30), 3);
  expect(await digestAt(new Date(2027, 0, 1, 10))).toMatch(/^We picked 3 great frames /);
  await found('new', new Date(2027, 0, 2, 13), new Date(2027, 0, 2, 13, 30), 1);
  expect(await digestAt(new Date(2027, 0, 2, 14))).toMatch(/^We picked 1 great frame /);

  jest.setSystemTime(new Date(2027, 0, 2, 15));
  await disableNotifications();
  jest.setSystemTime(new Date(2027, 0, 2, 16));
  mockPrompt.answer = { granted: true, canAskAgain: true, ios: undefined };
  expect(await switchNotificationsOn()).toBe('granted');
  expect(await digestAt(new Date(2027, 0, 2, 17))).toMatch(/^We picked 1 great frame /);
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

describe('turning the switch on in Settings', () => {
  const originalOs = Platform.OS;
  beforeEach(() => {
    mockStore.set('notify.enabled', '0');
    Object.assign(mockPrompt, { answer: null, shown: 0 });
    Object.assign(mockChannel, { current: { importance: 4 }, created: 0 });
  });
  afterEach(() => {
    Object.assign(mockPermission, { granted: true, canAskAgain: true, ios: undefined });
    mockStore.set('notify.enabled', '1');
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('asks while the phone still can, and a "Don\'t Allow" there is just a no', async () => {
    // iOS reports canAskAgain = false right after the first refusal: that must not send the user to the phone's settings.
    Object.assign(mockPermission, { granted: false, canAskAgain: true });
    mockPrompt.answer = { granted: false, canAskAgain: false, ios: undefined };
    expect(await switchNotificationsOn()).toBe('denied');
    expect(mockPrompt.shown).toBe(1);
    expect(await notificationsAllowed()).toBe(false);
  });

  it('once only the phone settings can allow them, keeps the choice so they start as soon as the phone allows them', async () => {
    Object.assign(mockPermission, { granted: false, canAskAgain: false });
    expect(await switchNotificationsOn()).toBe('blocked');
    expect(mockPrompt.shown).toBe(0);
    expect(await notificationsAllowed()).toBe(false);
    mockPermission.granted = true; // allowed in the phone's settings, back in the app
    expect(await notificationsAllowed()).toBe(true);
  });

  it("on Android counts the app's notification category turned off in the phone settings as off", async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockStore.set('notify.enabled', '1');
    mockChannel.current = { importance: 2 };
    expect(await notificationsAllowed()).toBe(false);
    mockStore.set('notify.enabled', '0');
    expect(await switchNotificationsOn()).toBe('blocked');
    expect(mockPrompt.shown).toBe(0);
    mockChannel.current = { importance: 4 };
    expect(await notificationsAllowed()).toBe(true);
  });

  it("on Android 12 and older creates the app's category before sending the user to the phone settings", async () => {
    // Otherwise summaries would go to a fallback category the app does not check.
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    Object.assign(mockPermission, { granted: false, canAskAgain: false });
    mockChannel.current = null;
    expect(await switchNotificationsOn()).toBe('blocked');
    expect(mockChannel.created).toBe(1);
    mockPermission.granted = true;
    expect(await notificationsAllowed()).toBe(true);
    mockChannel.current = { importance: 2 };
    expect(await notificationsAllowed()).toBe(false);
  });

  it('on Android sends the user to the phone settings after an "Allow" while the category is still off', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    Object.assign(mockPermission, { granted: false, canAskAgain: true });
    mockChannel.current = { importance: 2 };
    mockPrompt.answer = { granted: true, canAskAgain: true, ios: undefined };
    expect(await switchNotificationsOn()).toBe('blocked');
    expect(mockPrompt.shown).toBe(1);
    expect(await notificationsAllowed()).toBe(false);
  });
});
