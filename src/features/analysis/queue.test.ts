/* eslint-disable @typescript-eslint/no-require-imports -- jest mocks and fresh module registries need require */
/**
 * Analysis queue against a real SQLite database. A "launch" re-imports the app's modules while the
 * database stays, which is what happens when the process dies and the user opens the app again.
 */
jest.mock('expo-sqlite', () => require('../../test/fakeSqlite'));
jest.mock('../../../modules/frame-analyzer', () => ({
  __esModule: true,
  default: { addListener: () => ({ remove: () => {} }), renderCard: async () => 'card.jpg' },
}));
const mockAnalyze = jest.fn();
jest.mock('./analyzeVideo', () => ({ analyzeVideo: (id: string) => mockAnalyze(id) }));

// eslint-disable-next-line import/first
import { resetDatabases } from '../../test/fakeSqlite';

type App = { queue: typeof import('./queue'); db: typeof import('../../db/db') };

function launch(): App {
  let app!: App;
  jest.isolateModules(() => {
    app = { queue: require('./queue'), db: require('../../db/db') };
  });
  return app;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const neverEnds = () => new Promise(() => {});
const noFrames = () => Promise.resolve({ best: [], elapsedMs: 1 });

beforeEach(() => {
  resetDatabases();
  mockAnalyze.mockReset();
});

it('skips a video that killed the app twice and still analyses the others', async () => {
  let app = launch();
  await app.db.upsertVideo('broken', 2000, 5000);
  await app.db.upsertVideo('fine', 1000, 5000);

  // The newest video is analysed first; the process dies while it is being read, twice.
  mockAnalyze.mockImplementation((id: string) => (id === 'broken' ? neverEnds() : noFrames()));
  app.queue.processQueue();
  await settle();
  app = launch();
  app.queue.processQueue();
  await settle();

  mockAnalyze.mockReset();
  mockAnalyze.mockImplementation(noFrames);
  app = launch();
  await app.queue.processQueue();

  expect(mockAnalyze.mock.calls).toEqual([['fine']]);
  const status = Object.fromEntries((await app.db.listVideos()).map((v) => [v.asset_id, v.status]));
  expect(status).toEqual({ broken: 'failed', fine: 'done' });
});

it('lists a video the analysis found too long, without frames', async () => {
  const app = launch();
  await app.db.upsertVideo('long', 1000, 0);
  mockAnalyze.mockResolvedValue({ best: [], elapsedMs: 1, outOfRange: 'too_long' });
  await app.queue.processQueue();
  expect((await app.db.listVideos()).map((v) => v.status)).toEqual(['too_long']);
});

it('also analyses a video stored while another run was going', async () => {
  const app = launch();
  await app.db.upsertVideo('found', 2000, 5000);
  let release!: (value: unknown) => void;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  mockAnalyze.mockImplementation((id: string) => (id === 'found' ? held.then(noFrames) : noFrames()));
  const scanRun = app.queue.processQueue();
  while (!mockAnalyze.mock.calls.length) await settle();

  // A pick stored while the first video is being analysed.
  await app.db.upsertVideo('picked', 1000, 5000);
  const pickRun = app.queue.processQueue();
  release(undefined);
  await Promise.all([scanRun, pickRun]);

  expect(mockAnalyze.mock.calls).toEqual([['found'], ['picked']]);
});

it('retries a video interrupted only once', async () => {
  let app = launch();
  await app.db.upsertVideo('slow', 1000, 5000);
  mockAnalyze.mockImplementation(neverEnds);
  app.queue.processQueue();
  await settle();

  mockAnalyze.mockReset();
  mockAnalyze.mockImplementation(noFrames);
  app = launch();
  await app.queue.processQueue();

  expect(mockAnalyze.mock.calls).toEqual([['slow']]);
  expect((await app.db.listVideos())[0].status).toBe('done');
});

it('analyses a failed video again when the user retries it', async () => {
  const app = launch();
  await app.db.upsertVideo('corrupt', 1000, 5000);
  mockAnalyze.mockRejectedValueOnce(new Error('cannot decode'));
  await app.queue.processQueue();
  expect((await app.db.listVideos())[0].status).toBe('failed');

  mockAnalyze.mockImplementation(noFrames);
  await app.db.retryVideo('corrupt');
  await app.queue.processQueue();
  expect((await app.db.listVideos())[0].status).toBe('done');
});
