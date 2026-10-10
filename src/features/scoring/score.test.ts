import type { FaceResult, FrameResult } from '../../../modules/frame-analyzer';
import { pickBest, primaryFace, scoreClip } from './score';

function face(overrides: Partial<FaceResult> = {}): FaceResult {
  return {
    x: 0.35, y: 0.25, w: 0.3, h: 0.35,
    yaw: 0, pitch: 0, roll: 0,
    smile: 0.8, leftEyeOpen: 0.95, rightEyeOpen: 0.95,
    quality: null,
    sharpness: 100,
    exposure: { mean: 0.55, clipHigh: 0, clipLow: 0 },
    ...overrides,
  };
}

function frame(timeMs: number, faces: FaceResult[], aesthetics: number | null = null): FrameResult {
  return { timeMs, width: 960, height: 540, faces, sharpness: 50, aesthetics };
}

describe('primaryFace', () => {
  it('picks the largest face', () => {
    const small = face({ w: 0.1, h: 0.1 });
    const big = face({ w: 0.3, h: 0.3 });
    expect(primaryFace(frame(0, [small, big]))).toBe(big);
  });

  it('returns null without faces', () => {
    expect(primaryFace(frame(0, []))).toBeNull();
  });
});

describe('scoreClip', () => {
  it('drops frames without faces, with closed eyes, turned heads or heavy blur', () => {
    const scored = scoreClip([
      frame(0, []),
      frame(500, [face({ leftEyeOpen: 0.1 })]),
      frame(1000, [face({ yaw: 50 })]),
      frame(1500, [face({ sharpness: 5 })]),
      frame(2000, [face()]),
      frame(2500, [face()]),
    ]);
    expect(scored.map((s) => s.frame.timeMs).sort()).toEqual([2000, 2500]);
  });

  it('ranks open eyes, a smile and a sharp face above a neutral, softer frame', () => {
    const scored = scoreClip([
      frame(0, [face({ smile: 0.1, leftEyeOpen: 0.5, rightEyeOpen: 0.5, sharpness: 60 })]),
      frame(1000, [face({ smile: 0.9, sharpness: 120 })]),
    ]);
    expect(scored[0].frame.timeMs).toBe(1000);
  });

  it('penalises a face cut off by the frame edge', () => {
    const scored = scoreClip([
      frame(0, [face({ x: -0.1 })]),
      frame(1000, [face()]),
    ]);
    expect(scored[0].frame.timeMs).toBe(1000);
  });

  it('uses iOS-only signals when present', () => {
    const scored = scoreClip([
      frame(0, [face({ quality: 0.2 })], -0.5),
      frame(1000, [face({ quality: 0.9 })], 0.6),
    ]);
    expect(scored[0].frame.timeMs).toBe(1000);
  });

  it('prefers group frames where everyone has their eyes open', () => {
    const main = face({ w: 0.3, h: 0.3 });
    const blinking = face({ x: 0.05, w: 0.15, h: 0.15, leftEyeOpen: 0.05 });
    const open = face({ x: 0.05, w: 0.15, h: 0.15 });
    const scored = scoreClip([frame(0, [main, blinking]), frame(1000, [main, open])]);
    expect(scored[0].frame.timeMs).toBe(1000);
  });
});

describe('pickBest', () => {
  it('keeps the best k frames that are far enough apart', () => {
    const scored = [
      { frame: frame(0, []), face: face(), score: 0.9 },
      { frame: frame(200, []), face: face(), score: 0.85 },
      { frame: frame(1500, []), face: face(), score: 0.7 },
      { frame: frame(3000, []), face: face(), score: 0.6 },
    ];
    expect(pickBest(scored, 2, 1000).map((s) => s.frame.timeMs)).toEqual([0, 1500]);
  });
});
