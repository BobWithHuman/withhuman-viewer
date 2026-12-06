// The record panel's state, shared by the panel, the canvas toolbar and the canvas listeners:
// what is picked (a step, or a node of the canvas), which tab of a step is open (상세 or 경로), the
// filter chip, and whether the panel is shown and how wide. Picking from the panel asks the canvas
// to bring the steps into view (`want`); picking on the canvas does not move it.

import { create } from "zustand";
import type { RecordData } from "../types";
import { embedded } from "../bridge";
import { type Only, opening } from "./model";
import { isBig, openingOf } from "../flow/turns";

export type View = "timeline" | "node" | "step";
export type Tab = "detail" | "path";

const WIDTH_KEY = "withhuman.recordPanel.width";
const OPEN_KEY = "withhuman.recordPanel.open";
export const MIN_W = 300;
export const MAX_W = 640;
export const DEFAULT_W = 380;

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* this window only */ } };

type State = {
  session: string | null;
  view: View;
  /** The step shown (상세) or whose way is drawn (경로). */
  picked: string | null;
  /** The canvas node shown (node view). */
  node: string | null;
  /** The step opened in place: in the node's list, or on the way. */
  inner: string | null;
  tab: Tab;
  only: Only | null;
  open: boolean;
  width: number;
  /** Steps to bring into view, numbered so the same steps can be asked for again. */
  want: { steps: string[]; seq: number } | null;
  /** The Calls jumped from (a related Call pressed in the detail), the latest last: ← goes back to them. */
  trail: string[];

  /** A new session (or the first): opened on its focus or latest refused Call with its way drawn
   * (not framed). */
  start: (data: RecordData) => void;
  pickStep: (id: string, from?: "panel" | "canvas") => void;
  pickNode: (node: string, open: string | null) => void;
  openInner: (id: string | null, from?: "panel" | "canvas") => void;
  setTab: (tab: Tab) => void;
  back: () => void;
  /** To a related step from the one open, which ← comes back to. */
  jump: (id: string) => void;
  setOnly: (only: Only | null) => void;
  setOpen: (open: boolean) => void;
  setWidth: (w: number, save?: boolean) => void;
  bring: (steps: string[]) => void;
};

let seq = 0;

export const useRecordPanel = create<State>((set, get) => ({
  session: null,
  view: "timeline",
  picked: null,
  node: null,
  inner: null,
  tab: "detail",
  only: null,
  // Inside the landing's demo the canvas has the room; a node pressed opens it.
  open: !embedded && read(OPEN_KEY) !== "0",
  width: Math.min(MAX_W, Math.max(MIN_W, Number(read(WIDTH_KEY)) || DEFAULT_W)),
  want: null,
  trail: [],

  start: (data) => {
    const first = isBig(data) ? openingOf(data) : opening(data);
    set({
      session: data.session.id,
      view: first ? "step" : "timeline",
      picked: first,
      node: null,
      inner: null,
      tab: "detail",
      only: null,
      // Framed by the caller once Langflow has fitted the canvas (flow/sync.ts).
      want: null,
      trail: [],
    });
  },
  pickStep: (id, from = "panel") =>
    set({
      view: "step",
      picked: id,
      trail: [],
      node: null,
      inner: null,
      open: true,
      // A node pressed on the canvas opens on 상세.
      ...(from === "panel" ? {} : { tab: "detail" as Tab }),
      want: from === "panel" ? { steps: [id], seq: ++seq } : get().want,
    }),
  pickNode: (node, open) => set({ view: "node", node, inner: open, picked: null, open: true }),
  openInner: (id, from = "panel") =>
    set({ inner: id, want: from === "panel" && id ? { steps: [id], seq: ++seq } : get().want }),
  setTab: (tab) => {
    const { picked } = get();
    set({ tab, inner: null, want: picked ? { steps: [picked], seq: ++seq } : null });
  },
  back: () => {
    const trail = get().trail;
    // Back to the Call a related one was opened from, else to the timeline.
    if (trail.length) {
      const id = trail[trail.length - 1];
      return set({ view: "step", picked: id, node: null, inner: null, trail: trail.slice(0, -1), want: { steps: [id], seq: ++seq } });
    }
    set({ view: "timeline", picked: null, node: null, inner: null });
  },
  jump: (id) => {
    const { picked: from, trail } = get();
    get().pickStep(id);
    if (from && from !== id) set({ trail: [...trail, from] });
  },
  setOnly: (only) => set({ only }),
  setOpen: (open) => {
    write(OPEN_KEY, open ? "1" : "0");
    set({ open });
  },
  setWidth: (w, save) => {
    const width = Math.min(MAX_W, Math.max(MIN_W, Math.round(w)));
    if (save) write(WIDTH_KEY, String(width));
    set({ width });
  },
  bring: (steps) => set({ want: { steps, seq: ++seq } }),
}));
