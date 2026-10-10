import type { FaceResult, FrameResult } from '../../../modules/frame-analyzer';

/**
 * Top-Shot style ranking of frames within ONE clip: explicit portrait criteria
 * (eyes open, smile, sharp and well-exposed face, frontal pose) combined with weights.
 * Relative terms (sharpness, capture quality) are normalized within the clip.
 */

export type Weights = {
  eyes: number;
  smile: number;
  sharpness: number;
  exposure: number;
  pose: number;
  size: number;
  centered: number;
  quality: number;
  aesthetics: number;
};

export const DEFAULT_WEIGHTS: Weights = {
  eyes: 3,
  smile: 2,
  sharpness: 3,
  exposure: 1.5,
  pose: 2,
  size: 1,
  centered: 0.5,
  quality: 2,
  aesthetics: 1,
};

export const LIMITS = {
  minEyesOpen: 0.3,
  maxYaw: 35,
  maxPitch: 30,
  /** Face sharpness below this share of the clip median counts as heavy blur. */
  minSharpnessVsMedian: 0.25,
  /** Face area (share of frame) that earns the full size score. */
  fullSizeArea: 0.04,
};

export type ScoredFrame = {
  frame: FrameResult;
  face: FaceResult;
  score: number;
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The face we rank on: largest, ties broken by closeness to the centre. */
export function primaryFace(frame: FrameResult): FaceResult | null {
  let best: FaceResult | null = null;
  let bestKey = -Infinity;
  for (const face of frame.faces) {
    const cx = face.x + face.w / 2 - 0.5;
    const cy = face.y + face.h / 2 - 0.5;
    const key = face.w * face.h - 0.01 * Math.hypot(cx, cy);
    if (key > bestKey) {
      bestKey = key;
      best = face;
    }
  }
  return best;
}

function eyesOpen(face: FaceResult): number | null {
  const values = [face.leftEyeOpen, face.rightEyeOpen].filter((v): v is number => v != null);
  return values.length ? Math.min(...values) : null;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Share of values strictly below v, in 0..1 (0.5 when there is a single value). */
function percentile(v: number, all: number[]): number {
  if (all.length <= 1) return 0.5;
  const below = all.filter((x) => x < v).length;
  return below / (all.length - 1);
}

function exposureScore(face: FaceResult): number {
  const { mean, clipHigh, clipLow } = face.exposure;
  const balance = clamp01(1 - Math.abs(mean - 0.55) / 0.45);
  return balance * (1 - clamp01((clipHigh + clipLow) * 3));
}

function poseScore(face: FaceResult): number {
  const yaw = Math.abs(face.yaw) / LIMITS.maxYaw;
  const pitch = Math.abs(face.pitch) / LIMITS.maxPitch;
  const roll = Math.abs(face.roll) / 45;
  return clamp01(1 - 0.5 * yaw * yaw - 0.3 * pitch * pitch - 0.2 * roll * roll);
}

function isCutOff(face: FaceResult): boolean {
  return face.x < 0 || face.y < 0 || face.x + face.w > 1 || face.y + face.h > 1;
}

/** Scores every usable frame of one clip; frames that fail hard filters are dropped. */
export function scoreClip(frames: FrameResult[], weights: Weights = DEFAULT_WEIGHTS): ScoredFrame[] {
  const withFace = frames
    .map((frame) => ({ frame, face: primaryFace(frame) }))
    .filter((x): x is { frame: FrameResult; face: FaceResult } => x.face !== null);
  if (!withFace.length) return [];

  const sharpnessValues = withFace.map((x) => x.face.sharpness);
  const sharpnessMedian = median(sharpnessValues);
  const qualityValues = withFace.map((x) => x.face.quality).filter((v): v is number => v != null);

  const scored: ScoredFrame[] = [];
  for (const { frame, face } of withFace) {
    const eyes = eyesOpen(face);
    if (eyes !== null && eyes < LIMITS.minEyesOpen) continue;
    if (Math.abs(face.yaw) > LIMITS.maxYaw || Math.abs(face.pitch) > LIMITS.maxPitch) continue;
    if (face.sharpness < sharpnessMedian * LIMITS.minSharpnessVsMedian) continue;

    const terms: [number, number][] = [
      [weights.eyes, eyes ?? 0.5],
      [weights.smile, face.smile ?? 0.5],
      [weights.sharpness, percentile(face.sharpness, sharpnessValues)],
      [weights.exposure, exposureScore(face)],
      [weights.pose, poseScore(face)],
      [weights.size, clamp01((face.w * face.h) / LIMITS.fullSizeArea)],
      [weights.centered, clamp01(1 - 2 * Math.hypot(face.x + face.w / 2 - 0.5, face.y + face.h / 2 - 0.5))],
    ];
    if (face.quality != null && qualityValues.length) {
      terms.push([weights.quality, percentile(face.quality, qualityValues)]);
    }
    if (frame.aesthetics != null) {
      terms.push([weights.aesthetics, clamp01((frame.aesthetics + 1) / 2)]);
    }

    const totalWeight = terms.reduce((sum, [w]) => sum + w, 0);
    let score = terms.reduce((sum, [w, v]) => sum + w * v, 0) / totalWeight;
    if (isCutOff(face)) score *= 0.6;
    const others = frame.faces.filter((f) => f !== face);
    if (others.some((f) => (eyesOpen(f) ?? 1) < LIMITS.minEyesOpen)) score *= 0.85;
    scored.push({ frame, face, score });
  }
  return scored.sort((a, b) => b.score - a.score);
}

/** Greedy top-k that skips frames closer than minGapMs to an already chosen one. */
export function pickBest(scored: ScoredFrame[], k: number, minGapMs: number): ScoredFrame[] {
  const chosen: ScoredFrame[] = [];
  for (const candidate of [...scored].sort((a, b) => b.score - a.score)) {
    if (chosen.length >= k) break;
    if (chosen.every((c) => Math.abs(c.frame.timeMs - candidate.frame.timeMs) >= minGapMs)) {
      chosen.push(candidate);
    }
  }
  return chosen;
}
