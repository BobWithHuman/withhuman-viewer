// What the personal app (Rust, src/ui/record.rs) hands the page and what the page asks back: the
// same contract as web/record's — `window.WHRecord.render(data)` with the open session and the
// app's frame (`shell`), `window.WHRecord.view(page, data)` with the hooks' and the engine's data,
// and `parent.__whRecordSend(message)` for what is asked (open a session, a hooks or engine action,
// move the window). Opened on its own (no app), it shows web/record's demo.

import { useSyncExternalStore } from "react";
import { DEMO_PERSONAL, DEMO_VIEWS, type RecordData } from "./types";
import { trialOpen, useTour } from "./tour/store";
import { getLang, setLang } from "./i18n/lang";
import { DEMO_EN } from "./demo-en";
import type { OnboardData } from "./onboard/data";
import { argsOf, bareCommand, firstCommand } from "./detail/plain";
import { maskRecord } from "./detail/mask";

export * from "./types";

export type Scope = "device" | "all" | "folder" | "profile";

/** Whether Codex runs a setup's hooks (src/codex.rs); null for another agent's, and while Codex is asked. */
export type Trust = "runs" | "needed" | "folder" | "unknown";

export type Install = { agent: string; agent_name: string; at: Scope; place: string; file: string; engine: string | null; installed_at: number | null; removable: boolean; trust?: Trust | null };

export type HookAgent = { kind: string; name: string; found: boolean; per_folder: boolean; per_profile: boolean };

export type HooksData = {
  machine: { name: string; os: string };
  /** The engine checked: the hooks' own, or one typed to try. */
  health: { server: string; ok: boolean; ms: number | null; error: string | null } | null;
  record: { registered_at: number | null; last_seen: number | null; serial: boolean; edr: string | null; stopped: { at: number; by: string | null; reason: string | null } | null } | null;
  device: string | null;
  engine: string;
  own: boolean;
  jev: boolean;
  installs: Install[];
  agents: HookAgent[];
  folder: string | null;
  /** What is being done: `install`, `all`, `reset`, `agent:<kind>`, or the file being taken out. */
  busy: string | null;
  note: { ok: boolean; text: string; at: "agents" | "setup" } | null;
};


export type EngineData = {
  parts: { name: string; up: boolean }[];
  /** Where the hooks send their events. */
  url: string;
  has_key: boolean;
  /** Calls go to Jev now. */
  jev: boolean;
  /** A local Jev's address; none: Jev's own service, with the key. */
  jev_url?: string | null;
  models: string[];
  model: string;
  /** What the engine does with its verdicts: `enforce`, `shadow` or `record`. */
  mode: string;
  /** What the last thing pressed ended with. */
  status: { state: "idle" | "busy" | "ok" | "err"; text: string | null };
};


export type Views = { hooks?: HooksData | null; engine?: EngineData | null; onboard?: OnboardData | null };
type State = { record: RecordData | null; views: Views };

declare global {
  interface Window {
    WHRecord: { render: (d: RecordData) => void; view: (page: string, d: unknown) => void; frame?: (steps: string[] | null) => void };
  }
}

const inApp = window.parent !== window && !!(window.parent as unknown as { __whRecordSend?: unknown }).__whRecordSend;
/** Inside another page's demo (the landing's, `?embed`): that page renders its own session, so
 * none is shown until it does. */
export const embedded = !inApp && new URLSearchParams(location.search).has("embed");
/** The site's demo page (`?follow`): the session grows a call at a time beside a terminal, so the
 *  canvas keeps the whole of it in view at a reading size and eases as it grows, never jumping
 *  to one node. */
export const follow = new URLSearchParams(location.search).has("follow");
const demoRecord = () => (embedded ? null : getLang() === "en" ? DEMO_EN : DEMO_PERSONAL);
/** What a trial session's ID starts with (src/trial.rs `PREFIX`). */
export const TRIAL = "withhuman-trial-";
export const isTrial = (id: string | null | undefined) => !!id?.startsWith(TRIAL);
/** A trial session is there for its tour: once the tour ends, it leaves the record's lists. */
const shown = (s: State): State => {
  const shell = s.record?.shell;
  if (!shell?.sessions || trialOpen() || !shell.sessions.some((x) => isTrial(x.id))) return s;
  return { ...s, record: { ...s.record!, shell: { ...shell, sessions: shell.sessions.filter((x) => !isTrial(x.id)) } } };
};
/** An instruction followed is shown only as the reason a Call was stopped: an allowed Call loses its
 * mark, and so does a result whose instruction stopped nothing. The canvas, the lists and the
 * detail all read the record as this leaves it. */
