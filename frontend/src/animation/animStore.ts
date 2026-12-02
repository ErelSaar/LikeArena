import { create } from 'zustand';
import type { AnimSnapshot } from './playback';

/** What the canvas draws during an animated run (kept apart from the model / run stores). */
interface AnimState {
  snapshot: AnimSnapshot | null;
  setSnapshot: (s: AnimSnapshot | null) => void;
}

export const useAnimStore = create<AnimState>((set) => ({
  snapshot: null,
  setSnapshot: (snapshot) => set({ snapshot }),
}));
