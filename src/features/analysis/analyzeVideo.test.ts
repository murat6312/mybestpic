/** The video's own length decides when the library could not say how long it is. */
const mockAnalyseFrames = jest.fn(async () => []);
const mockInfo = { durationMs: 0, keyframeTimesMs: [] as number[] };
jest.mock('../../../modules/frame-analyzer', () => ({
  __esModule: true,
  default: { getVideoInfo: async () => mockInfo, analyzeFrames: () => mockAnalyseFrames() },
}));

// eslint-disable-next-line import/first
import { analyzeVideo } from './analyzeVideo';

beforeEach(() => mockAnalyseFrames.mockClear());

it.each([
  [11 * 60_000, 'too_long'],
  [1_000, 'too_short'],
])('does not decode a %i ms video and reports it as %s', async (durationMs, status) => {
  mockInfo.durationMs = durationMs;
  expect((await analyzeVideo('file:///clip.mp4')).outOfRange).toBe(status);
  expect(mockAnalyseFrames).not.toHaveBeenCalled();
});

it('decodes a video of a checked length', async () => {
  mockInfo.durationMs = 20_000;
  expect((await analyzeVideo('file:///clip.mp4')).outOfRange).toBeUndefined();
  expect(mockAnalyseFrames).toHaveBeenCalled();
});
