import { Directory, File, Paths } from 'expo-file-system';

import FrameAnalyzer from '../../../modules/frame-analyzer';
import { clearAnalyses, dropSkippedCards, expireAnalyses, finishedCopies, pickedCopies } from '../../db/db';
import { cardUri } from '../deck/cardUri';
import { clearErrors } from '../errors/errorLog';

/**
 * Keeps the app's own files small. Photos saved to the gallery are never touched.
 * - A skipped frame's card goes a day after the skip, so undo keeps working meanwhile.
 * - Frames nobody reviewed go 30 days after the analysis.
 * - The picker's copy of a video goes once its frames are reviewed (a day later, for the same undo).
 * - A picker copy no video points to goes a day after it was written (a fresh one may not have its video yet).
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const UNDO_WINDOW_MS = DAY_MS;
const UNREVIEWED_MAX_AGE_MS = 30 * DAY_MS;
const STRAY_COPY_AGE_MS = DAY_MS;

const fileName = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1);

/**
 * Files in the picker's folder that no video points to, such as the copy iOS writes for a video the
 * app reads from the library instead. Matched by name: the picker and the folder listing may spell
 * the same folder differently (symlinked paths), and the picker's names are unique.
 */
async function strayCopies(): Promise<File[]> {
  const folder = new Directory(Paths.cache, 'ImagePicker');
  if (!folder.exists) return [];
  const inUse = new Set((await pickedCopies()).map(fileName));
  return folder.list().filter((item): item is File => item instanceof File && !inUse.has(fileName(item.uri)));
}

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
  for (const copy of await strayCopies()) {
    if ((copy.modificationTime ?? now) < now - STRAY_COPY_AGE_MS) remove(copy.uri);
  }
}

/** Deletes every card, face measurement, picker copy and stored error. New videos are still analysed later. */
export async function clearAnalysisData(): Promise<void> {
  const copies = [...(await pickedCopies()), ...(await strayCopies()).map((f) => f.uri)];
  await clearAnalyses();
  copies.forEach(remove);
  const cards = new Directory(FrameAnalyzer.cardsDirectory);
  if (cards.exists) for (const item of cards.list()) item.delete();
  clearErrors();
}

/** Bytes the app's own files take: cards plus picker copies, including ones no video points to. */
export async function storageUsed(): Promise<number> {
  const cards = new Directory(FrameAnalyzer.cardsDirectory);
  let total = cards.exists ? (cards.size ?? 0) : 0;
  for (const uri of await pickedCopies()) {
    const file = new File(uri);
    if (file.exists) total += file.size ?? 0;
  }
  for (const copy of await strayCopies()) total += copy.size ?? 0;
  return total;
}
