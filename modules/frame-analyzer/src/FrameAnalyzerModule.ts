import { NativeModule, requireNativeModule } from 'expo';

import type {
  AnalyzeOptions,
  FrameAnalyzerModuleEvents,
  FrameResult,
  VideoInfo,
} from './FrameAnalyzer.types';

declare class FrameAnalyzerModule extends NativeModule<FrameAnalyzerModuleEvents> {
  /** file:// base for card previews, resolved on every launch (ends with a slash). */
  readonly cardsDirectory: string;
  /** uri: Android content:// or file://, iOS ph://<localIdentifier> or file://. */
  getVideoInfo(uri: string): Promise<VideoInfo>;
  analyzeFrames(uri: string, timesMs: number[], options: AnalyzeOptions): Promise<FrameResult[]>;
  /** Writes a JPEG preview of the exact frame and returns its file name inside cardsDirectory. */
  renderCard(uri: string, timeMs: number, maxSide: number): Promise<string>;
  /** Saves the full-resolution frame to the gallery with the capture date; returns the new asset URI. */
  exportFrame(uri: string, timeMs: number): Promise<string>;
  /** iOS only: keeps a folder (a plain path) and its contents out of iCloud and computer backups. */
  excludeFromBackup(path: string): void;
}

export default requireNativeModule<FrameAnalyzerModule>('FrameAnalyzer');
