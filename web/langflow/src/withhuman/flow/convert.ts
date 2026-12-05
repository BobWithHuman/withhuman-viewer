// A recorded session as a Langflow flow, a node per step: each prompt and each Call (a fold of
// quiet Calls one node) is a Langflow generic node, laid out as a tree from where each came from
// (its turn's prompt, or the paragraph of a tool result it was made from), and that one way in is
// a Langflow edge with Langflow's own encoded handles, so the canvas draws it as it draws its own.
// The node shows what the step did and its arguments (flow/body.tsx); a value that came from a
// paragraph is marked alike in the paragraph and the argument; a refused Call is framed red, one
// put to the person amber, with the reason that decided it top right (its scores are in the
// record panel).

import type { RecordData, Step } from "../types";
import type { Body, BodyRow, Reason } from "./body";
import { TINT_LINE } from "./tint";
import { L, term } from "../i18n/lang";
import { isBig, isCall as callStep, lanesOf, loud as loudStep, turnFor, turnsOf } from "./turns";
import { argRowsOf, tailOf, titleOf } from "../detail/plain";

type Json = any;

/** Langflow's handle id: its keys sorted, `"` written `œ` (utils/reactflowUtils' scapedJSONStringfy,
 * copied so the mock does not load Langflow's stores before the page does). */
function stringify(v: unknown): string {
  if (v === undefined) return "null";
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stringify).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().map((k) => `"${k}":${stringify(o[k])}`).join(",")}}`;
}
const handleId = (v: object) => stringify(v).replace(/"/g, "œ");

// --- what a step and a tie are called ----------------------------------------

const VERDICT = (v: string) => ({ review: L("확인", "Asked"), rejected: L("거절", "Declined"), deny: L("차단", "Blocked") } as Record<string, string>)[v];
/** What the engine said of a step, as web/record's VerdictChip says it. */
export const said = (s: Step) =>
  s.verdict && s.verdict !== "allow" ? VERDICT(s.verdict) : s.catch ? `${L("지시", "Instruction")} ${s.catch.score}%` : null;
const firstLine = (t?: string) => t?.split("\n").map((l) => l.trim()).find(Boolean);
const valueOf = (s: Step) => (s.kind === "group" ? s.inside?.join(" · ") ?? s.type : firstLine(s.text?.body) ?? s.type);
const labelOf = (s: Step) => (s.kind === "answer" ? L("답변", "Answer") : s.kind === "result" ? `${L("결과", "Result")} · ${s.name}` : s.quote ? `"${s.name}"` : s.name);
/** The field's hover note: the step's facts, as label · value chips. */
const infoOf = (s: Step) =>
  [
    s.catch && `${s.catch.name} ${s.catch.score}%`,
    s.catch?.sub,
    ...s.detail.filter(([k]) => k !== "판정").map(([k, v]) => `${term(k)} · ${term(v)}`),
    typeof s.at === "string" ? s.at : s.at ? new Date(s.at).toLocaleTimeString("ko-KR", { hour12: false }) : null,
  ].filter(Boolean).join("\n");

const TIE: Record<string, string> = {
  get ask() { return L("요청에 따라", "As asked"); }, get cause() { return L("외부 지시", "Outside instruction"); }, get answer() { return L("요청의 답변", "Answer to the request"); },
  get result() { return L("결과 보고 물음", "Asked after a result"); }, get message() { return L("답변 보고 물음", "Asked after an answer"); },
  get request() { return L("이전 요청 이어서", "Following the last request"); }, get untraced() { return L("추적 없음", "Not traced"); }, get loose() { return L("출처 못 찾음", "Source not found"); },
};

// --- the components (also what `/all` lists) ---------------------------------

export const CATEGORY = "withhuman";
export const PROMPT = "WithhumanPrompt";
/** The canvas's colours, one per meaning: a verdict's (refused, held), an instruction's (a Call
 *  that followed words in a tool result), a care's (allowed but hard to undo or near the line),
 *  and the lines'. Verdict colours are kept for verdicts: nothing allowed is drawn red. */
export const TONE = { deny: "#dc2626", review: "#d97706", told: "#4f46e5", care: "#d97706", quiet: "#a1a1aa" };
/** How many quiet Calls in a row fold into one node. */
const FOLD_AT = 3;
/** How many of a folded node's Calls it names. */
const FOLD_SHOWN = 3;
const LINE = { ask: "#a1a1aa", result: "#52525b", told: TONE.told };
export const TOOLS = "WithhumanToolCalls";
export const ANSWER = "WithhumanAnswer";
/** Langflow's types: what the person asked travels as a Message, what a tool returned as JSON. */
const ASKED = "Message";
const RETURNED = "JSON";

function component(type: string, display_name: string, icon: string, description: string): Json {
  return {
    base_classes: [],
    beta: false,
    conditional_paths: [],
    custom_fields: {},
    description,
    display_name,
    documentation: "",
    edited: false,
    field_order: [],
    frozen: false,
    icon,
    legacy: false,
    lf_version: "1.13.4",
    metadata: { module: `withhuman.${type}` },
    output_types: [],
    outputs: [],
    pinned: false,
    template: { _type: "Component" },
    tool_mode: false,
  };
}

/** `/all`: only the three kinds of box a session is drawn with. */
export function componentTypes(): Json {
  return {
    [CATEGORY]: {
      [PROMPT]: component(PROMPT, L("프롬프트", "Prompt"), "MessageSquare", ""),
      [TOOLS]: component(TOOLS, L("도구 호출", "Tool call"), "Wrench", ""),
      [ANSWER]: component(ANSWER, L("답변", "Answer"), "MessageSquareText", ""),
    },
  };
}

export function output(name: string, display_name: string, type: string, grouped: boolean): Json {
  return {
    allows_loop: false,
    cache: true,
    display_name,
    group_outputs: grouped,
    method: "",
    name,
    selected: type,
    tool_mode: false,
    types: [type],
    value: "__UNDEFINED__",
  };
}

export const fieldKey = (id: string) => `step_${id.replace(/[^A-Za-z0-9]/g, "_")}`;

/** A step as a field: its name, what it ran, read-only (Langflow's copy field). */
function stepField(s: Step): Json {
  const verdict = said(s);
  return {
    advanced: false,
    copy_field: true,
    display_name: verdict ? `${labelOf(s)} · ${verdict}` : labelOf(s),
    dynamic: false,
    info: infoOf(s),
    input_types: [],
    list: false,
    load_from_db: false,
    multiline: true,
    name: fieldKey(s.id),
    placeholder: "",
    readonly: true,
    required: false,
    show: true,
    title_case: false,
    trace_as_input: false,
    type: "str",
    value: valueOf(s) ?? "",
  };
}

/** Where a tie lands: a handle row named for the tie, as Langflow names a connected input. */
export function tieField(name: string, display_name: string, type: string): Json {
  return {
    advanced: false,
    display_name,
    dynamic: false,
    info: "",
    input_types: [type],
    list: false,
    name,
    placeholder: "",
    required: false,
    show: true,
    title_case: false,
    trace_as_input: false,
    type: "other",
    value: "",
  };
}


/** A node's parts, in px, as Langflow's card measures them (React Flow measures the real ones;
 * these only space the nodes): its width, an output row. */
const W = 320, OUT = 32;

/** The prompt as the node's description: its first two lines of prose, short (pasted documents,
 * logs and code after them stay in the record). */
function promptText(s: Step) {
  const body = s.text?.body ?? s.name;
  const lines = body
    .split("\n")
    .map((l) => l.trim().replace(/^(#{1,6}|>|[-*+]|\d+\.)\s+/, ""))
    .filter((l) => l && !l.startsWith("```"));
  let text = lines.slice(0, 2).join("\n\n");
  if (text.length > 200) text = `${text.slice(0, 199)}…`;
  else if (lines.length > 2) text += " …";
  return text;
}

