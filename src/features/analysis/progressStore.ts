import { create } from 'zustand';

type ProgressState = {
  running: boolean;
  videoIndex: number;
  videoTotal: number;
  framesDone: number;
  framesTotal: number;
  /** Bumped after each finished video so screens can reload from the database. */
  revision: number;
  set: (patch: Partial<Omit<ProgressState, 'set'>>) => void;
};

export const useProgress = create<ProgressState>((set) => ({
  running: false,
  videoIndex: 0,
  videoTotal: 0,
  framesDone: 0,
  framesTotal: 0,
  revision: 0,
  set: (patch) => set(patch),
}));
