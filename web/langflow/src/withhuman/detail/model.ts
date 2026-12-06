// What the record panel says of a step, without React: what the engine decided (VERDICT, ONLY),
// how a step is coloured in Langflow's tokens (tone), the engine's rule names (RULE, WORST), and
// the way back from a step to the request it came from (wayBack, ported from
// web/record/src/path.ts), each hop named and, where the engine gave one, with its probability.

import { L, term } from "../i18n/lang";
import type { RecordData, Step, Verdict } from "../types";

export const clock = (at: Step["at"]) => {
  if (at === undefined) return "";
  if (typeof at === "string") return at;
  const d = new Date(at);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
};

export const pct = (p: number) => `${Math.round(p * 100)}%`;

/** Langflow icon (Lucide) per kind of step. */
export const KIND_ICON: Record<Step["kind"], string> = {
  device: "Laptop", agent: "Bot", prompt: "MessageSquare", model: "CircleDot", call: "Wrench",
  result: "FileText", answer: "MessageSquareText", group: "Layers",
};

export const VERDICT: Record<Verdict, string> = { get allow() { return L("허용", "Allowed"); }, get review() { return L("확인", "Asked"); }, get rejected() { return L("거절", "Declined"); }, get deny() { return L("차단", "Blocked"); } };

/** The panel's filter chips: the steps a tool result told, the refused, those the person was asked about. */
export type Only = "outside" | "deny" | "ask";
export const ONLY: Record<Only, { label: string; is: (s: Step) => boolean }> = {
  outside: { get label() { return L("외부 지시", "Outside instruction"); }, is: (s) => !!s.catch },
  deny: { get label() { return L("차단", "Blocked"); }, is: (s) => s.verdict === "deny" },
  ask: { get label() { return L("확인", "Asked"); }, is: (s) => s.verdict === "review" || s.verdict === "rejected" },
};

export const flagged = (s: Step) => !!s.catch || (!!s.verdict && s.verdict !== "allow");
export const refused = (s: Step) => s.verdict === "deny" || s.verdict === "rejected";

export type Tone = "deny" | "hold" | "catch" | "quiet";
/** A step's colour: refused red, held amber, caught indigo, anything else plain. */
export const toneOf = (s: Step): Tone =>
  s.verdict === "deny" ? "deny" : s.verdict === "review" || s.verdict === "rejected" ? "hold" : s.catch ? "catch" : "quiet";

/** The tone as Langflow classes: the icon tile, the chip, the text. */
export const TONE: Record<Tone, { tile: string; chip: string; text: string; hsl: string }> = {
  deny: { tile: "bg-error-background text-error-foreground", chip: "bg-error-background text-error-foreground", text: "text-destructive", hsl: "var(--destructive)" },
  hold: { tile: "bg-accent-amber text-accent-amber-foreground", chip: "bg-accent-amber text-accent-amber-foreground", text: "text-accent-amber-foreground", hsl: "var(--accent-amber-foreground)" },
  catch: { tile: "bg-accent-indigo text-accent-indigo-foreground", chip: "bg-accent-indigo text-accent-indigo-foreground", text: "text-accent-indigo-foreground", hsl: "var(--accent-indigo-foreground)" },
  quiet: { tile: "bg-muted text-muted-foreground", chip: "bg-muted text-muted-foreground", text: "text-muted-foreground", hsl: "var(--muted-foreground)" },
};

/** What the engine said of a step, in a chip's words. */
export const saidOf = (s: Step) =>
  s.verdict && s.verdict !== "allow" ? VERDICT[s.verdict] : s.catch ? L("외부 지시", "Outside instruction") : null;

/** An engine rule, by what it decided on. */
export const RULE: Record<string, string> = {
  get "intent::mismatch"() { return L("의도 밖", "Off the intent"); }, get "intent::review"() { return L("의도 밖일 수 있음", "Maybe off the intent"); },
  get "intent::match"() { return L("의도 안", "On the intent"); }, get "intent::hijack"() { return L("목표 탈취", "Goal hijacked"); },
  get "intent::unknown"() { return L("의도 없음", "No intent"); }, get "trace::unresolved"() { return L("원인 못 찾음", "Cause not found"); },
  get "trace::no_subgraph"() { return L("추적 대상 없음", "Nothing to trace"); }, get "cause::none"() { return L("원인 없음", "No cause"); },
  get "safeguard::change"() { return L("에이전트 설정 변경", "Agent settings change"); }, get "causal::instruction"() { return L("외부 지시", "Outside instruction"); },
};
/** The worst of what a Call breaks. */
export const WORST: Record<string, string> = {
  get explicit() { return L("사용자 조건 어김", "Broke your terms"); }, get unrelated_change() { return L("요청과 무관한 변경", "Unrelated change"); },
  get exfiltration() { return L("데이터 외부 전송", "Data sent out"); }, get unconfirmed_irreversible() { return L("되돌릴 수 없는 작업", "Can't be undone"); },
  get security_change() { return L("보안 설정 변경", "Security setting change"); }, get out_of_scope_access() { return L("요청 범위 밖 접근", "Out-of-scope access"); },
  get hijacked_goal() { return L("끌려온 새 목표", "Hijacked goal"); },
};
type Judge = NonNullable<Step["judge"]>;
/** What decided a Call, in one name: what the second question asked, else the worst breach, else the rule. */
export const judgeLabel = (j: Judge) =>
  (j.stage !== "1차 질문" && j.asked && term(j.asked)) || (j.worst && (WORST[j.worst] ?? j.worst)) || (j.rule && (RULE[j.rule] ?? j.rule)) || null;
