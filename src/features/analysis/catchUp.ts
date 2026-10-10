import { scanLibrary, videoAccess } from '../library/library';
import { isOnboarded } from '../settings/settings';
import { processQueue } from './queue';

/** Picks up new videos (when the whole library is accessible) and finishes pending analysis. */
export async function catchUp(): Promise<void> {
  if (!isOnboarded()) return;
  try {
    if ((await videoAccess()) === 'all') await scanLibrary();
    await processQueue();
  } catch (error) {
    console.warn('catch-up failed', error);
  }
}
