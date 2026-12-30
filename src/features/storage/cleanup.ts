import { Directory, File, Paths } from 'expo-file-system';

import FrameAnalyzer from '../../../modules/frame-analyzer';
import { clearAnalyses, dropSkippedCards, expireAnalyses, finishedCopies, pickedCopies, pickedCopiesUpTo } from '../../db/db';
import { cardUri } from '../deck/cardUri';
import { clearErrors } from '../errors/errorLog';
import { pickMark } from '../library/picking';

/**
 * Keeps the app's own files small. Photos saved to the gallery are never touched.
 * - A skipped frame's card goes a day after the skip, so undo keeps working meanwhile.
 * - Frames nobody reviewed go 30 days after the analysis.
 * - The picker's copy of a video goes once its frames are reviewed (a day later, for the same undo).
 * - A picker copy no video points to goes a day after it was written, and never while a pick is still
 *   storing its videos (those copies have no video yet).
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const UNDO_WINDOW_MS = DAY_MS;
const UNREVIEWED_MAX_AGE_MS = 30 * DAY_MS;
const STRAY_COPY_AGE_MS = DAY_MS;

const fileName = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1);

/** The picker's copies by file name, in the folder as this app version sees it. */
function pickerFolder(): Map<string, File> {
  const folder = new Directory(Paths.cache, 'ImagePicker');
  if (!folder.exists) return new Map();
  return new Map(folder.list().filter((item): item is File => item instanceof File).map((f) => [fileName(f.uri), f]));
}

/**
 * The file behind a stored copy path, looked up by name first: iOS can move the app's folder on an
 * update (stored paths go stale) and a listing may spell the folder differently (symlinks). The
 * picker's file names are unique.
 */
const copyOf = (uri: string, folder: Map<string, File>) => folder.get(fileName(uri)) ?? new File(uri);

function removeFile(file: File): void {
  try {
    if (file.exists) file.delete();
  } catch (error) {
    console.warn('could not delete', file.uri, error);
  }
}

const remove = (uri: string) => removeFile(new File(uri));

export async function cleanUp(now = Date.now()): Promise<void> {
  for (const path of await dropSkippedCards(now - UNDO_WINDOW_MS)) remove(cardUri(path));
  for (const path of await expireAnalyses(now - UNREVIEWED_MAX_AGE_MS)) remove(cardUri(path));
  const finished = await finishedCopies(now - UNDO_WINDOW_MS);
  const folder = pickerFolder();
  finished.forEach((uri) => removeFile(copyOf(uri, folder)));

  const mark = pickMark();
  const inUse = new Set((await pickedCopies()).map(fileName));
  // Only if no pick ran during that read. After the last wait nothing else runs until the strays are deleted.
  if (mark === null || pickMark() !== mark) return;
  for (const [name, copy] of pickerFolder()) {
    if (!inUse.has(name) && (copy.modificationTime ?? now) < now - STRAY_COPY_AGE_MS) removeFile(copy);
  }
}

/** Deletes every card, face measurement, picker copy and stored error. New videos are still analysed later. */
export async function clearAnalysisData(): Promise<void> {
  const mark = pickMark();
  const { copies, upTo } = await pickedCopiesUpTo();
  await clearAnalyses(upTo);
  const folder = pickerFolder();
  copies.forEach((uri) => removeFile(copyOf(uri, folder)));
  // Every other file the picker left, unless a pick ran meanwhile (its copies have no video yet).
  if (mark !== null && pickMark() === mark) folder.forEach(removeFile);
  const cards = new Directory(FrameAnalyzer.cardsDirectory);
  if (cards.exists) for (const item of cards.list()) item.delete();
  clearErrors();
}

/** Bytes the app's own files take: cards plus picker copies, including ones no video points to. */
export async function storageUsed(): Promise<number> {
  const cards = new Directory(FrameAnalyzer.cardsDirectory);
  let total = cards.exists ? (cards.size ?? 0) : 0;
  const copies = await pickedCopies();
  const folder = pickerFolder();
  folder.forEach((copy) => (total += copy.size ?? 0));
  for (const uri of copies) {
    if (folder.has(fileName(uri))) continue;
    const file = new File(uri);
    if (file.exists) total += file.size ?? 0;
  }
  return total;
}
