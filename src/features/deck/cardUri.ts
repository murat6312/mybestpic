import FrameAnalyzer from '../../../modules/frame-analyzer';

/** Cards are stored by file name because app containers move between updates on iOS. */
export function cardUri(stored: string): string {
  return stored.startsWith('file://') ? stored : FrameAnalyzer.cardsDirectory + stored;
}
