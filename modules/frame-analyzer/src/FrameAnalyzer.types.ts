export type FaceResult = {
  /** Bounding box normalized to the frame (0..1, top-left origin). May extend past the edges. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Head pose in degrees. */
  yaw: number;
  pitch: number;
  roll: number;
  /** 0..1 probabilities; null when the platform could not classify the face. */
  smile: number | null;
  leftEyeOpen: number | null;
  rightEyeOpen: number | null;
  /** Apple Vision face capture quality (0..1, iOS only); comparable only within one person. */
  quality: number | null;
  /** Laplacian variance of the face crop; compare only within one clip. */
  sharpness: number;
  exposure: { mean: number; clipHigh: number; clipLow: number };
};

export type FrameResult = {
  timeMs: number;
  width: number;
  height: number;
  faces: FaceResult[];
  /** Laplacian variance of the whole frame. */
  sharpness: number;
  /** Apple aesthetics overall score (-1..1, iOS 18+ only). */
  aesthetics: number | null;
};

export type VideoInfo = {
  durationMs: number;
  width: number;
  height: number;
  /** Keyframe timestamps on Android; evenly spaced sample times on iOS. */
  keyframeTimesMs: number[];
};

export type AnalyzeOptions = {
  /** Decode the exact frame (slow) instead of the nearest keyframe. */
  exact: boolean;
  /** Longest side of the analysed frame in pixels. */
  maxSide: number;
};

export type ProgressEvent = { uri: string; done: number; total: number };

export type FrameAnalyzerModuleEvents = {
  onProgress: (event: ProgressEvent) => void;
};
