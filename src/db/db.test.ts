/* eslint-disable @typescript-eslint/no-require-imports -- jest mocks and fresh module copies need require */
/** Schema and migrations against a real SQLite database (Node's), as a phone would keep it between app versions. */
jest.mock('expo-sqlite', () => require('../test/fakeSqlite'));

// eslint-disable-next-line import/first
import { openDatabaseSync, resetDatabases } from '../test/fakeSqlite';

type DbModule = typeof import('./db');

/** The app as it starts after an update: a fresh copy of the module on the database already on the phone. */
function startApp(): DbModule {
  let mod: DbModule | undefined;
  jest.isolateModules(() => {
    mod = require('./db');
  });
  return mod!;
}

const columns = (mod: DbModule, table: string) =>
  mod.db().getAllSync<{ name: string }>(`PRAGMA table_info(${table})`).map((c) => c.name);

beforeEach(() => resetDatabases());

it('a new install stores no viewing time with a swipe', async () => {
  const app = startApp();
  expect(columns(app, 'swipes')).not.toContain('dwell_ms');
  await app.upsertVideo('content://v/1', 1, 5000);
  await app.saveCandidates('content://v/1', 1, [{ timeMs: 0, score: 1, cardPath: 'a.jpg', features: {} }]);
  const [card] = await app.deck();
  await app.recordSwipe(card.id, 'right', 0, 'gallery-1');
  expect(await app.savedFrames()).toEqual([expect.objectContaining({ saved_asset_id: 'gallery-1', card_path: 'a.jpg' })]);
});

it('drops the viewing time from a phone that already has it and keeps the swipes', async () => {
  // The schema before 29 December 2026, at user_version 1.
  openDatabaseSync('mybestpic.db').execSync(`
    CREATE TABLE videos (asset_id TEXT PRIMARY KEY NOT NULL, created_at INTEGER NOT NULL, duration_ms INTEGER NOT NULL,
      status TEXT NOT NULL, analyzed_at INTEGER, scoring_version INTEGER, attempts INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE candidates (id INTEGER PRIMARY KEY AUTOINCREMENT, asset_id TEXT NOT NULL, time_ms INTEGER NOT NULL,
      score REAL NOT NULL, rank INTEGER NOT NULL, card_path TEXT NOT NULL, features_json TEXT NOT NULL);
    CREATE TABLE swipes (id INTEGER PRIMARY KEY AUTOINCREMENT, candidate_id INTEGER NOT NULL UNIQUE, decision TEXT NOT NULL,
      deck_position INTEGER NOT NULL, dwell_ms INTEGER NOT NULL, created_at INTEGER NOT NULL, saved_asset_id TEXT);
    INSERT INTO videos (asset_id, created_at, duration_ms, status) VALUES ('content://v/1', 1, 5000, 'done');
    INSERT INTO candidates (asset_id, time_ms, score, rank, card_path, features_json) VALUES ('content://v/1', 0, 1, 0, 'a.jpg', '{}');
    INSERT INTO swipes (candidate_id, decision, deck_position, dwell_ms, created_at, saved_asset_id) VALUES (1, 'right', 0, 1234, 5, 'gallery-1');
    PRAGMA user_version = 1;
  `);

  const app = startApp();

  expect(columns(app, 'swipes')).not.toContain('dwell_ms');
  expect(await app.savedFrames()).toEqual([{ saved_asset_id: 'gallery-1', card_path: 'a.jpg', created_at: 5 }]);
  await app.upsertVideo('content://v/2', 2, 5000);
  await app.saveCandidates('content://v/2', 1, [{ timeMs: 0, score: 1, cardPath: 'b.jpg', features: {} }]);
  const [card] = await app.deck();
  await expect(app.recordSwipe(card.id, 'left', 1, null)).resolves.toBeUndefined();
});
