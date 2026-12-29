/**
 * Stand-in for expo-sqlite in unit tests, backed by Node's built-in SQLite so the real SQL runs.
 * Databases live on globalThis: like files on a phone, they survive a simulated app restart
 * (jest.isolateModules), until resetDatabases() is called.
 */
type Params = (string | number | null)[];
type NodeStatement = { run(...p: Params): unknown; all(...p: Params): unknown[]; get(...p: Params): unknown };
type NodeDb = { exec(sql: string): void; prepare(sql: string): NodeStatement };

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => NodeDb };

const store = globalThis as { fakeSqliteDatabases?: Map<string, NodeDb> };
const databases = (store.fakeSqliteDatabases ??= new Map<string, NodeDb>());

export function resetDatabases(): void {
  databases.clear();
}

const clean = (params: unknown[]) => params.map((v) => (v === undefined ? null : v)) as Params;

export function openDatabaseSync(name: string) {
  let raw = databases.get(name);
  if (!raw) {
    raw = new DatabaseSync(':memory:');
    databases.set(name, raw);
  }
  const db = raw;
  return {
    execSync: (sql: string) => db.exec(sql),
    getFirstSync: <T>(sql: string, ...p: unknown[]) => (db.prepare(sql).get(...clean(p)) ?? null) as T | null,
    getAllSync: <T>(sql: string, ...p: unknown[]) => db.prepare(sql).all(...clean(p)) as T[],
    runAsync: async (sql: string, ...p: unknown[]) => {
      db.prepare(sql).run(...clean(p));
    },
    getAllAsync: async <T>(sql: string, ...p: unknown[]) => db.prepare(sql).all(...clean(p)) as T[],
    getFirstAsync: async <T>(sql: string, ...p: unknown[]) => (db.prepare(sql).get(...clean(p)) ?? null) as T | null,
    withTransactionAsync: async (fn: () => Promise<void>) => {
      db.exec('BEGIN');
      try {
        await fn();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