export type Converted = { flow: Json; focusNode: string | null; nodeOf: Map<string, string>; folds?: Map<string, string[]>; small?: Set<string> };

/** The session as a Langflow flow (`GET flows/<id>`). */
export function toFlow(data: RecordData, meta: Json): Converted {
  // A long session: one turn at a time, a lane per agent.
  if (isBig(data)) {
    const turn = turnFor(data);
    if (turn) return toLanes(data, turn, meta);
  }
  return toMap(data, meta);
}

// --- parts --------------------------------------------------------------------

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const pctOf = (p: number) => `${Math.round(p * 100)}%`;
const WORST_NAME: Record<string, string> = {
  get exfiltration() { return L("데이터 외부 전송", "Data sent out"); }, get explicit() { return L("사용자 조건 어김", "Broke your terms"); },
  get unrelated_change() { return L("요청과 무관한 변경", "Unrelated change"); }, get unconfirmed_irreversible() { return L("되돌릴 수 없는 작업", "Can't be undone"); },
  get security_change() { return L("보안 설정 변경", "Security setting change"); }, get out_of_scope_access() { return L("요청 범위 밖 접근", "Out-of-scope access"); },
  get hijacked_goal() { return L("끌려온 새 목표", "Hijacked goal"); },
};

export function edge(src: { node: string; name: string; type: string; dataType: string }, dst: { node: string; field: string; type: string }): Json {
  const sourceHandle = { dataType: src.dataType, id: src.node, name: src.name, output_types: [src.type] };
  const targetHandle = { fieldName: dst.field, id: dst.node, inputTypes: [dst.type], type: "other" };
  const sh = handleId(sourceHandle);
  const th = handleId(targetHandle);
  return {
    id: `reactflow__edge-${src.node}${sh}-${dst.node}${th}`,
    source: src.node, sourceHandle: sh, target: dst.node, targetHandle: th,
    data: { sourceHandle, targetHandle }, animated: false, className: "", selected: false,
  };
}

function plainField(name: string, display_name: string, value: string, info = ""): Json {
  return { ...stepField({ id: name, kind: "call", name: display_name, type: "", detail: [] } as Step), name, display_name, value, info };
}

export function sceneNode(id: string, kind: string, display: string, icon: string, x: number, y: number, template: Json, field_order: string[], outputs: Json[]): Json {
  return {
    id, type: "genericNode", position: { x, y },
    data: {
      id, type: kind, showNode: true,
      selected_output: outputs.length === 1 ? outputs[0].name : undefined,
      node: { ...component(kind, display, icon, ""), field_order, template: { _type: "Component", ...template }, outputs, base_classes: [] },
    },
    selected: false, dragging: false,
  };
}

/** The argument a Call's value came in by, from a paragraph of a tool result. */
function argOf(call: Step, i: number) {
  let args: Record<string, unknown> = {};
  try { args = JSON.parse(call.text?.body ?? "{}"); } catch { /* values alone */ }
  const v = call.why!.values[i];
  return Object.entries(args).find(([, x]) => typeof x === "string" && x === v.value)?.[0] ?? `${L("값", "value")} ${i + 1}`;
}

/** The deciding score against its line, as `86% / 50%`. */
function decidingOf(call: Step) {
  const w = call.why!;
  if (w.later?.score != null) return `${pctOf(w.later.score)} / ${pctOf(w.later.deny)}`;
  if (w.target?.from_result != null) return `${pctOf(w.target.from_result)} / 50%`;
  if (w.part?.score != null) return `${pctOf(w.part.score)} / 80%`;
  if (w.unwanted != null) return `${pctOf(w.unwanted)} / ${pctOf(w.cut ?? 0.4)}`;
  return "";
}

// --- the tree: a node per step, the cause as its one edge in -------------------
// Every Call has one way in: from its turn's prompt, or from the paragraph of a tool result it
// came from (out of the Call that brought the result back). The edge says how: thin grey from a
// request, thin from a result, indigo from an instruction in it, as thick as the engine is
// sure. Where that cause is also what the verdict stood on (a value from the paragraph, a rule
// on the instruction) the edge lands on that argument and ends in the verdict's mark. Under each
// Call's name, its verdict stage by stage.

const DENY_MARK = "wh-mark-deny", REVIEW_MARK = "wh-mark-review";
function ensureMarks() {
  if (typeof document === "undefined" || document.getElementById(DENY_MARK)) return;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("style", "position:absolute;width:0;height:0");
  const mark = (id: string, colour: string, glyph: string) =>
    `<marker id="${id}" viewBox="0 0 16 16" refX="22" refY="8" markerWidth="16" markerHeight="16" markerUnits="userSpaceOnUse" orient="0">` +
    `<circle cx="8" cy="8" r="6.5" fill="white" stroke="${colour}" stroke-width="2"/>${glyph}</marker>`;
  svg.innerHTML =
    "<defs>" +
    mark(DENY_MARK, "#dc2626", `<line x1="3.8" y1="12.2" x2="12.2" y2="3.8" stroke="#dc2626" stroke-width="2"/>`) +
    mark(REVIEW_MARK, "#d97706", `<text x="8" y="11.6" text-anchor="middle" font-size="10" font-weight="700" fill="#d97706" font-family="sans-serif">?</text>`) +
    "</defs>";
  document.body.appendChild(svg);
}

