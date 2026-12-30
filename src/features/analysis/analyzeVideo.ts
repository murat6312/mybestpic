import FrameAnalyzer from '../../../modules/frame-analyzer';
import { pickBest, scoreClip, type ScoredFrame } from '../scoring/score';
import { lengthStatus } from './length';
import { planCoarse, planRefineTimes } from './plan';

const ANALYSIS_MAX_SIDE = 960;
const REFINE_CANDIDATES = 4;
export const BEST_PER_VIDEO = 5;
const MIN_GAP_MS = 700;

export type VideoAnalysis = {
  durationMs: number;
  best: ScoredFrame[];
  framesAnalysed: number;
  elapsedMs: number;
  /** Set when the video's own length is outside the checked range; nothing was decoded. */
  outOfRange?: 'too_short' | 'too_long';
};

/**
 * Two passes: score a coarse sample of the clip (keyframes when dense, otherwise exact frames
 * every second), then decode exact frames around the strongest candidates and re-rank together.
 */
export async function analyzeVideo(uri: string): Promise<VideoAnalysis> {
  const started = Date.now();
  const info = await FrameAnalyzer.getVideoInfo(uri);
  // The library may not have known the length when the video was listed.
  const status = lengthStatus(info.durationMs);
  if (status === 'too_short' || status === 'too_long') {
    return { durationMs: info.durationMs, best: [], framesAnalysed: 0, elapsedMs: Date.now() - started, outOfRange: status };
  }
  const plan = planCoarse(info.keyframeTimesMs, info.durationMs);
  const coarse = await FrameAnalyzer.analyzeFrames(uri, plan.times, { exact: plan.exact, maxSide: ANALYSIS_MAX_SIDE });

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
