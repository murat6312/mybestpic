import * as SQLite from 'expo-sqlite';

/** Local store for analysis results and swipe decisions. Frames themselves live on disk. */

/**
 * too_short / too_long: listed but not analysed.
 * cleared: analysis data was deleted (30 days old or by the user); kept so the video is not analysed again.
 */
export type VideoStatus = 'queued' | 'analyzing' | 'done' | 'failed' | 'too_short' | 'too_long' | 'cleared';

export type CandidateRow = {
  id: number;
  asset_id: string;
  time_ms: number;
  score: number;
  rank: number;
  card_path: string;
  features_json: string;
};

export type DeckCard = CandidateRow & { video_created_at: number };

export type VideoRow = {
  asset_id: string;
  created_at: number;
  duration_ms: number;
  status: VideoStatus;
  analyzed_at: number | null;
  candidates: number;
  pending: number;
};

let database: SQLite.SQLiteDatabase | null = null;

/** Schema changes after the first one. Entry N moves the database from user_version N to N + 1. */
const MIGRATIONS = [
  // Interrupted analyses (the process died) per video, so a video that crashes the app is not retried forever.
  'ALTER TABLE videos ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;',
  // Viewing time per card was stored but never used; the app keeps no data it does not need.
  'ALTER TABLE swipes DROP COLUMN dwell_ms;',
];

function migrate(conn: SQLite.SQLiteDatabase): void {
  const version = conn.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  for (let v = version; v < MIGRATIONS.length; v++) {
    conn.execSync(`${MIGRATIONS[v]} PRAGMA user_version = ${v + 1};`);
  }
}