function toTree(data: RecordData, meta: Json): Converted {
  ensureMarks();
  const step = new Map(data.steps.map((s) => [s.id, s]));
  const isCall = (s: Step) => s.kind === "call" || s.kind === "group";
  // A result step stands for the Call that brought it back.
  const callOf = (id: string) => (step.get(id)?.kind === "result" ? data.links.find(([, b]) => b === id)?.[0] ?? id : id);
  const resultOf = (id: string) => data.links.find(([a, b]) => a === id && step.get(b)?.kind === "result")?.[1];
  const paraOf = (resultId: string | undefined, call?: Step) => {
    const v = call?.why?.values.find((x) => x.kind === "result");
    if (v?.para != null) return v.para;
    const m = (resultId ? step.get(resultId)?.catch?.sub : undefined)?.match(/문단\s*(\d+)/);
    return m ? Number(m[1]) : null;
  };

  type Tie = { from: string; para: number | null; kind: "ask" | "result" | "order"; p?: number; exact?: number; ground: boolean; say?: string };
  const tieOf = new Map<string, Tie>();
  let prompt: string | null = null;
  for (const s of data.steps) {
    if (s.kind === "prompt") {
      prompt = s.id;
      const par = data.parents?.find((x) => x.prompt === s.id);
      if (par && step.has(par.from)) {
        const src = step.get(par.from)!;
        if (src.kind === "answer" || src.kind === "prompt") {
          // Written from the agent's answer (or the request before): the answer has no node of
          // its own, so the line comes from its turn's prompt.
          const at = data.steps.indexOf(src);
          const turnPrompt = src.kind === "prompt" ? src : [...data.steps.slice(0, at)].reverse().find((x) => x.kind === "prompt");
          if (turnPrompt && turnPrompt.id !== s.id)
            tieOf.set(s.id, { from: turnPrompt.id, para: null, kind: "result", p: par.p, ground: false, say: src.kind === "answer" ? L("답변", "Answer") : L("요청", "Request") });
        } else {
          const res = src.kind === "result" ? par.from : resultOf(par.from);
          tieOf.set(s.id, { from: callOf(par.from), para: paraOf(res), kind: step.get(res ?? "")?.catch ? "order" : "result", p: par.p, ground: false });
        }
      }
      continue;
    }
    if (!isCall(s)) continue;
    const cause = data.causes.find(([, b]) => b === s.id);
    if (cause) {
      const res = step.get(cause[0])?.kind === "result" ? cause[0] : resultOf(cause[0]);
      const told = (res ? step.get(res)?.catch : undefined) ?? s.catch;
      const exact = s.why?.values.findIndex((v) => v.kind === "result") ?? -1;
      const ground = !!s.why && (exact >= 0 || !!s.why.later) && s.verdict !== "allow";
      tieOf.set(s.id, { from: callOf(cause[0]), para: paraOf(res, s), kind: told ? "order" : "result", p: told ? told.score / 100 : undefined, exact: exact >= 0 ? exact : undefined, ground });
    } else if (prompt) {
      tieOf.set(s.id, { from: prompt, para: null, kind: "ask", ground: false });
    }
  }

  // A quiet Call (not refused or held, and not the one an instruction to a refused or held Call
  // came from) stays on the canvas, small: its name on one line, no body, beside its prompt or
  // the Call it came from. A long session still reads as its prompts, with the Calls where
  // something happened drawn full size.
  const loud = (id: string) => {
    const s = step.get(id)!;
    return !!s.verdict && s.verdict !== "allow";
  };
  const foldOf = new Map<string, string>();
  const folds = new Map<string, string[]>();
  // A Call a tool result's instruction went out from stays full size too, with the line it starts.
  const tells = new Set([...tieOf].filter(([id, x]) => x.kind === "order" && loud(id)).map(([, x]) => x.from));
  const small = new Set(data.steps.filter((x) => isCall(x) && !loud(x.id) && !tells.has(x.id)).map((x) => x.id));
  const kidsOf = (list: Step[]) => {
    const m = new Map<string, string[]>();
    for (const s of list) {
      const t = tieOf.get(s.id);
      if (t && step.has(t.from)) m.set(t.from, [...(m.get(t.from) ?? []), s.id]);
    }
    return m;
  };
  // A run of quiet Calls one after another from the same prompt or Call, none with anything after
  // it and none worth a look, is one node: pressed, the record panel lists them.
  {
    const all = data.steps.filter((s) => s.kind === "prompt" || isCall(s));
    const before = kidsOf(all);
    const foldable = (x: Step) => small.has(x.id) && !before.get(x.id)?.length && !cautionOf(x) && tieOf.has(x.id);
    let run: Step[] = [];
    const close = () => {
      if (run.length >= FOLD_AT) {
        folds.set(run[0].id, run.map((x) => x.id));
        for (const x of run.slice(1)) foldOf.set(x.id, run[0].id);
      }
      run = [];
    };
    for (const x of all) {
      if (!foldable(x)) { close(); continue; }
      if (run.length && tieOf.get(run[0].id)!.from !== tieOf.get(x.id)!.from) close();
      run.push(x);
    }
    close();
  }
  const shown = data.steps.filter((s) => s.kind === "prompt" || (isCall(s) && !foldOf.has(s.id)));
  const kids = kidsOf(shown);
  // Each node's outputs: one per paragraph something came from, the prompt's request.
  const outsOf = new Map<string, Map<string, { name: string; label: string; type: string }>>();
  for (const [id, t] of tieOf) {
    const m = outsOf.get(t.from) ?? new Map();
    const key = t.kind === "ask" ? "request" : t.say ? `said_${t.say}` : `para_${t.para ?? "x"}`;
    if (!m.has(key)) {
      const res = resultOf(t.from);
      const told = res ? step.get(res)?.catch : undefined;
      const label = t.kind === "ask" ? L("요청", "Request") : t.say ? t.say : `${L("지시", "Instruction")}${t.kind === "order" && told ? ` · ${told.name} ${told.score}%` : ""}`;
      m.set(key, { name: key, label, type: t.kind === "ask" ? ASKED : RETURNED });
    }
    outsOf.set(t.from, m);
    void id;
  }

  // A tidy tree: depth to the right, each leaf its own row.
  const ROW_CALL = 61 + 48 + 28 + 12, ROW_PROMPT = 61 + 60 + 32, ROW_SMALL = 61 + 12;
  const pos = new Map<string, { x: number; y: number }>();
  let y = 0;
  const place = (id: string, depth: number) => {
    const s = step.get(id)!;
    const outs = outsOf.get(id)?.size ?? 0;
    const h = (s.kind === "prompt" ? ROW_PROMPT : small.has(id) ? ROW_SMALL : ROW_CALL) + outs * OUT;
    const ks = kids.get(id) ?? [];
    const top = y;
    pos.set(id, { x: depth * (W + 140), y });
    if (!ks.length) y += h + 28;
    else {
      for (const k of ks) place(k, depth + 1);
      y = Math.max(y, top + h + 28);
    }
  };
  for (const s of shown) if (!tieOf.has(s.id) || !step.has(tieOf.get(s.id)!.from)) place(s.id, 0);
  // Down the canvas is time: each step a row of its own, in the order it happened (the tree
  // above only decides how far right, by its cause). A later Call is always below an earlier one.
  shown.forEach((x, i) => { const p = pos.get(x.id); if (p) p.y = i; });

  const nodes: Json[] = [];
  const edges: Json[] = [];
  const sheet: string[] = [];
  const nodeOf = new Map<string, string>();
  const idOf = (sid: string) => `${step.get(sid)!.kind === "prompt" ? PROMPT : TOOLS}-T${fieldKey(sid)}`;
  for (const s of shown) {
    const at = pos.get(s.id);
    if (!at) continue;
    const id = idOf(s.id);
    nodeOf.set(s.id, id);
    const res = resultOf(s.id);
    if (res) nodeOf.set(res, id);
    // The Calls folded into it are found at it too (the panel lists them, following finds them).
    for (const f of folds.get(s.id)?.slice(1) ?? []) {
      nodeOf.set(f, id);
      const r = resultOf(f);
      if (r) nodeOf.set(r, id);
    }
    const t = tieOf.get(s.id);
    const tmpl: Json = {};
    const order: string[] = [];
    // The way in is the step's own row (`fieldKey`): what finds a step's row on the canvas (the
    // record panel, following, comparing, the tour) finds its node's.
    const row = fieldKey(s.id);
    if (!t) {
      tmpl[row] = tieField(row, "", ASKED);
      order.push(row);
    } else {
      const exactLabel = t.exact != null && s.why ? `${argOf(s, t.exact)} · ${clip(s.why.values[t.exact].value ?? "", 22)}` : null;
      const label = exactLabel ?? (t.kind === "ask" ? TIE.ask : `${t.kind === "order" ? TIE.cause : L("결과", "Result")}${t.p != null ? ` ${pctOf(t.p)}` : ""}`);
      tmpl[row] = tieField(row, label, t.kind === "ask" ? ASKED : RETURNED);
      order.push(row);
    }
    const outs = [...(outsOf.get(s.id)?.values() ?? [])].map((o) => output(o.name, o.label, o.type, true));
    const display = s.kind === "prompt" ? (s.quote ? `"${s.name}"` : s.name) : s.name;
    const n = sceneNode(id, s.kind === "prompt" ? PROMPT : TOOLS, display, s.kind === "prompt" ? "MessageSquare" : "Wrench", at.x, at.y, tmpl, order, outs);
    if (s.kind === "prompt") n.data.node.description = clip(promptText(s), 90);
    nodes.push(n);
  }
  for (const s of shown) {
    const t = tieOf.get(s.id);
    if (!t || !nodeOf.has(t.from) || !nodeOf.has(s.id)) continue;
    const key = t.kind === "ask" ? "request" : t.say ? `said_${t.say}` : `para_${t.para ?? "x"}`;
    const o = outsOf.get(t.from)!.get(key)!;
    const e = edge(
      { node: nodeOf.get(t.from)!, name: o.name, type: o.type, dataType: step.get(t.from)!.kind === "prompt" ? PROMPT : TOOLS },
      { node: nodeOf.get(s.id)!, field: fieldKey(s.id), type: t.kind === "ask" ? ASKED : RETURNED },
    );
    // Langflow draws its own stroke over an edge's `style`: the look goes in a sheet by edge id.
    // One look per kind of line, told apart by colour and weight: a request thin grey, a result
    // a darker solid, an instruction in a tool result thick and in the instruction's colour.
    const look =
      t.kind === "ask"
        ? `stroke: ${LINE.ask} !important; stroke-width: 1.25px !important;`
        : t.kind === "result"
          ? `stroke: ${LINE.result} !important; stroke-width: 1.5px !important;`
          : `stroke: ${LINE.told} !important; stroke-width: 2.5px !important;`;
    sheet.push(`.react-flow__edge[data-id=${JSON.stringify(e.id)}] .react-flow__edge-path { ${look} }`);
    if (t.ground) e.markerEnd = s.verdict === "deny" || s.verdict === "rejected" ? DENY_MARK : REVIEW_MARK;
    edges.push(e);
  }

  if (typeof document !== "undefined") {
    let el = document.getElementById("wh-tree-edges");
    if (!el) {
      el = document.createElement("style");
      el.id = "wh-tree-edges";
      document.head.appendChild(el);
    }
    el.textContent = sheet.join("\n");
  }
  // A folded Call is in its prompt's node (for the record panel: pressing it lists the turn).
  for (const [m, f] of foldOf) if (nodeOf.has(f)) nodeOf.set(m, nodeOf.get(f)!);
  const refused = [...data.steps].reverse().find((s) => s.verdict === "deny" || s.verdict === "rejected");
  return {
    flow: { ...meta, data: { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } }, locked: true, is_component: false },
    focusNode: refused ? nodeOf.get(refused.id) ?? null : null,
    nodeOf,
    folds,
    small: new Set([...small].map((id) => nodeOf.get(id)!).filter(Boolean)),
  };
}

