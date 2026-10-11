import { scanLibrary, videoAccess } from '../library/library';
import { scheduleDigest } from '../notify/notify';
import { isOnboarded } from '../settings/settings';
import { processQueue } from './queue';

/** Picks up new videos (when the whole library is accessible) and finishes pending analysis. */
export async function catchUp(): Promise<void> {
  if (!isOnboarded()) return;
  try {
    const access = await videoAccess();
    if (access !== 'none') await scanLibrary({ access });
    await processQueue();
    // Frames the user does not review before the evening still get the daily digest.
    await scheduleDigest({ allowImmediate: false });
  } catch (error) {
    console.warn('catch-up failed', error);
  }
}
