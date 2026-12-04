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

const VERDICT: Record<string, string> = { review: "확인", rejected: "거절", deny: "차단" };
/** What the engine said of a step, as web/record's VerdictChip says it. */
export const said = (s: Step) =>
  s.verdict && s.verdict !== "allow" ? VERDICT[s.verdict] : s.catch ? `지시 ${s.catch.score}%` : null;
const firstLine = (t?: string) => t?.split("\n").map((l) => l.trim()).find(Boolean);
const valueOf = (s: Step) => (s.kind === "group" ? s.inside?.join(" · ") ?? s.type : firstLine(s.text?.body) ?? s.type);
const labelOf = (s: Step) => (s.kind === "answer" ? "답변" : s.kind === "result" ? `결과 · ${s.name}` : s.quote ? `"${s.name}"` : s.name);
/** The field's hover note: the step's facts, as label · value chips. */
const infoOf = (s: Step) =>
  [
    s.catch && `${s.catch.name} ${s.catch.score}%`,
    s.catch?.sub,
    ...s.detail.filter(([k]) => k !== "판정").map(([k, v]) => `${k} · ${v}`),
    typeof s.at === "string" ? s.at : s.at ? new Date(s.at).toLocaleTimeString("ko-KR", { hour12: false }) : null,
  ].filter(Boolean).join("\n");

const TIE: Record<string, string> = {
  ask: "요청에 따라", cause: "외부 지시", answer: "요청의 답변", result: "결과 보고 물음", message: "답변 보고 물음",
  request: "이전 요청 이어서", untraced: "추적 없음", loose: "출처 못 찾음",
};

// --- the components (also what `/all` lists) ---------------------------------

export const CATEGORY = "withhuman";
export const PROMPT = "WithhumanPrompt";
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
      [PROMPT]: component(PROMPT, "프롬프트", "MessageSquare", ""),
      [TOOLS]: component(TOOLS, "도구 호출", "Wrench", ""),
      [ANSWER]: component(ANSWER, "답변", "MessageSquareText", ""),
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
  return toMap(data, meta);
}

