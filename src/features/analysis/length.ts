import type { VideoStatus } from '../../db/db';

const MIN_DURATION_MS = 1500;
const MAX_DURATION_MS = 10 * 60 * 1000;

/** Videos outside the analysed length range are still listed, so the user sees why nothing came of them. */
export function lengthStatus(durationMs: number): VideoStatus {
  if (durationMs < MIN_DURATION_MS) return 'too_short';
  return durationMs > MAX_DURATION_MS ? 'too_long' : 'queued';
}
