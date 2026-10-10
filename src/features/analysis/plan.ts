/** Pure helpers that decide which frame times the native analyzer should decode. */

export const COARSE_MAX_FRAMES = 120;
/** Exact decoding is slow, so the uniform fallback samples fewer frames. */
export const EXACT_MAX_FRAMES = 40;
/** Keyframes further apart than this on average are too sparse to find good moments. */
export const MAX_KEYFRAME_GAP_MS = 1500;
export const UNIFORM_STEP_MS = 1000;
export const REFINE_OFFSETS_MS = [-400, -200, 200, 400];

export type CoarsePlan = { times: number[]; exact: boolean };

function thin(source: number[], maxFrames: number): number[] {
  if (source.length <= maxFrames) return source;
  const step = source.length / maxFrames;
  return Array.from({ length: maxFrames }, (_, i) => source[Math.floor(i * step)]);
}

/**
 * Coarse pass. Phone cameras write a keyframe about every second, and keyframes decode cheaply.
 * Edited or downloaded videos often have keyframes several seconds apart; then sample exact
 * frames evenly instead.
 */
export function planCoarse(keyframeTimesMs: number[], durationMs: number): CoarsePlan {
  const averageGap = keyframeTimesMs.length ? durationMs / keyframeTimesMs.length : Infinity;
  if (keyframeTimesMs.length >= 2 && averageGap <= MAX_KEYFRAME_GAP_MS) {
    return { times: thin(keyframeTimesMs, COARSE_MAX_FRAMES), exact: false };
  }
  const step = Math.max(UNIFORM_STEP_MS, durationMs / EXACT_MAX_FRAMES);
  const count = Math.max(1, Math.floor(durationMs / step));
  // Start half a step in: the very first frame is often a fade-in or motion blur.
  const times = Array.from({ length: count }, (_, i) => Math.round(step / 2 + i * step)).filter((t) => t < durationMs);
  return { times: times.length ? times : [0], exact: true };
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