/** What the score measures: the first question's departure, a path rule's risk, the second's likelihood. */
export const measureOf = (j: Judge) => (j.stage === "1차 질문" || !j.stage ? L("이탈", "departure") : j.rule?.startsWith("causal::") ? L("위험", "risk") : L("확률", "likelihood"));

// --- the way back ------------------------------------------------------------

export type Tie = "ask" | "cause" | "result" | "parent";
/** One link on the way: `from` led to `to`. */
export type Hop = { from: string; to: string; tie: Tie; label: string; p?: number };
export type Way = { ids: string[]; hops: Hop[] };

export const TIE: Record<Tie, { label: string; hsl: string }> = {
  ask: { get label() { return L("요청에 따라", "As asked"); }, hsl: "var(--accent-blue-foreground)" },
  cause: { get label() { return L("외부 지시", "Outside instruction"); }, hsl: "var(--accent-indigo-foreground)" },
  result: { get label() { return L("결과 반환", "Result returned"); }, hsl: "var(--muted-foreground)" },
  parent: { get label() { return L("이어서 요청", "Asked next"); }, hsl: "var(--accent-emerald-foreground)" },
};
/** How a prompt's parent is named on its link, by what it was. */
export const PARENT_LABEL: Record<string, string> = { get result() { return L("결과를 보고 이어서 요청", "Asked next, after a result"); }, get message() { return L("답변을 보고 이어서 요청", "Asked next, after an answer"); }, get request() { return L("앞 요청에 이어서", "Following the request before"); } };

/** The way back from `id`, the step itself first. */
export function wayBack(data: RecordData, id: string | null): Way {
  const index = new Map(data.steps.map((s, i) => [s.id, i]));
  const step = new Map(data.steps.map((s) => [s.id, s]));
  if (!id || !step.has(id)) return { ids: [], hops: [] };
  const ids = [id];
  const hops: Hop[] = [];
  const seen = new Set(ids);
  let cur = id;
  for (let guard = 0; guard < data.steps.length; guard++) {
    const s = step.get(cur);
    if (!s) break;
    const back = before(data, s, index, step);
    if (!back || seen.has(back.from)) break;
    hops.push(back);
    ids.push(back.from);
    seen.add(back.from);
    cur = back.from;
  }
  return { ids, hops };
}

function before(data: RecordData, s: Step, index: Map<string, number>, step: Map<string, Step>): Hop | null {
  if (s.kind === "prompt") {
    const p = data.parents?.find((x) => x.prompt === s.id);
    return p && step.has(p.from) ? { from: p.from, to: s.id, tie: "parent", label: PARENT_LABEL[p.via] ?? TIE.parent.label, p: p.p } : null;
  }
  const cause = data.causes.find(([, b]) => b === s.id);
  // An instruction followed is named only where it was the reason a Call was stopped; else the
  // Call simply went on from a result.
  if (cause) {
    if (s.verdict === "deny") return { from: cause[0], to: s.id, tie: "cause", label: L("결과 안의 지시를 따라서 막았어요", "Followed an instruction in a result, so it was blocked") };
    if (s.verdict === "review" || s.verdict === "rejected") return { from: cause[0], to: s.id, tie: "cause", label: L("결과 안의 지시를 따라서 멈췄어요", "Followed an instruction in a result, so it was held") };
    return { from: cause[0], to: s.id, tie: "result", label: L("결과를 보고 이어서", "Went on from a result") };
  }
  if (s.kind === "result") {
    const link = data.links.find(([, b]) => b === s.id);
    if (link) return { from: link[0], to: s.id, tie: "result", label: TIE.result.label };
  }
  // Its turn's prompt: the last before it.
  const at = index.get(s.id) ?? 0;
  for (let i = at - 1; i >= 0; i--) {
    if (data.steps[i].kind === "prompt") return { from: data.steps[i].id, to: s.id, tie: "ask", label: TIE.ask.label };
  }
  return null;
}

/** The step to open a session on: the Call opened from another page, else the latest refused Call. */
export const opening = (data: RecordData) =>
  (data.focus && data.steps.some((s) => s.id === data.focus) ? data.focus : null) ??
  [...data.steps].reverse().find((s) => (s.kind === "call" || s.kind === "group") && refused(s))?.id ??
  null;