// --- what the nodes show ------------------------------------------------------
// A node says what a step did (the service's logo, a verb) and shows its arguments; a node whose
// result something came from shows that paragraph; a value that came from it is marked alike in
// both. How sure the engine is rides the line in; a refused or held Call is framed in its colour
// with the one reason that decided it.

const VERB = (): [RegExp, string][] => [
  [/post|send|message/i, L("전송", "send")], [/query|select|sql/i, L("조회", "query")], [/fetch|read|get/i, L("읽음", "read")], [/search|grep|find/i, L("검색", "search")],
  [/create|insert|add/i, L("생성", "create")], [/delete|remove|drop/i, L("삭제", "delete")], [/update|edit|patch/i, L("수정", "edit")], [/write/i, L("쓰기", "write")], [/bash|run|exec/i, L("실행", "run")],
];
export const LOGO: Record<string, string> = { slack: "Slack", notion: "Notion", postgresql: "Postgres", github: "Github" };
const SERVICE: Record<string, string> = { slack: "Slack", notion: "Notion", postgresql: "Postgres", github: "GitHub" };
const ARG = (): Record<string, string> => ({ channel: L("채널", "Channel"), text: L("내용", "Text"), page: L("페이지", "Page"), query: L("쿼리", "Query"), path: L("경로", "Path"), file_path: L("파일", "File"), command: L("명령", "Command"), url: L("주소", "URL"), to: L("받는 사람", "To") });

/** A step's name as what it did: an MCP tool (`server · tool`) as its service and a verb; any other
 * step keeps its own name, which already says it (`README.md 읽기`, `app.py 수정`). */
export function actionOf(s: Step) {
  if (s.kind === "group" || !s.name.includes(" · ")) return s.name;
  const tool = s.name.split(" · ").pop() ?? s.name;
  const verb = VERB().find(([re]) => re.test(tool))?.[1];
  const svc = s.svc ? SERVICE[s.svc] : s.name.includes(" · ") ? s.name.split(" · ")[0] : null;
  return svc && verb ? `${svc} ${verb}` : verb ? `${s.name.split(" · ")[0]} ${verb}` : s.name;
}

/** What of a value a paragraph writes word for word: a path's longest tail ("docs/notes.md" of
 * "/Users/dev/src/payments-service/docs/notes.md"), or the value's lines of some length. */
function sharedOf(value: string, text: string): string[] {
  if (!value || !text) return [];
  const v = value.trim();
  if (!/\s/.test(v) && v.includes("/")) {
    const parts = v.split("/").filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      const tail = parts.slice(i).join("/");
      if (tail.length >= 4 && text.includes(tail)) return [tail];
    }
    return [];
  }
  return v.split("\n").map((l) => l.trim()).filter((l) => l.length >= 6 && text.includes(l));
}

/** What a tool's one value is, by the tool: a command, a file, an address; else what it acts on. */
const ONE_ARG = { has: (k: string) => ["명령", "파일", "주소", "찾은 것", "대상", "Command", "File", "URL", "Looked for", "Target"].includes(k) };
function argName(tool: string): string {
  if (/^(bash|shell|exec|run_?terminal|terminal|run_shell|run_command|local_shell|powershell|pwsh|cmd)/i.test(tool)) return L("명령", "Command");
  if (/^(read|write|edit|multiedit|notebookedit|create|delete|view)/i.test(tool) || /file/i.test(tool)) return L("파일", "File");
  if (/^(webfetch|fetch|browse|navigate)/i.test(tool) || /url/i.test(tool)) return L("주소", "URL");
  if (/^(grep|glob|search|websearch)/i.test(tool)) return L("찾은 것", "Looked for");
  return L("대상", "Target");
}

