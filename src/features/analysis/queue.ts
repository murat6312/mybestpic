import FrameAnalyzer from '../../../modules/frame-analyzer';
import { giveUpInterrupted, queuedVideos, saveCandidates, setVideoStatus, startAnalysis } from '../../db/db';
import { analyzeVideo } from './analyzeVideo';
import { useProgress } from './progressStore';

/** Bump when scoring changes so old results can be recomputed later. */
export const SCORING_VERSION = 1;
const CARD_MAX_SIDE = 1080;
/** A video that kills the app this many times (corrupt file, out of memory) is skipped. */
const MAX_ATTEMPTS = 2;

let running: Promise<number> | null = null;
/** A call arrived during a run; videos stored since its list was read need one more pass. */
let again = false;

/**
 * Analyses every queued video one by one and stores its best frames.
 * Returns the number of new candidate frames. Concurrent calls share one run.
 */
export function processQueue(): Promise<number> {
  if (running) {
    again = true;
    return running;
  }
  running = runUntilEmpty().finally(() => {
    running = null;
  });
  return running;
}

async function runUntilEmpty(): Promise<number> {
  let found = 0;
  try {
    do {
      again = false;
      found += await run();
    } while (again);
  } finally {
    // Once for all passes, so the screen does not show the analysis as over between them.
    useProgress.getState().set({ running: false });
  }
  return found;
}

async function run(): Promise<number> {
  const progress = useProgress.getState();
  await giveUpInterrupted(MAX_ATTEMPTS);
  const queue = await queuedVideos();
  if (!queue.length) return 0;

  const subscription = FrameAnalyzer.addListener('onProgress', (e) =>
    useProgress.getState().set({ framesDone: e.done, framesTotal: e.total }),
  );
  let found = 0;
  try {
    for (const [index, { asset_id: assetId }] of queue.entries()) {
      progress.set({ running: true, videoIndex: index + 1, videoTotal: queue.length, framesDone: 0, framesTotal: 0 });
      try {
        await startAnalysis(assetId);
        // Lets the home list show this video as being checked rather than waiting.
        useProgress.getState().set({ revision: useProgress.getState().revision + 1 });
        const analysis = await analyzeVideo(assetId);
        if (analysis.outOfRange) {
          await setVideoStatus(assetId, analysis.outOfRange);
        } else {
          const candidates = [];
          for (const best of analysis.best) {
            // One integer time for the card, the database and the later export, so all three match.
            const timeMs = Math.ceil(best.frame.timeMs);
            candidates.push({
              timeMs,
              score: best.score,
              cardPath: await FrameAnalyzer.renderCard(assetId, timeMs, CARD_MAX_SIDE),
              features: { face: best.face, sharpness: best.frame.sharpness, aesthetics: best.frame.aesthetics },
            });
          }
          await saveCandidates(assetId, SCORING_VERSION, candidates);
          found += candidates.length;
        }
      } catch (error) {
        console.warn('analysis failed', assetId, error);
        await setVideoStatus(assetId, 'failed');
      }
      useProgress.getState().set({ revision: useProgress.getState().revision + 1 });
    }
  } finally {
    subscription.remove();
  }
  return found;
}
