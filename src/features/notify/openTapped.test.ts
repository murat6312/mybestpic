const mockPush = jest.fn();
let mockLaunchResponse: unknown = null;
let mockListener: ((response: unknown) => void) | null = null;
const mockClear = jest.fn(() => {
  mockLaunchResponse = null;
});

jest.mock('expo-router', () => ({ router: { push: (url: string) => mockPush(url) } }));
jest.mock('expo-notifications', () => ({
  getLastNotificationResponse: () => mockLaunchResponse,
  clearLastNotificationResponse: () => mockClear(),
  addNotificationResponseReceivedListener: (listener: (response: unknown) => void) => {
    mockListener = listener;
    return { remove: () => (mockListener = null) };
  },
}));

// eslint-disable-next-line import/first
import { openTappedNotifications } from './openTapped';

const tap = (url: string) => ({ notification: { request: { content: { data: { url } } } } });

beforeEach(() => {
  mockPush.mockClear();
  mockLaunchResponse = null;
});

it('opens the deck when tapping the notification launched the app', () => {
  mockLaunchResponse = tap('/deck');
  openTappedNotifications();
  expect(mockPush).toHaveBeenCalledWith('/deck');
});

it('does not open the same tap again on the next start', () => {
  mockLaunchResponse = tap('/deck');
  openTappedNotifications()();
  openTappedNotifications();
  expect(mockPush).toHaveBeenCalledTimes(1);
});

it('opens the deck when the notification is tapped while the app runs', () => {
  const stop = openTappedNotifications();
  mockListener?.(tap('/deck'));
  expect(mockPush).toHaveBeenCalledWith('/deck');
  stop();
  expect(mockListener).toBeNull();
});