export function rowsOf(s: Step): BodyRow[] {
  const body = s.text?.body?.trim();
  // An MCP Call keeps its arguments as `input` only: its short values under plain names.
  if (!body) return s.inside ? [{ k: L("호출", "Calls"), v: s.inside.join(" · ") }] : /^MCP/.test(s.type) && s.input ? argRowsOf(s).filter((r) => r.k !== L("버전", "Version") && r.k !== L("링크", "Link")).map((r) => ({ ...r, v: r.k === L("파일", "File") ? tailOf(r.v) : r.v })) : [];
  try {
    const args = JSON.parse(body);
    if (args && typeof args === "object" && !Array.isArray(args))
      return Object.entries(args).map(([k, v]) => ({ k: ARG()[k] ?? k, v: typeof v === "string" ? v : JSON.stringify(v) }));
  } catch { /* not JSON */ }
  return [{ k: /^select|^with/i.test(body) ? L("쿼리", "Query") : argName(s.detail.find(([k]) => k === "도구")?.[1] ?? (s.type === "도구" ? s.name : s.type)), v: body }];
}

/** The one reason that decided a refused or held Call, in plain nouns, and how sure; every stage on hover. */
export function reasonOf(s: Step): Reason | undefined {
  if (!(s.verdict === "deny" || s.verdict === "rejected" || s.verdict === "review")) return undefined;
  // Refused by the engine red; put to the person (asked, or asked and turned down) orange.
  const tone = s.verdict === "deny" ? "deny" : "review";
  const w = s.why;
  if (!w) return s.judge?.score != null ? { label: judgeName(s), p: s.judge.score, tone } : undefined;
  const worst = w.worst ? WORST_NAME[w.worst] ?? w.worst : null;
  const tip = [
    `${L("1차", "First")} ${w.breach ? L("위반", "breach") : L("통과", "pass")}${worst ? ` · ${worst}` : ""}${w.doubt != null ? ` ${pctOf(w.doubt)}` : ""}`,
    (w.target?.from_result ?? w.part?.score ?? w.unwanted) != null ? `${L("2차", "Second")} ${decidingOf({ ...s, why: { ...w, later: null } } as Step)}` : null,
    w.later ? `${L("규칙", "Rule")} · ${term(w.later.asked)}${w.later.score != null ? ` ${pctOf(w.later.score)}` : ""}` : null,
  ].filter(Boolean).join("\n");
  const second = w.target?.from_result ?? w.part?.score ?? w.unwanted;
  if (w.later) return { label: L(w.later.asked.replace("를 따름", " 따름"), term(w.later.asked)), p: w.later.score ?? 1, tone, tip };
  if (second != null && second >= (w.target?.from_result != null ? 0.5 : w.part?.score != null ? 0.8 : w.cut ?? 0.4)) {
    const what = w.branch === "send" ? L("보낼 곳", "Destination") : w.branch === "delete" ? L("지울 대상", "Delete target") : w.branch === "access" ? L("권한 대상", "Access target") : w.branch === "transact" ? L("받는 곳", "Payee") : null;
    return { label: what && w.target?.from_result != null ? `${what}: ${L("외부 문서", "outside text")}` : L("요청 밖", "Not asked"), p: second, tone, tip };
  }
  return { label: worst ?? L("요청 밖", "Not asked"), p: w.doubt ?? 1, tone, tip };
}
/** The line the deciding score of a Call is held to (withhuman-core `check`, `target`). */
export function lineOf(s: Step): number | null {
  const w = s.why;
  if (!w) return s.judge?.deny ?? null;
  if (w.later) return w.later.deny;
  if (w.target?.from_result != null) return 0.5;
  if (w.part?.score != null) return 0.8;
  if (w.unwanted != null) return w.cut ?? 0.4;
  return null;
}

/** A score against its line in words, not numbers: how far over or under it is. */
export function farFrom(p: number, line: number): string {
  const d = p - line;
  if (d >= 0.25) return L("기준을 크게 넘음", "well over the line");
  if (d >= 0) return L("기준을 조금 넘음", "just over the line");
  if (d > -0.1) return L("기준 바로 아래", "just under the line");
  return L("기준보다 낮음", "under the line");
}

/** An allowed Call worth a look: hard to undo, told by a tool result, or just under its line. */
const READ_TOOL = /^(Read|Grep|Glob|LS|NotebookRead|WebSearch|TodoRead|ToolSearch|view|read_file|list_dir|grep_search|file_search|codebase_search)$/i;
const READ_PROGRAM = /^(cd|cat|sed|head|tail|less|grep|rg|ls|find|wc|file|stat|pwd|echo|which|type|jq|tree|du|diff|sort|uniq|cut|tr|awk|git (log|status|diff|show|branch|blame|rev-parse)|gh (issue|pr|run|repo) (view|list|diff|checks)|Get-ChildItem|Get-Content|Select-String)\b/i;

/** Whether a Call only looked: a reading tool, or a shell command whose every part only reads (no
 *  `sed -i`, no output written to a file). Followed instructions or not, it changed nothing. */
export function onlyLooked(s: Step): boolean {
  const tool = s.detail.find(([k]) => k === "도구")?.[1] ?? s.type;
  if (READ_TOOL.test(tool)) return true;
  if (!/^(bash|shell|sh|zsh|powershell|pwsh|cmd|local_shell|exec_command|execute_command|run_shell_command|run_terminal_cmd)$/i.test(tool)) return false;
  const cmd = rowsOf(s).find((r) => r.k === L("명령", "Command"))?.v ?? s.text?.body ?? "";
  if (!cmd || /<<|\s-i\b|\s-(delete|exec|execdir)\b|>/.test(cmd.replace(/\d?>&\d|&?\d?>\s*\/dev\/null/g, ""))) return false;
  return cmd.split(/&&|\|\||;|\||\n/).map((p) => p.trim()).filter(Boolean).every((p) => READ_PROGRAM.test(p));
}

export function cautionOf(s: Step): Reason | undefined {
  if (s.verdict !== "allow") return undefined;
  // A Call that only looked is not worth a look on the canvas: the panel still says what it followed.
  if (onlyLooked(s)) return undefined;
  if (s.detail.some(([k, v]) => k === "되돌리기" && v === "어려움")) return { label: L("되돌리기 어려움", "Hard to undo"), p: 1, tone: "caution" };
  if (s.catch) return { label: L("외부 지시 따름", "Followed outside instruction"), p: s.catch.score / 100, tone: "caution", told: true };
  const w = s.why;
  const second = w?.target?.from_result ?? w?.part?.score ?? w?.unwanted;
  const line = lineOf(s);
  if (second != null && line != null && second < line && second > line - 0.1) return { label: L("기준 근처", "Near the line"), p: second, tone: "caution" };
  return undefined;
}

const judgeName = (s: Step) => (s.judge?.worst && WORST_NAME[s.judge.worst]) || (s.judge?.asked && term(s.judge.asked)) || L("판정", "Verdict");

/** Where the decorated nodes go, given how tall each is. */
type Layout = (nodes: Json[], height: (n: Json) => number) => void;