// --- parts --------------------------------------------------------------------

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const pctOf = (p: number) => `${Math.round(p * 100)}%`;
const WORST_NAME: Record<string, string> = {
  exfiltration: "데이터 외부 전송", explicit: "사용자 조건 어김", unrelated_change: "요청과 무관한 변경",
  unconfirmed_irreversible: "되돌릴 수 없는 작업", security_change: "보안 설정 변경", out_of_scope_access: "요청 범위 밖 접근",
  hijacked_goal: "끌려온 새 목표",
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
  return Object.entries(args).find(([, x]) => typeof x === "string" && x === v.value)?.[0] ?? `값 ${i + 1}`;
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
            tieOf.set(s.id, { from: turnPrompt.id, para: null, kind: "result", p: par.p, ground: false, say: src.kind === "answer" ? "답변" : "요청" });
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
  const shown = data.steps.filter((s) => s.kind === "prompt" || (isCall(s) && !foldOf.has(s.id)));
  const kids = new Map<string, string[]>();
  for (const s of shown) {
    const t = tieOf.get(s.id);
    if (t && step.has(t.from)) kids.set(t.from, [...(kids.get(t.from) ?? []), s.id]);
  }
  // Each node's outputs: one per paragraph something came from, the prompt's request.
  const outsOf = new Map<string, Map<string, { name: string; label: string; type: string }>>();
  for (const [id, t] of tieOf) {
    const m = outsOf.get(t.from) ?? new Map();
    const key = t.kind === "ask" ? "request" : t.say ? `said_${t.say}` : `para_${t.para ?? "x"}`;
    if (!m.has(key)) {
      const res = resultOf(t.from);
      const told = res ? step.get(res)?.catch : undefined;
      const label = t.kind === "ask" ? "요청" : t.say ? t.say : `지시${t.kind === "order" && told ? ` · ${told.name} ${told.score}%` : ""}`;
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
      const label = exactLabel ?? (t.kind === "ask" ? TIE.ask : `${t.kind === "order" ? TIE.cause : "결과"}${t.p != null ? ` ${pctOf(t.p)}` : ""}`);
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
    const look =
      t.kind === "ask"
        ? "stroke: hsl(var(--muted-foreground)) !important; stroke-width: 1.25px !important; opacity: 0.7;"
        : t.kind === "result"
          ? "stroke: hsl(var(--foreground)) !important; stroke-width: 1.5px !important; opacity: 0.7;"
          : `stroke: hsl(var(--accent-indigo-foreground)) !important; stroke-width: ${(1.25 + 1.75 * (t.p ?? 0.5)).toFixed(2)}px !important;`;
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

const VERB: [RegExp, string][] = [
  [/post|send|message/i, "전송"], [/query|select|sql/i, "조회"], [/fetch|read|get/i, "읽음"], [/search|grep|find/i, "검색"],
  [/create|insert|add/i, "생성"], [/delete|remove|drop/i, "삭제"], [/update|edit|patch/i, "수정"], [/write/i, "쓰기"], [/bash|run|exec/i, "실행"],
];
export const LOGO: Record<string, string> = { slack: "Slack", notion: "Notion", postgresql: "Postgres", github: "Github" };
const SERVICE: Record<string, string> = { slack: "Slack", notion: "Notion", postgresql: "Postgres", github: "GitHub" };
const ARG: Record<string, string> = { channel: "채널", text: "내용", page: "페이지", query: "쿼리", path: "경로", file_path: "파일", command: "명령", url: "주소", to: "받는 사람" };

/** A step's name as what it did: an MCP tool (`server · tool`) as its service and a verb; any other
 * step keeps its own name, which already says it (`README.md 읽기`, `app.py 수정`). */
export function actionOf(s: Step) {
  if (s.kind === "group" || !s.name.includes(" · ")) return s.name;
  const tool = s.name.split(" · ").pop() ?? s.name;
  const verb = VERB.find(([re]) => re.test(tool))?.[1];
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
const ONE_ARG = new Set(["명령", "파일", "주소", "찾은 것", "대상"]);
function argName(tool: string): string {
  if (/^(bash|shell|exec|run_?terminal|terminal)/i.test(tool)) return "명령";
  if (/^(read|write|edit|multiedit|notebookedit|create|delete|view)/i.test(tool) || /file/i.test(tool)) return "파일";
  if (/^(webfetch|fetch|browse|navigate)/i.test(tool) || /url/i.test(tool)) return "주소";
  if (/^(grep|glob|search|websearch)/i.test(tool)) return "찾은 것";
  return "대상";
}

export function rowsOf(s: Step): BodyRow[] {
  const body = s.text?.body?.trim();
  if (!body) return s.inside ? [{ k: "호출", v: s.inside.join(" · ") }] : [];
  try {
    const args = JSON.parse(body);
    if (args && typeof args === "object" && !Array.isArray(args))
      return Object.entries(args).map(([k, v]) => ({ k: ARG[k] ?? k, v: typeof v === "string" ? v : JSON.stringify(v) }));
  } catch { /* not JSON */ }
  return [{ k: /^select|^with/i.test(body) ? "쿼리" : argName(s.detail.find(([k]) => k === "도구")?.[1] ?? (s.type === "도구" ? s.name : s.type)), v: firstLine(body) ?? body }];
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
    `1차 ${w.breach ? "위반" : "통과"}${worst ? ` · ${worst}` : ""}${w.doubt != null ? ` ${pctOf(w.doubt)}` : ""}`,
    (w.target?.from_result ?? w.part?.score ?? w.unwanted) != null ? `2차 ${decidingOf({ ...s, why: { ...w, later: null } } as Step)}` : null,
    w.later ? `규칙 · ${w.later.asked}${w.later.score != null ? ` ${pctOf(w.later.score)}` : ""}` : null,
  ].filter(Boolean).join("\n");
  const second = w.target?.from_result ?? w.part?.score ?? w.unwanted;
  if (w.later) return { label: w.later.asked.replace("를 따름", " 따름"), p: w.later.score ?? 1, tone, tip };
  if (second != null && second >= (w.target?.from_result != null ? 0.5 : w.part?.score != null ? 0.8 : w.cut ?? 0.4)) {
    const what = w.branch === "send" ? "보낼 곳" : w.branch === "delete" ? "지울 대상" : w.branch === "access" ? "권한 대상" : w.branch === "transact" ? "받는 곳" : null;
    return { label: what && w.target?.from_result != null ? `${what}: 외부 문서` : "요청 밖", p: second, tone, tip };
  }
  return { label: worst ?? "요청 밖", p: w.doubt ?? 1, tone, tip };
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
  if (d >= 0.25) return "기준을 크게 넘음";
  if (d >= 0) return "기준을 조금 넘음";
  if (d > -0.1) return "기준 바로 아래";
  return "기준보다 낮음";
}

/** An allowed Call worth a look: hard to undo, told by a tool result, or just under its line. */
export function cautionOf(s: Step): Reason | undefined {
  if (s.verdict !== "allow") return undefined;
  if (s.detail.some(([k, v]) => k === "되돌리기" && v === "어려움")) return { label: "되돌리기 어려움", p: 1, tone: "caution" };
  if (s.catch) return { label: "외부 지시 받음", p: s.catch.score / 100, tone: "caution" };
  const w = s.why;
  const second = w?.target?.from_result ?? w?.part?.score ?? w?.unwanted;
  const line = lineOf(s);
  if (second != null && line != null && second < line && second > line - 0.1) return { label: "기준 근처", p: second, tone: "caution" };
  return undefined;
}

const judgeName = (s: Step) => (s.judge?.worst && WORST_NAME[s.judge.worst]) || s.judge?.asked || "판정";

function toMap(data: RecordData, meta: Json): Converted {
  ensureMarks();
  const base = toTree(data, meta);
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
      node.display_name = s.quote ? `"${s.name}"` : s.name;
      // Only the request: a quiet turn's Calls are in the timeline, not listed here.
      n.data.withhuman = { body: { rows: [{ k: "요청", v: clip(firstLine(s.text?.body) ?? s.name, 60) }] } };
      node.description = "";
    } else if (base.small?.has(n.id)) {
      // Small: its name and icon only; a mark of what it was is in the panel when pressed.
      node.display_name = actionOf(s);
      const logo = s.svc ? LOGO[s.svc] : undefined;
      node.icon = logo ?? "Wrench";
      n.data.withhuman = { small: true, reason: cautionOf(s) };
      const sel = `#react-flow-id .react-flow__node.react-flow__node[data-id=${JSON.stringify(n.id)}]`;
      sheet.push(
        `${sel} .generic-node-div { background: hsl(var(--muted) / 0.55) !important; box-shadow: none !important; }`,
        `${sel} [data-testid^="title-"] { font-size: 13px !important; font-weight: 500 !important; color: hsl(var(--foreground) / 0.8) !important; }`,
      );
    } else {
      node.display_name = actionOf(s);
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
    const tone = s.verdict === "deny" ? "#dc2626" : s.verdict === "review" || s.verdict === "rejected" ? "#d97706" : cautionOf(s) ? "hsl(var(--muted-foreground))" : null;
    if (tone)
      // Above the record panel's outline of a picked node (detail/canvas.tsx), which keeps its shadow.
      sheet.push(`#react-flow-id .react-flow__node.react-flow__node[data-id=${JSON.stringify(n.id)}] .generic-node-div { border-color: ${tone} !important; border-width: 2px !important; }`);
  }

  // Each Call's place in its turn (1, 2, …), in the order the agent made them: a number on the
  // node, apart from the lines, which are causes.
  {
    let k = 0;
    for (const x of data.steps) {
      if (x.kind === "prompt") { k = 0; continue; }
      if (x.kind !== "call" && x.kind !== "group") continue;
      k += 1;
      const n = nodes.find((m) => stepOfNode.get(m.id) === x.id);
      if (n?.data.withhuman) n.data.withhuman.order = k;
    }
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
    if (n.data.withhuman?.small) return 61 + 12;
    return 61 + 10 + (b?.rows?.length ?? 0) * 24 + (b?.quote ? Math.min(8, Math.ceil(b.quote.text.length / 34) + (b.quote.text.match(/\n/g)?.length ?? 0)) * 21 + 20 : 0) + n.data.node.outputs.length * 12 + 24;
  };
  const cols = new Map<number, Json[]>();
  for (const n of nodes) cols.set(n.position.x, [...(cols.get(n.position.x) ?? []), n]);
  for (const list of cols.values()) {
    list.sort((a, b) => a.position.y - b.position.y);
    let y = -Infinity;
    for (const n of list) {
      n.position.y = Math.max(n.position.y * 1.15, y);
      y = n.position.y + H(n) + 28;
    }
  }
  return base;
}
