/** The background scan: it runs only while the daily notification it serves can actually be shown. */
const mockCalls: string[] = [];
const mockState = { allowed: true, access: 'all' };

jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-background-task', () => ({ BackgroundTaskResult: { Success: 1, Failed: 2 } }));
jest.mock('../library/library', () => ({
  videoAccess: async () => mockState.access,
  scanLibrary: async () => mockCalls.push('scan'),
}));
jest.mock('../notify/notify', () => ({
  notificationsAllowed: async () => mockState.allowed,
  scheduleDigest: async () => mockCalls.push('digest'),
}));
jest.mock('./queue', () => ({ processQueue: async () => mockCalls.push('analyse') }));

// eslint-disable-next-line import/first
import * as TaskManager from 'expo-task-manager';
// eslint-disable-next-line import/first
import './background';

/** The task body the module registered at load time. */
const mockTask = (TaskManager.defineTask as jest.Mock).mock.calls[0][1] as () => Promise<unknown>;

beforeEach(() => {
  mockCalls.length = 0;
  Object.assign(mockState, { allowed: true, access: 'all' });
});

it('scans, analyses and schedules the digest while notifications are allowed and all videos are readable', async () => {
  await mockTask();
  expect(mockCalls).toEqual(['scan', 'analyse', 'digest']);
});

it('with notifications off in the phone settings neither scans nor analyses, and only takes back a pending summary', async () => {
  // The phone would drop that summary, yet it would count as delivered.
  mockState.allowed = false;
  await mockTask();
  expect(mockCalls).toEqual(['digest']);
});

it('does nothing with access to selected videos only', async () => {
  mockState.access = 'limited';
  await mockTask();
  expect(mockCalls).toEqual([]);
});