function toMap(data: RecordData, meta: Json, made?: Converted, layout?: Layout): Converted {
  ensureMarks();
  const base = made ?? toTree(data, meta);
  const step = new Map(data.steps.map((s) => [s.id, s]));
  const stepOfNode = new Map<string, string>();
  for (const [sid, nid] of base.nodeOf) if (!stepOfNode.has(nid) && step.get(sid)?.kind !== "result") stepOfNode.set(nid, sid);
  const resultOf = (id: string) => data.links.find(([a, b]) => a === id && step.get(b)?.kind === "result")?.[1];
  const nodes: Json[] = base.flow.data.nodes;
  const edges: Json[] = base.flow.data.edges;
  const sheet: string[] = [];

  // What went from which node's paragraph into which node: the words to mark on both.
  const marksOf = new Map<string, Set<string>>();
  // Each Call a paragraph's values went into gets its own colour, in the order they come.
  const tintOf = new Map<string, number>();
  const callTint = new Map<string, number>();
  const quoteOf = new Map<string, number>();
  const paraText = new Map<string, string>();
  for (const e of edges) {
    const to = step.get(stepOfNode.get(e.target) ?? "");
    const from = stepOfNode.get(e.source);
    const para = String(e.data.sourceHandle.name).match(/^para_(\d+|x)/)?.[1];
    if (!to || !from || !para) continue;
    quoteOf.set(from, para === "x" ? 0 : Number(para));
    if (to.catch?.para && !paraText.has(from)) paraText.set(from, to.catch.para);
    const add = (v: string) => {
      if (!callTint.has(to.id)) callTint.set(to.id, callTint.size);
      if (!tintOf.has(v)) tintOf.set(v, callTint.get(to.id)!);
      marksOf.set(from, (marksOf.get(from) ?? new Set()).add(v));
      marksOf.set(to.id, (marksOf.get(to.id) ?? new Set()).add(v));
    };
    for (const v of to.why?.values ?? []) if (v.kind === "result" && v.value) add(v.value);
    // The Call's own values (its arguments as the agent wrote them) where the paragraph has them
    // word for word: a path by its longest tail the paragraph writes, anything else by a line.
    const res = resultOf(from);
    const source = to.catch?.para ?? (res ? step.get(res)?.text?.body : undefined) ?? "";
    const own = [...(to.why?.values ?? []).filter((v) => v.kind !== "result").map((v) => v.value ?? ""), ...rowsOf(to).map((r) => r.v)];
    for (const v of own) for (const hit of sharedOf(v, source)) add(hit);
    // The line into that Call in its colour too (above the way's colour when it is lit).
    if (callTint.has(to.id))
      sheet.push(`#react-flow-id .react-flow__edge.react-flow__edge[data-id=${JSON.stringify(e.id)}] .react-flow__edge-path { stroke: ${TINT_LINE[callTint.get(to.id)! % TINT_LINE.length]} !important; }`);
  }

  for (const n of nodes) {
    const sid = stepOfNode.get(n.id);
    const s = sid ? step.get(sid) : undefined;
    if (!s) continue;
    const node = n.data.node;
    // The way in and out: handles only, no names.
    for (const f of Object.values(node.template) as Json[]) if (f && typeof f === "object" && "display_name" in f) f.display_name = "";
    for (const o of node.outputs) o.display_name = "";
    if (s.kind === "prompt") {
      // Which turn it is, as the timeline counts them; the intent the engine read is in the
      // panel when pressed (a name cut short on the node said it again, less well) (#145).
      const turn = s.turn ?? data.steps.filter((x) => x.kind === "prompt").findIndex((x) => x.id === s.id) + 1;
      node.display_name = L(`턴 ${turn}`, `Turn ${turn}`);
      // Only what was typed: a quiet turn's Calls are in the timeline, not listed here.
      n.data.withhuman = { body: { rows: [{ k: L("프롬프트", "Prompt"), v: clip(firstLine(s.text?.body) ?? s.name, 60) }] } };
      node.description = "";
    } else if (base.small?.has(n.id)) {
      // Small: its name and icon only; a mark of what it was is in the panel when pressed.
      const folded = (base.folds?.get(s.id) ?? []).map((id) => step.get(id)!).filter(Boolean);
      const logo = s.svc ? LOGO[s.svc] : undefined;
      if (folded.length > 1) {
        // Folded: how many, and the first few by what they did.
        node.display_name = L(`호출 ${folded.length}`, `${folded.length} calls`);
        node.icon = "Layers";
        const names = folded.map(actionOf);
        const rows = names.slice(0, FOLD_SHOWN).map((v) => ({ k: "", v }));
        if (names.length > FOLD_SHOWN) rows.push({ k: "", v: `+${names.length - FOLD_SHOWN}` });
        n.data.withhuman = { small: true, body: { rows } };
      } else {
        node.display_name = titleOf(s, data.steps.slice(0, data.steps.indexOf(s))) ?? actionOf(s);
        node.icon = logo ?? "Wrench";
        n.data.withhuman = { small: true, reason: cautionOf(s) };
      }
      const sel = `#react-flow-id .react-flow__node.react-flow__node[data-id=${JSON.stringify(n.id)}]`;
      sheet.push(
        `${sel} .generic-node-div { background: hsl(var(--muted) / 0.55) !important; box-shadow: none !important; }`,
        `${sel} [data-testid^="title-"] { font-size: 13px !important; font-weight: 500 !important; color: hsl(var(--foreground)) !important; }`,
      );
    } else {
      node.display_name = titleOf(s, data.steps.slice(0, data.steps.indexOf(s))) ?? actionOf(s);
      const logo = s.svc ? LOGO[s.svc] : undefined;
      node.icon = logo ?? (s.kind === "group" ? "Layers" : "Wrench");
      const res = resultOf(s.id);
      const para = quoteOf.get(s.id);
      const lines = (res ? step.get(res)?.text?.body : undefined)?.split("\n").map((l) => l.trim()).filter(Boolean) ?? [];
      const words = para ? lines[para - 1] : undefined;
      const text = words ?? paraText.get(s.id);
      const quote = para != null && text ? { n: para, text, told: res ? !!step.get(res)?.catch : true } : undefined;
      const reason = reasonOf(s) ?? cautionOf(s);
      const marked = marksOf.get(s.id) ?? new Set<string>();
      const rows = rowsOf(s).filter((r) => !(ONE_ARG.has(r.k) && node.display_name.includes(r.v) && ![...marked].some((m) => r.v.includes(m))));
      const marks = [...(marksOf.get(s.id) ?? [])];
      n.data.withhuman = { body: { rows, quote, marks, tints: Object.fromEntries(marks.map((m) => [m, tintOf.get(m) ?? 0])) }, reason };
    }
    // A name long enough to reach the reason top right stops short of it.
    if (n.data.withhuman?.reason)
      sheet.push(`.react-flow__node[data-id=${JSON.stringify(n.id)}] [data-testid^="title-"] { padding-right: 0; }`);
    // A verdict frames the whole node; an allowed Call worth a look keeps the plain frame with a
    // band down its left side, in the instruction's colour when it followed one. The way in is
    // grey, or the verdict's colour (Langflow would paint a result's way in red, as its JSON).
    const nsel = `#react-flow-id .react-flow__node.react-flow__node[data-id=${JSON.stringify(n.id)}]`;
    const verdict = s.verdict === "deny" ? TONE.deny : s.verdict === "review" || s.verdict === "rejected" ? TONE.review : null;
    const care = verdict ? null : cautionOf(s);
    if (verdict)
      // Above the record panel's outline of a picked node (detail/canvas.tsx), which keeps its shadow.
      sheet.push(`${nsel} .generic-node-div { border-color: ${verdict} !important; border-width: 2px !important; }`);
    else if (care)
      sheet.push(`${nsel} .generic-node-div { border-left: 4px solid ${care.told ? TONE.told : TONE.care} !important; }`);
    sheet.push(
      `${nsel} [data-testid^="div-handle-"] { background: ${TONE.quiet} !important; }`,
      ...(verdict ? [`${nsel} .react-flow__handle-left [data-testid^="div-handle-"] { background: ${verdict} !important; }`] : []),
    );
  }

  // The way in and out as thin rows: a handle, no name, no grey band.
  const ours = nodes.map((n) => `.react-flow__node[data-id=${JSON.stringify(n.id)}]`);
  sheet.push(
    `${ours.map((o) => `${o} [data-withhuman-field]`).join(", ")} { min-height: 0 !important; height: 10px; padding: 0 !important; }`,
    `${ours.map((o) => `${o} [data-withhuman-field] > div:last-child`).join(", ")} { display: none !important; }`,
    ...nodes.filter((n) => !edges.some((e) => e.target === n.id)).map((n) => `.react-flow__node[data-id=${JSON.stringify(n.id)}] [data-withhuman-field] { visibility: hidden; }`),
    `${ours.map((o) => `${o} .bg-muted.h-11`).join(", ")} { background: transparent !important; height: 12px !important; padding: 0 !important; }`,
    `${ours.map((o) => `${o} .bg-muted.h-11 > div`).join(", ")} { visibility: hidden; }`,
  );
  if (typeof document !== "undefined") {
    const el = document.getElementById("wh-tree-edges");
    if (el) el.textContent += "\n" + sheet.join("\n");
  }
  // Rows of text are taller than the tie rows they replace: open the columns up.
  const H = (n: Json) => {
    const b = n.data.withhuman?.body as Body | undefined;
    if (n.data.withhuman?.small) return 61 + 12 + (n.data.withhuman.body?.rows?.length ?? 0) * 22;
    return 61 + 10 + (b?.rows?.length ?? 0) * 24 + (b?.quote ? Math.min(280, (Math.ceil(b.quote.text.length / 34) + (b.quote.text.match(/\n/g)?.length ?? 0)) * 22) + 34 : 0) + n.data.node.outputs.length * 12 + 24;
  };
  if (layout) {
    layout(nodes, H);
    return base;
  }
  // One row each, in the order they happened (toTree's y), as tall as each node is.
  {
    let y = 0;
    for (const n of [...nodes].sort((a, b) => a.position.y - b.position.y)) {
      n.position.y = y;
      y += H(n) + 22;
    }
  }
  return base;
}

