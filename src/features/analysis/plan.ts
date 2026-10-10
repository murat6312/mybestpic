/** Pure helpers that decide which frame times the native analyzer should decode. */

export const COARSE_MAX_FRAMES = 120;
export const REFINE_OFFSETS_MS = [-400, -200, 200, 400];

/** Coarse pass: keyframes (cheap to decode), thinned evenly to at most maxFrames. */
export function planCoarseTimes(keyframeTimesMs: number[], durationMs: number, maxFrames = COARSE_MAX_FRAMES): number[] {
  const source = keyframeTimesMs.length
    ? keyframeTimesMs
    : Array.from({ length: Math.max(1, Math.floor(durationMs / 500)) }, (_, i) => i * 500);
  if (source.length <= maxFrames) return source;
  const step = source.length / maxFrames;
  return Array.from({ length: maxFrames }, (_, i) => source[Math.floor(i * step)]);
}

/** Fine pass: exact frames around the best coarse candidates, skipping times already analysed. */
export function planRefineTimes(
  centersMs: number[],
  durationMs: number,
  analysedMs: number[],
  offsets = REFINE_OFFSETS_MS,
): number[] {
  const seen = new Set(analysedMs.map(Math.round));
  const times: number[] = [];
  for (const center of centersMs) {
    for (const offset of offsets) {
      const t = Math.round(center + offset);
      if (t < 0 || t >= durationMs || seen.has(t)) continue;
      seen.add(t);
      times.push(t);
    }
  }
  return times.sort((a, b) => a - b);
}