export function db(): SQLite.SQLiteDatabase {
  if (!database) {
    database = SQLite.openDatabaseSync('mybestpic.db');
    database.execSync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS videos (
        asset_id TEXT PRIMARY KEY NOT NULL,
        created_at INTEGER NOT NULL,
        duration_ms INTEGER NOT NULL,
        status TEXT NOT NULL,
        analyzed_at INTEGER,
        scoring_version INTEGER
      );
      CREATE TABLE IF NOT EXISTS candidates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        asset_id TEXT NOT NULL REFERENCES videos(asset_id) ON DELETE CASCADE,
        time_ms INTEGER NOT NULL,
        score REAL NOT NULL,
        rank INTEGER NOT NULL,
        card_path TEXT NOT NULL,
        features_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS candidates_asset ON candidates(asset_id);
      CREATE TABLE IF NOT EXISTS swipes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        candidate_id INTEGER NOT NULL UNIQUE,
        decision TEXT NOT NULL,
        deck_position INTEGER NOT NULL,
        dwell_ms INTEGER NOT NULL, -- dropped again by migration 1
        created_at INTEGER NOT NULL,
        saved_asset_id TEXT
      );
    `);
    migrate(database);
  }
  return database;
}

let lastTransaction: Promise<unknown> = Promise.resolve();

/**
 * SQLite allows one transaction per connection. Catch-up, clean-up and the analysis queue can
 * overlap (app start and returning to the foreground both catch up), so transactions run one by one.
 */
function transaction(work: (conn: SQLite.SQLiteDatabase) => Promise<void>): Promise<void> {
  const conn = db();
  const next = lastTransaction.then(() => conn.withTransactionAsync(() => work(conn)));
  lastTransaction = next.catch(() => {});
  return next;
}

export async function upsertVideo(
  assetId: string,
  createdAt: number,
  durationMs: number,
  status: VideoStatus = 'queued',
): Promise<void> {
  await db().runAsync(
    `INSERT INTO videos (asset_id, created_at, duration_ms, status) VALUES (?, ?, ?, ?)
     ON CONFLICT(asset_id) DO NOTHING`,
    assetId, createdAt, durationMs, status,
  );
}

/** The user asked to try a failed video again. */
export async function retryVideo(assetId: string): Promise<void> {
  await db().runAsync(
    "UPDATE videos SET status = 'queued', attempts = 0 WHERE asset_id = ? AND status = 'failed'",
    assetId,
  );
}

export async function setVideoStatus(assetId: string, status: VideoStatus): Promise<void> {
  await db().runAsync('UPDATE videos SET status = ? WHERE asset_id = ?', status, assetId);
}

export async function saveCandidates(
  assetId: string,
  scoringVersion: number,
  candidates: { timeMs: number; score: number; cardPath: string; features: unknown }[],
): Promise<void> {
  await transaction(async (tx) => {
    await tx.runAsync('DELETE FROM candidates WHERE asset_id = ?', assetId);
    for (const [rank, c] of candidates.entries()) {
      await tx.runAsync(
        'INSERT INTO candidates (asset_id, time_ms, score, rank, card_path, features_json) VALUES (?, ?, ?, ?, ?, ?)',
        assetId, Math.round(c.timeMs), c.score, rank, c.cardPath, JSON.stringify(c.features),
      );
    }
    await tx.runAsync(
      "UPDATE videos SET status = 'done', analyzed_at = ?, scoring_version = ? WHERE asset_id = ?",
      Date.now(), scoringVersion, assetId,
    );
  });
}

/** Marks the start of an analysis; the count survives if the process dies during it. */
export async function startAnalysis(assetId: string): Promise<void> {
  await db().runAsync(
    "UPDATE videos SET status = 'analyzing', attempts = attempts + 1 WHERE asset_id = ?",
    assetId,
  );
}

/**
 * Before a queue run nothing is being analysed, so 'analyzing' means the process died mid-video.
 * Videos that did so maxAttempts times are given up on.
 */
export async function giveUpInterrupted(maxAttempts: number): Promise<void> {
  await db().runAsync(
    "UPDATE videos SET status = 'failed' WHERE status = 'analyzing' AND attempts >= ?",
    maxAttempts,
  );
}

export async function queuedVideos(): Promise<{ asset_id: string }[]> {
  return db().getAllAsync<{ asset_id: string }>(
    "SELECT asset_id FROM videos WHERE status IN ('queued', 'analyzing') ORDER BY created_at DESC",
  );
}

export async function listVideos(): Promise<VideoRow[]> {
  return db().getAllAsync<VideoRow>(`
    SELECT v.asset_id, v.created_at, v.duration_ms, v.status, v.analyzed_at,
      COUNT(c.id) AS candidates,
      COUNT(c.id) - COUNT(s.id) AS pending
    FROM videos v
    LEFT JOIN candidates c ON c.asset_id = v.asset_id
    LEFT JOIN swipes s ON s.candidate_id = c.id
    WHERE v.status != 'cleared'
    GROUP BY v.asset_id
    ORDER BY v.created_at DESC`);
}

/** Unswiped candidates, newest videos first, best rank first. */
export async function deck(assetId?: string): Promise<DeckCard[]> {
  return db().getAllAsync<DeckCard>(
    `SELECT c.*, v.created_at AS video_created_at
     FROM candidates c
     JOIN videos v ON v.asset_id = c.asset_id
     LEFT JOIN swipes s ON s.candidate_id = c.id
     WHERE s.id IS NULL AND (? IS NULL OR c.asset_id = ?)
     ORDER BY v.created_at DESC, c.rank ASC`,
    assetId ?? null, assetId ?? null,
  );
}

export async function recordSwipe(
  candidateId: number,
  decision: 'right' | 'left',
  deckPosition: number,
  savedAssetId: string | null,
): Promise<void> {
  await db().runAsync(
    `INSERT OR REPLACE INTO swipes (candidate_id, decision, deck_position, created_at, saved_asset_id)
     VALUES (?, ?, ?, ?, ?)`,
    candidateId, decision, deckPosition, Date.now(), savedAssetId,
  );
}

export async function undoSwipe(candidateId: number): Promise<void> {
  await db().runAsync('DELETE FROM swipes WHERE candidate_id = ?', candidateId);
}

/** Unswiped frames from videos analysed after sinceMs (0 = all), and when those videos were recorded. */
export async function pendingDigest(sinceMs: number): Promise<{ count: number; oldest: number; newest: number }> {
  const row = await db().getFirstAsync<{ count: number; oldest: number | null; newest: number | null }>(
    `SELECT COUNT(*) AS count, MIN(v.created_at) AS oldest, MAX(v.created_at) AS newest
     FROM candidates c
     JOIN videos v ON v.asset_id = c.asset_id
     LEFT JOIN swipes s ON s.candidate_id = c.id
     WHERE s.id IS NULL AND v.analyzed_at > ?`,
    sinceMs,
  );
  return { count: row?.count ?? 0, oldest: row?.oldest ?? 0, newest: row?.newest ?? 0 };
}

export async function savedFrames(): Promise<{ saved_asset_id: string; card_path: string; created_at: number }[]> {
  return db().getAllAsync(
    `SELECT s.saved_asset_id, c.card_path, s.created_at
     FROM swipes s JOIN candidates c ON c.id = s.candidate_id
     WHERE s.decision = 'right' AND s.saved_asset_id IS NOT NULL
     ORDER BY s.created_at DESC`,
  );
}

/** Skipped before `before`: their cards can go. Rows stay (without the card) for learning later. */
export async function dropSkippedCards(before: number): Promise<string[]> {
  const conn = db();
  const skipped = `SELECT candidate_id FROM swipes WHERE decision = 'left' AND created_at < ?`;
  const rows = await conn.getAllAsync<{ card_path: string }>(
    `SELECT card_path FROM candidates WHERE card_path != '' AND id IN (${skipped})`,
    before,
  );
  await conn.runAsync(`UPDATE candidates SET card_path = '' WHERE id IN (${skipped})`, before);
  return rows.map((r) => r.card_path);
}

/** Drops unreviewed frames of videos analysed before `before` and hides those videos. Returns the cards. */
export async function expireAnalyses(before: number): Promise<string[]> {
  const conn = db();
  const unreviewed = `SELECT c.id FROM candidates c
    JOIN videos v ON v.asset_id = c.asset_id
    LEFT JOIN swipes s ON s.candidate_id = c.id
    WHERE s.id IS NULL AND v.status = 'done' AND v.analyzed_at < ?`;
  const rows = await conn.getAllAsync<{ card_path: string }>(
    `SELECT card_path FROM candidates WHERE id IN (${unreviewed})`,
    before,
  );
  await transaction(async (tx) => {
    await tx.runAsync(`DELETE FROM candidates WHERE id IN (${unreviewed})`, before);
    await tx.runAsync("UPDATE videos SET status = 'cleared' WHERE status = 'done' AND analyzed_at < ?", before);
  });
  return rows.map((r) => r.card_path);
}

/** Copies of picked videos (file://) whose analysis is over and whose frames were reviewed before `before`. */
export async function finishedCopies(before: number): Promise<string[]> {
  const rows = await db().getAllAsync<{ asset_id: string }>(
    `SELECT v.asset_id FROM videos v
     WHERE v.asset_id LIKE 'file:%' AND v.status NOT IN ('queued', 'analyzing')
       AND NOT EXISTS (
         SELECT 1 FROM candidates c LEFT JOIN swipes s ON s.candidate_id = c.id
         WHERE c.asset_id = v.asset_id AND (s.id IS NULL OR s.created_at >= ?))`,
    before,
  );
  return rows.map((r) => r.asset_id);
}

export async function pickedCopies(): Promise<string[]> {
  const rows = await db().getAllAsync<{ asset_id: string }>("SELECT asset_id FROM videos WHERE asset_id LIKE 'file:%'");
  return rows.map((r) => r.asset_id);
}

/**
 * The picker copies and the newest video, read in one statement. Video rows are never deleted, so a
 * video stored later has a higher rowid than `upTo`.
 */
export async function pickedCopiesUpTo(): Promise<{ copies: string[]; upTo: number }> {
  const rows = await db().getAllAsync<{ id: number; asset_id: string }>('SELECT rowid AS id, asset_id FROM videos');
  return {
    copies: rows.filter((r) => r.asset_id.startsWith('file:')).map((r) => r.asset_id),
    upTo: rows.reduce((max, r) => Math.max(max, r.id), 0),
  };
}

/**
 * Forgets every frame, face measurement and decision. Videos up to rowid `upTo` stay as 'cleared' so
 * they are not analysed again; one a pick stored meanwhile is left as it is.
 */
export async function clearAnalyses(upTo: number): Promise<void> {
  await transaction(async (tx) => {
    await tx.runAsync('DELETE FROM swipes');
    await tx.runAsync('DELETE FROM candidates');
    await tx.runAsync("UPDATE videos SET status = 'cleared' WHERE rowid <= ?", upTo);
  });
}
