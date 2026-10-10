import { planCoarse, planRefineTimes } from './plan';

describe('planCoarse', () => {
  it('uses dense keyframes as they are (phone camera videos)', () => {
    expect(planCoarse([0, 1000, 2000], 3000)).toEqual({ times: [0, 1000, 2000], exact: false });
  });

  it('thins long dense keyframe lists evenly', () => {
    const keyframes = Array.from({ length: 600 }, (_, i) => i * 1000);
    const plan = planCoarse(keyframes, 600_000);
    expect(plan.exact).toBe(false);
    expect(plan.times).toHaveLength(120);
    expect(plan.times[1]).toBe(5000);
  });

  it('samples exact frames every second when keyframes are sparse', () => {
    expect(planCoarse([0, 6006, 12012, 18018], 18_893)).toEqual({
      times: Array.from({ length: 18 }, (_, i) => 500 + i * 1000),
      exact: true,
    });
  });

  it('samples exact frames when the whole clip has a single keyframe', () => {
    expect(planCoarse([0], 6000)).toEqual({ times: [500, 1500, 2500, 3500, 4500, 5500], exact: true });
  });

  it('caps exact sampling for long clips', () => {
    const plan = planCoarse([0], 120_000);
    expect(plan.exact).toBe(true);
    expect(plan.times).toHaveLength(40);
    expect(plan.times[1] - plan.times[0]).toBe(3000);
  });

  it('still returns a frame for very short clips', () => {
    expect(planCoarse([], 400)).toEqual({ times: [0], exact: true });
  });
});

describe('planRefineTimes', () => {
  it('adds exact neighbours inside the clip and skips analysed times', () => {
    expect(planRefineTimes([0, 5000], 5300, [5200])).toEqual([200, 400, 4600, 4800]);
  });
});
