import FrameAnalyzer from '../../../modules/frame-analyzer';
import { pickBest, scoreClip, type ScoredFrame } from '../scoring/score';
import { planCoarseTimes, planRefineTimes } from './plan';

const ANALYSIS_MAX_SIDE = 960;
const REFINE_CANDIDATES = 4;
export const BEST_PER_VIDEO = 5;
const MIN_GAP_MS = 700;

export type VideoAnalysis = {
  durationMs: number;
  best: ScoredFrame[];
  framesAnalysed: number;
  elapsedMs: number;
};

/**
 * Two passes: score keyframes (fast), then decode exact frames around the strongest
 * candidates and re-rank everything together.
 */
export async function analyzeVideo(uri: string): Promise<VideoAnalysis> {
  const started = Date.now();
  const info = await FrameAnalyzer.getVideoInfo(uri);
  const coarseTimes = planCoarseTimes(info.keyframeTimesMs, info.durationMs);
  const coarse = await FrameAnalyzer.analyzeFrames(uri, coarseTimes, { exact: false, maxSide: ANALYSIS_MAX_SIDE });

  const leaders = pickBest(scoreClip(coarse), REFINE_CANDIDATES, MIN_GAP_MS * 2);
  const refineTimes = planRefineTimes(
    leaders.map((s) => s.frame.timeMs),
    info.durationMs,
    coarse.map((f) => f.timeMs),
  );
  const fine = refineTimes.length
    ? await FrameAnalyzer.analyzeFrames(uri, refineTimes, { exact: true, maxSide: ANALYSIS_MAX_SIDE })
    : [];

  const frames = [...coarse, ...fine];
  return {
    durationMs: info.durationMs,
    best: pickBest(scoreClip(frames), BEST_PER_VIDEO, MIN_GAP_MS),
    framesAnalysed: frames.length,
    elapsedMs: Date.now() - started,
  };
}
