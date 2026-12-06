// 경로만: the canvas showing a picked step's way alone (the top-right 경로). While on, the rest is
// hidden where it is (flow/sync.ts) and the view eases to the way; off, back to the view it had.

import { create } from "zustand";

type Viewport = { x: number; y: number; zoom: number };

export const usePathOnly = create<{
  /** The steps of the way, the step itself first (`wayBack`'s ids); empty while off. */
  ids: string[];
  /** The view before it went on, to go back to. */
  saved: Viewport | null;
  show: (ids: string[], saved?: Viewport | null) => void;
  off: () => void;
}>((set, get) => ({
  ids: [],
  saved: null,
  show: (ids, saved) => set({ ids, saved: get().ids.length ? get().saved : saved ?? null }),
  off: () => set({ ids: [] }),
}));