export function toldOnlyWhenStopped(rec: RecordData): RecordData {
  const stopped = new Set(rec.steps.filter((s) => s.verdict === "deny" || s.verdict === "review" || s.verdict === "rejected").map((s) => s.id));
  const callOf = new Map(rec.links.map(([a, b]) => [b, a]));
  const stops = (id: string) => rec.causes.some(([a, b]) => stopped.has(b) && (a === id || a === callOf.get(id)));
  if (!rec.steps.some((s) => s.catch && !(s.kind === "result" ? stops(s.id) : stopped.has(s.id)))) return rec;
  return {
    ...rec,
    steps: rec.steps.map((s) => (s.catch && !(s.kind === "result" ? stops(s.id) : stopped.has(s.id)) ? { ...s, catch: undefined } : s)),
  };
}
/** A shell Call named by its command's first words as the engine cut them ("(python3 -m
 * http.server") is named by the command it ran instead: the group, the background `&` and the
 * dropped output left out ("python3 -m http.server 8765"). */
export function commandNames(rec: RecordData): RecordData {
  const named = (s: RecordData["steps"][number]) => {
    if (s.kind !== "call" || !/^[({]/.test(s.name.trim())) return s;
    const c = argsOf(s).command;
    if (typeof c !== "string" || !c.trim()) return { ...s, name: s.name.trim().replace(/^(?:[({]\s*)+/, "") };
    const t = bareCommand(firstCommand(c.trim().replace(/^(?:[({]\s*)+/, ""))).replace(/\s+/g, " ");
    return { ...s, name: t.length > 48 ? `${t.slice(0, 47)}…` : t };
  };
  if (!rec.steps.some((s) => s.kind === "call" && /^[({]/.test(s.name.trim()))) return rec;
  return { ...rec, steps: rec.steps.map(named) };
}
// Secret-looking values are masked once, here, so every place that shows a step's text (the
// canvas, the card, the command, the quotes, the path) shows them masked alike.
const toldShown = (s: State): State => (s.record?.steps ? { ...s, record: commandNames(toldOnlyWhenStopped(maskRecord(s.record))) } : s);
let raw: State = inApp ? { record: null, views: {} } : { record: demoRecord(), views: DEMO_VIEWS as Views };
let state: State = shown(toldShown(raw));
/** Opened on its own, what is asked goes here (the onboarding's demo answers it). */
let demoHandler: ((m: Record<string, unknown>) => void) | null = null;
export const onDemoSend = (f: (m: Record<string, unknown>) => void) => { demoHandler = f; };
/** Opened on its own: the app's part of the demo, changed in place. */
export const setDemo = (f: (s: State) => State) => { if (!inApp) set(f(raw)); };
export const standalone = !inApp;
const subs = new Set<() => void>();
const set = (next: State) => {
  // The app's language first, so what renders next is said in it.
  if (next.record?.shell?.lang) setLang(next.record.shell.lang);
  raw = next;
  state = shown(toldShown(next));
  subs.forEach((f) => f());
};
// The tour ended or was skipped: the trial session goes from the lists at once.
useTour.subscribe(() => set(raw));

/** The canvas brought to some steps, or back to the whole session (the site's demo page walks through it). */
let framer: ((steps: string[] | null) => void) | null = null;
export const onFrame = (f: (steps: string[] | null) => void) => { framer = f; };
window.WHRecord = {
  render: (d) => set({ ...raw, record: d }),
  view: (page, d) => set({ ...raw, views: { ...raw.views, [page]: d } }),
  frame: (steps) => framer?.(steps),
};

/** The latest of what the app handed, outside React (the mock backend reads it). */
export const current = () => state;
/** Calls `f` each time the app hands something; returns the unsubscribe. */
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** What the app handed, in React. */
export const useWithHuman = () => useSyncExternalStore(subscribe, current);

/** Asks the app to act. Opened on its own, it only logs. */
export function send(m: Record<string, unknown>) {
  const up = (window.parent as unknown as { __whRecordSend?: (m: unknown) => void }).__whRecordSend;
  if (up && window.parent !== window) up(m);
  else {
    console.log("send", m);
    demoHandler?.(m);
  }
}
