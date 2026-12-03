// What the person said of a Call after looking at it: 괜찮음 (the engine was wrong to stop it) or
// 문제 (it should not have run). Kept by what the Call did (the app's `mark` key: its tool and its
// first line), so the same command in another session shows the same mark. The app keeps them
// (`send({do: "mark"})`, its prefs) and hands them back in `shell.marks`; it tells no 괜찮음 Call
// again. Opened on its own, this window's storage keeps them. The canvas draws a marked Call by it
// (`MarkLight`); the engine is not told.

import { create } from "zustand";
import { send } from "../bridge";
import type { Step } from "../types";

export type Mark = "ok" | "bad";
const KEY = "withhuman.marks";

const read = (): Record<string, Mark> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
};

/** What a Call did, the same across sessions: its tool and its first line. */
export const markKey = (s: Step) =>
  s.mark ??
  `${s.detail.find(([k]) => k === "도구")?.[1] ?? s.type}|${(s.text?.body ?? s.name).split("\n").find((l) => l.trim())?.trim() ?? s.name}`;

type State = {
  marks: Record<string, Mark>;
  set: (s: Step, m: Mark | null) => void;
  /** The app's marks, as `shell.marks` brings them. */
  take: (marks: Record<string, Mark>) => void;
};

export const useMarks = create<State>((set, get) => ({
  marks: read(),
  set: (s, m) => {
    const marks = { ...get().marks };
    if (m) marks[markKey(s)] = m;
    else delete marks[markKey(s)];
    try {
      localStorage.setItem(KEY, JSON.stringify(marks));
    } catch {
      /* this window only */
    }
    send({ do: "mark", key: markKey(s), mark: m });
    set({ marks });
  },
  take: (marks) => set({ marks }),
}));

export const markOf = (marks: Record<string, Mark>, s: Step) => marks[markKey(s)] ?? null;
