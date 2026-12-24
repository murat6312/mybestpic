import { Directory, File } from 'expo-file-system';

import FrameAnalyzer from '../../../modules/frame-analyzer';
import { clearAnalyses, dropSkippedCards, expireAnalyses, finishedCopies, pickedCopies } from '../../db/db';
import { cardUri } from '../deck/cardUri';
import { clearErrors } from '../errors/errorLog';

/**
 * Keeps the app's own files small. Photos saved to the gallery are never touched.
 * - A skipped frame's card goes a day after the skip, so undo keeps working meanwhile.
 * - Frames nobody reviewed go 30 days after the analysis.
 * - The picker's copy of a video goes once its frames are reviewed (a day later, for the same undo).
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const UNDO_WINDOW_MS = DAY_MS;
const UNREVIEWED_MAX_AGE_MS = 30 * DAY_MS;

function remove(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch (error) {
    console.warn('could not delete', uri, error);
  }
}

export async function cleanUp(now = Date.now()): Promise<void> {
  for (const path of await dropSkippedCards(now - UNDO_WINDOW_MS)) remove(cardUri(path));
  for (const path of await expireAnalyses(now - UNREVIEWED_MAX_AGE_MS)) remove(cardUri(path));
  for (const uri of await finishedCopies(now - UNDO_WINDOW_MS)) remove(uri);
}

/** Deletes every card, face measurement, picker copy and stored error. New videos are still analysed later. */
export async function clearAnalysisData(): Promise<void> {
  const copies = await pickedCopies();
  await clearAnalyses();
  copies.forEach(remove);
  const cards = new Directory(FrameAnalyzer.cardsDirectory);
  if (cards.exists) for (const item of cards.list()) item.delete();
  clearErrors();
}

/** Bytes the app's own files take: cards plus picker copies. */
export async function storageUsed(): Promise<number> {
  const cards = new Directory(FrameAnalyzer.cardsDirectory);
  let total = cards.exists ? (cards.size ?? 0) : 0;
  for (const uri of await pickedCopies()) {
    const file = new File(uri);
    if (file.exists) total += file.size ?? 0;
  }
  return total;
}