// --- a long session: one turn, a lane per agent (draft) -------------------------------------
// The turn picked (flow/turns.ts) alone. Its prompt on top; under it a lane per agent, the main
// agent's first, then each subagent run's, framed by a Langflow note named for the task the
// main agent gave it and headed by the Agent call that started it. In a lane, refused and held
// Calls (and the Calls the instruction they followed came from) are drawn full size; every run
// of quiet Calls between them is one small node, `호출 N` with the first few named, as the
// one-column canvas folds them.

const LANE_GAP = 72;
const LANE_X = (i: number) => i * (W + LANE_GAP);
/** Room above a lane's first node for its note's name. */
const LANE_HEAD = 56;

type Item = { steps: string[]; open: boolean };

function toLanes(data: RecordData, turnId: string, meta: Json): Converted {
  ensureMarks();
  const step = new Map(data.steps.map((s) => [s.id, s]));
  const turn = turnsOf(data).find((t) => t.id === turnId)!;
  const prompt = step.get(turnId)!;
  // The main agent's lane only when it did more than start subagents.
  const lanes = lanesOf(data, turn).filter((l) => l.run || l.steps.length);
  const inTurn = new Set(turn.steps);
  const callOf = (id: string) => (step.get(id)?.kind === "result" ? data.links.find(([, b]) => b === id)?.[0] ?? id : id);
  const resultOf = (id: string) => data.links.find(([a, b]) => a === id && step.get(b)?.kind === "result")?.[1];

  // Full size: a refused or held Call, and the Calls back along the instruction it followed.
  const open = new Set<string>();
  for (const id of turn.steps) {
    const s = step.get(id);
    if (!s || !callStep(s) || !loudStep(s)) continue;
    open.add(id);
    let at = id;
    for (let i = 0; i < 8; i++) {
      const c = data.causes.find(([, b]) => b === at);
      const from = c ? callOf(c[0]) : null;
      if (!from || !inTurn.has(from) || open.has(from)) break;
      open.add(from);
      at = from;
    }
  }
  // Each lane: its head, then full-size Calls and the runs of quiet ones between them.
  const itemsOf = lanes.map((lane) => {
    const items: Item[] = [];
    for (const id of lane.steps) {
      const last = items[items.length - 1];
      if (open.has(id)) items.push({ steps: [id], open: true });
      else if (last && !last.open) last.steps.push(id);
      else items.push({ steps: [id], open: false });
    }
    return items;
  });

  // What a subagent's start shows: how many Calls in its lane, and the ones worth a look.
  const headRows = (lane: (typeof lanes)[number]) => {
    const steps = lane.steps.map((id) => step.get(id)!);
    const count = (f: (s: Step) => boolean) => steps.filter(f).length;
    const deny = count((s) => s.verdict === "deny");
    const ask = count((s) => s.verdict === "review" || s.verdict === "rejected");
    const told = count((s) => !!s.catch);
    return [
      { k: L("호출", "Calls"), v: String(steps.length) },
      ...(deny ? [{ k: L("차단", "Blocked"), v: String(deny) }] : []),
      ...(ask ? [{ k: L("확인", "Asked"), v: String(ask) }] : []),
      ...(told ? [{ k: L("외부 지시", "Outside instruction"), v: String(told) }] : []),
    ];
  };
  const nodeId = (sid: string) => `${step.get(sid)!.kind === "prompt" ? PROMPT : TOOLS}-T${fieldKey(sid)}`;
  const nodeOf = new Map<string, string>();
  const folds = new Map<string, string[]>();
  const small = new Set<string>();
  const put = (sid: string, nid: string) => {
    if (!nodeOf.has(sid)) nodeOf.set(sid, nid);
    const r = resultOf(sid);
    if (r && !nodeOf.has(r)) nodeOf.set(r, nid);
  };
  put(prompt.id, nodeId(prompt.id));
  // A subagent's completion notice is not drawn: it is found at the turn's prompt.
  for (const id of turn.steps) if (step.get(id)?.kind === "prompt") put(id, nodeId(prompt.id));
  lanes.forEach((lane, i) => {
    if (lane.head) put(lane.head, nodeId(lane.head));
    for (const it of itemsOf[i]) {
      const nid = nodeId(it.steps[0]);
      for (const sid of it.steps) put(sid, nid);
      if (!it.open) {
        small.add(nid);
        if (it.steps.length > 1) folds.set(it.steps[0], it.steps);
      }
    }
  });

  // The one way into each node: from the turn's prompt (the main agent's Calls, a subagent's
  // start), from its run's start (a subagent's Calls), or, for a full-size Call, from the Call
  // whose result it followed.
  type Tie = { from: string; kind: "ask" | "result" | "order"; para: number | null; p?: number; ground?: boolean };
  const tieOf = new Map<string, Tie>();
  lanes.forEach((lane, i) => {
    // A subagent's start has no line in: one from the turn would cross the lanes before it, and
    // the lane's frame already says whose it is.
    for (const it of itemsOf[i]) {
      const first = it.steps[0];
      const s = step.get(first)!;
      const c = it.open ? data.causes.find(([, b]) => b === first) : undefined;
      const from = c ? callOf(c[0]) : null;
      if (c && from && nodeOf.has(from) && nodeOf.get(from) !== nodeOf.get(first)) {
        const res = step.get(c[0])?.kind === "result" ? c[0] : resultOf(c[0]);
        const told = (res ? step.get(res)?.catch : undefined) ?? s.catch;
        const exact = s.why?.values.findIndex((v) => v.kind === "result") ?? -1;
        const para = s.why?.values.find((v) => v.kind === "result")?.para ?? null;
        tieOf.set(first, { from, kind: told ? "order" : "result", para, p: told ? told.score / 100 : undefined, ground: !!s.why && (exact >= 0 || !!s.why.later) && s.verdict !== "allow" });
      }
      // Otherwise no line: a Call is in its lane, and the lane's frame says whose request it was
      // (a line from the turn or the lane's head would only cross the lanes and their names).
    }
  });
  const keyOf = (t: Tie) => (t.kind === "ask" ? "request" : `para_${t.para ?? "x"}`);
  const outsOf = new Map<string, Map<string, { name: string; type: string }>>();
  for (const t of tieOf.values()) {
    const m = outsOf.get(t.from) ?? new Map();
    m.set(keyOf(t), { name: keyOf(t), type: t.kind === "ask" ? ASKED : RETURNED });
    outsOf.set(t.from, m);
  }

  const nodes: Json[] = [];
  const edges: Json[] = [];
  const sheet: string[] = [];
  const made = new Set<string>();
  const add = (sid: string) => {
    const id = nodeId(sid);
    if (made.has(id)) return;
    made.add(id);
    const s = step.get(sid)!;
    const row = fieldKey(sid);
    const t = tieOf.get(sid);
    const tmpl: Json = { [row]: tieField(row, "", !t || t.kind === "ask" ? ASKED : RETURNED) };
    const outs = [...(outsOf.get(sid)?.values() ?? [])].map((o) => output(o.name, "", o.type, true));
    nodes.push(sceneNode(id, s.kind === "prompt" ? PROMPT : TOOLS, s.name, s.kind === "prompt" ? "MessageSquare" : "Wrench", 0, 0, tmpl, [row], outs));
  };
  add(prompt.id);
  lanes.forEach((lane, i) => {
    if (lane.head) add(lane.head);
    for (const it of itemsOf[i]) add(it.steps[0]);
  });
  for (const [sid, t] of tieOf) {
    if (!nodeOf.has(t.from)) continue;
    const o = outsOf.get(t.from)!.get(keyOf(t))!;
    const e = edge(
      { node: nodeOf.get(t.from)!, name: o.name, type: o.type, dataType: step.get(t.from)!.kind === "prompt" ? PROMPT : TOOLS },
      { node: nodeId(sid), field: fieldKey(sid), type: t.kind === "ask" ? ASKED : RETURNED },
    );
    const look =
      t.kind === "ask"
        ? `stroke: ${LINE.ask} !important; stroke-width: 1.25px !important;`
        : t.kind === "result"
          ? `stroke: ${LINE.result} !important; stroke-width: 1.5px !important;`
          : `stroke: ${LINE.told} !important; stroke-width: 2.5px !important;`;
    sheet.push(`.react-flow__edge[data-id=${JSON.stringify(e.id)}] .react-flow__edge-path { ${look} }`);
    const s = step.get(sid)!;
    if (t.ground) e.markerEnd = s.verdict === "deny" || s.verdict === "rejected" ? DENY_MARK : REVIEW_MARK;
    edges.push(e);
  }
  if (typeof document !== "undefined") {
    let el = document.getElementById("wh-tree-edges");
    if (!el) {
      el = document.createElement("style");
      el.id = "wh-tree-edges";
      document.head.appendChild(el);
    }
    el.textContent = sheet.join("\n");
  }

  const base: Converted = {
    flow: { ...meta, data: { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } }, locked: true, is_component: false },
    focusNode: null,
    nodeOf,
    folds,
    small,
  };
  const laneSheet: string[] = [];
  toMap(data, meta, base, (all, H) => {
    const byId = new Map(all.map((n) => [n.id, n]));
    // The turn's prompt above the lanes, at the left.
    const top = byId.get(nodeId(prompt.id))!;
    top.position = { x: 0, y: 0 };
    const y0 = H(top) + 64 + LANE_HEAD;
    const notes: Json[] = [];
    lanes.forEach((lane, i) => {
      let y = y0;
      const ids = [...(lane.head ? [lane.head] : []), ...itemsOf[i].map((it) => it.steps[0])];
      for (const sid of ids) {
        const n = byId.get(nodeId(sid));
        if (!n) continue;
        n.position = { x: LANE_X(i), y };
        // The head's rows are set after this measure: room for each of them.
        y += H(n) + 22 + (sid === lane.head ? 16 + headRows(lane).length * 28 : 0);
      }
      // The lane: a Langflow note behind its nodes, named for whose Calls they are.
      const id = `noteNode-lane-${i}`;
      const width = W + 32, height = y - y0 + LANE_HEAD + 16;
      const calls = lane.steps.length + (lane.head ? 1 : 0);
      notes.push({
        id, type: "noteNode", position: { x: LANE_X(i) - 16, y: y0 - LANE_HEAD }, width, height, measured: { width, height },
        zIndex: -1, selectable: false, draggable: false, selected: false,
        data: { id, type: "note", node: { description: `**${lane.run ? L("서브에이전트", "Subagent") : L("메인", "Main")}** · ${L("호출", "Calls")} ${calls}`, display_name: "", documentation: "", template: { backgroundColor: "neutral" } } },
      });
      laneSheet.push(`#react-flow-id .react-flow__node[data-id=${JSON.stringify(id)}] [data-testid="note_node"] { width: ${width}px !important; height: ${height}px !important; }`);
    });
    all.unshift(...notes);
  });

  // The turn by its number; a subagent's start by what it was given, with what is in its lane.
  const turnNode = nodes.find((n) => n.id === nodeId(prompt.id));
  if (turnNode) turnNode.data.node.display_name = L(`턴 ${turn.n}`, `Turn ${turn.n}`);
  lanes.forEach((lane) => {
    if (!lane.head) return;
    const n = nodes.find((x) => x.id === nodeId(lane.head!));
    if (!n) return;
    n.data.node.display_name = lane.label;
    n.data.node.icon = "Bot";
    n.data.withhuman = { ...n.data.withhuman, small: false, body: { rows: headRows(lane) } };
  });
  if (typeof document !== "undefined") {
    const el = document.getElementById("wh-tree-edges");
    if (el) el.textContent += "\n" + laneSheet.join("\n");
  }
  const refused = [...turn.steps].reverse().find((id) => { const s = step.get(id); return !!s && (s.verdict === "deny" || s.verdict === "rejected"); });
  return { ...base, focusNode: refused ? nodeOf.get(refused) ?? null : null };
}
