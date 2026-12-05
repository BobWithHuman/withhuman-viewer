// A long session one turn at a time (draft, try/long-session-canvas): its turns, what in each is
// worth a look (차단, 확인, 외부 지시 as counts), the turn shown, and the subagent runs inside it.
// A subagent's completion notice (`<task-notification>`, sent to the main agent as a prompt) is
// not a turn: what follows it stays in the turn it belongs to.

import { create } from "zustand";
import type { RecordData, Step } from "../types";

/** More Calls than this and the canvas shows one turn at a time. */
export const BIG = 60;

export const isCall = (s: Step) => s.kind === "call" || s.kind === "group";
export const isNotice = (s: Step) => s.kind === "prompt" && /^\s*<task-notification>/.test(s.text?.body ?? "");
/** Refused or put to the person: what the turn picker counts first and the stepper walks. */
export const loud = (s: Step) => s.verdict === "deny" || s.verdict === "review" || s.verdict === "rejected";

export type Turn = {
  /** The prompt's step ID. */
  id: string;
  n: number;
  /** Its steps in order, the prompt first (completion notices and answers included). */
  steps: string[];
  calls: number;
  deny: number;
  ask: number;
  outside: number;
};

const memo = new WeakMap<RecordData, Turn[]>();
export function turnsOf(data: RecordData): Turn[] {
  const hit = memo.get(data);
  if (hit) return hit;
  const out: Turn[] = [];
  for (const s of data.steps) {
    if (s.kind === "prompt" && !isNotice(s)) out.push({ id: s.id, n: out.length + 1, steps: [], calls: 0, deny: 0, ask: 0, outside: 0 });
    const t = out[out.length - 1];
    if (!t) continue;
    t.steps.push(s.id);
    if (!isCall(s)) continue;
    t.calls++;
    if (s.verdict === "deny") t.deny++;
    if (s.verdict === "review" || s.verdict === "rejected") t.ask++;
    if (s.catch) t.outside++;
  }
  memo.set(data, out);
  return out;
}

export const isBig = (data: RecordData | null | undefined) =>
  !!data && data.steps.filter(isCall).length > BIG && turnsOf(data).length > 1;

export const turnOfStep = (data: RecordData, id: string) => turnsOf(data).find((t) => t.steps.includes(id))?.id ?? null;

/** The Calls worth a look, in the order they happened. */
export const loudCalls = (data: RecordData) => data.steps.filter((s) => isCall(s) && loud(s)).map((s) => s.id);

/** Where a session opens: the turn of its latest refused or held Call, else its latest turn. */
export function landing(data: RecordData): string | null {
  const focus = data.focus && turnOfStep(data, data.focus);
  if (focus) return focus;
  const last = [...loudCalls(data)].pop();
  return (last && turnOfStep(data, last)) ?? turnsOf(data).at(-1)?.id ?? null;
}

/** The step the record panel opens on in a long session: the focus, else the landing turn's first
 * refused or held Call. */
export function openingOf(data: RecordData): string | null {
  if (data.focus && data.steps.some((s) => s.id === data.focus)) return data.focus;
  const t = turnsOf(data).find((x) => x.id === landing(data));
  const byId = new Map(data.steps.map((s) => [s.id, s]));
  return t?.steps.find((id) => { const s = byId.get(id); return !!s && isCall(s) && loud(s); }) ?? null;
}

type State = { session: string | null; turn: string | null; pick: (turn: string) => void };
export const useTurn = create<State>((set) => ({ session: null, turn: null, pick: (turn) => set({ turn }) }));

/** The turn shown for this session: the one picked, or where it opens. */
export function turnFor(data: RecordData): string | null {
  const st = useTurn.getState();
  if (st.session === data.session.id && st.turn && turnsOf(data).some((t) => t.id === st.turn)) return st.turn;
  const turn = landing(data);
  useTurn.setState({ session: data.session.id, turn });
  return turn;
}

// --- subagent runs ---------------------------------------------------------------

export type Lane = { run: string | null; head: string | null; label: string; steps: string[] };

/** What the main agent asked a subagent to do, as it named it (the Agent call's `description`). */
export function taskOf(s: Step | undefined): string | null {
  if (!s) return null;
  for (const src of [s.input, s.text?.body]) {
    try {
      const v = JSON.parse(src ?? "");
      if (typeof v?.description === "string" && v.description.trim()) return v.description.trim();
    } catch { /* not JSON */ }
  }
  const first = s.why?.values.find((v) => v.kind === "agent")?.value;
  return first && first.length <= 40 ? first : null;
}

const SPAWNS = /^(Agent|Task)$/;

/** A turn's Calls by who made them: the main agent first, then each subagent run in the order it
 * started, each headed by the Agent call that started it (the latest one before its first Call
 * that no other run took). */
export function lanesOf(data: RecordData, turn: Turn): Lane[] {
  const byId = new Map(data.steps.map((s) => [s.id, s]));
  const calls = turn.steps.map((id) => byId.get(id)!).filter((s) => s && isCall(s));
  const spawns = calls.filter((s) => SPAWNS.test(s.type) && !s.run);
  const taken = new Set<string>();
  const lanes: Lane[] = [{ run: null, head: null, label: "", steps: [] }];
  const laneOf = new Map<string | null, Lane>([[null, lanes[0]]]);
  const index = new Map(data.steps.map((s, i) => [s.id, i]));
  for (const s of calls) {
    if (!s.run || laneOf.has(s.run)) continue;
    const at = index.get(s.id)!;
    const head = [...spawns].reverse().find((x) => index.get(x.id)! < at && !taken.has(x.id));
    if (head) taken.add(head.id);
    const lane: Lane = { run: s.run, head: head?.id ?? null, label: taskOf(head) ?? s.detail.find(([k]) => k === "에이전트")?.[1] ?? s.run.slice(0, 6), steps: [] };
    lanes.push(lane);
    laneOf.set(s.run, lane);
  }
  for (const s of calls) {
    if (taken.has(s.id)) continue; // the head stands at the top of its run's lane
    laneOf.get(s.run ?? null)!.steps.push(s.id);
  }
  return lanes;
}

/** The subagent that made a Call, by what the main agent asked it to do; none for the main agent. */
export function subagentOf(data: RecordData, id: string): { label: string; head: string | null } | null {
  const t = turnsOf(data).find((x) => x.steps.includes(id));
  if (!t) return null;
  const lane = lanesOf(data, t).find((l) => l.run && l.steps.includes(id));
  return lane ? { label: lane.label, head: lane.head } : null;
}
