import { planCoarseTimes, planRefineTimes } from './plan';

describe('planCoarseTimes', () => {
  it('uses keyframes as they are when there are few', () => {
    expect(planCoarseTimes([0, 1000, 2000], 3000)).toEqual([0, 1000, 2000]);
  });

  it('thins long keyframe lists evenly', () => {
    const keyframes = Array.from({ length: 600 }, (_, i) => i * 1000);
    const times = planCoarseTimes(keyframes, 600_000, 120);
    expect(times).toHaveLength(120);
    expect(times[0]).toBe(0);
    expect(times[1]).toBe(5000);
  });

  it('falls back to 500 ms samples without keyframes', () => {
    expect(planCoarseTimes([], 2000)).toEqual([0, 500, 1000, 1500]);
  });
});

describe('planRefineTimes', () => {
  it('adds exact neighbours inside the clip and skips analysed times', () => {
    expect(planRefineTimes([0, 5000], 5300, [5200])).toEqual([200, 400, 4600, 4800]);
  });
});
