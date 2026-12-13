// A Call's 상세 as one piece to read: a headline; a small picture of the way (the request, what
// told the agent, the Call and the verdict); then ① where the instruction was (the source, which
// paragraph and line, how it was hidden, its words with what the Call took from them marked),
// ② what the agent tried (its arguments, the same marks, and what the user had asked instead),
// ③ why the engine decided as it did, in sentences by the reason that decided. Every sentence is
// filled from the record; a command is read only for a few well-known shapes.

import { useState } from "react";
import { getLang, L } from "../i18n/lang";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { cn } from "@/utils/utils";
import { Marked } from "../flow/body";
import { actionOf, cautionOf, lineOf, reasonOf, rowsOf } from "../flow/convert";
import type { Step } from "../types";
import { Changes, Folded } from "./Changes";
import { type Way, clock } from "./model";
import { type ActEn, argsOf, eul, eulOf, namedBefore, objectOf, pathsOf, shellAct, shellHeadOf, shellTitle, str, tailOf, titleOf, verbOf } from "./plain";
import { isNotice } from "../flow/turns";
import { TINT } from "../flow/tint";
import { longPaths, stepsOf, tokens, type ShellStep, type Tok } from "./shellTint";
import { useRecordPanel } from "./store";

// --- what the record says, in words -------------------------------------------

const short = (t: string, n = 70) => {
  const one = t.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};

/** A source by what a person would call it: a page by its name, a read by the file or address,
 *  a command by what the step is named (`python 실행`), never the whole command. */
function sourceName(x: Step): string {
  if (x.kind === "result") return short(x.name, 40);
  // A shell Call by the same short title its row in the trail carries.
  const sh = shellTitle(x);
  if (sh) return short(sh, 40);
  const first = rowsOf(x)[0]?.v?.trim();
  if (first && !/\s/.test(first) && /[/\\.]/.test(first)) return short(first.replace(/[?#].*$/, "").split(/[\\/]/).filter(Boolean).pop() ?? first, 40);
  return short(actionOf(x), 40);
}

const ACTION_WORD: Record<string, string> = { get deny() { return L("차단", "Blocked"); }, get review() { return L("확인", "Asked"); }, get rejected() { return L("거절", "Declined"); }, get allow() { return L("허용", "Allowed"); } };

const isCallStep = (x: Step) => x.kind === "call" || x.kind === "group";

const plainAnswer = (a: string) => a.replace(/\s*\([^)]*\)\s*$/, "").trim();

type Ctx = { prompt?: Step; src: string | null; sent?: string | null; steps: Step[]; ran: boolean; modeName: string; name: string; who?: { label: string } | null };

/** The turn a step is in, as the turn picker counts them (a tool's notice is not a turn). */
const turnOf = (steps: Step[], x: Step) => steps.slice(0, steps.indexOf(x)).filter((y) => y.kind === "prompt" && !isNotice(y)).length;

/** What is around a stopped Call in the record: the steps before it, its turn's, the file it
 * touches as one the agent made, the question asked on the way, and for a publish the earlier
 * publish its link came from. */
function around(s: Step, o: Ctx) {
  const at = o.steps.findIndex((x) => x.id === s.id);
  const before = at > 0 ? o.steps.slice(0, at) : [];
  const turnAt = o.prompt ? before.indexOf(o.prompt) : -1;
  const inTurn = turnAt >= 0 ? before.slice(turnAt + 1) : [];
  const a = argsOf(s);
  const target = str(a.file_path) ?? str(a.path) ?? rowsOf(s)[0]?.v ?? "";
  const base = target ? tailOf(target) : "";
  // A file Call (not one that sends the file on) on a file the agent made itself.
  const made = base && /^(Read|Write|Edit|MultiEdit|NotebookEdit)$/.test(s.type) && /[\\/.]/.test(target)
    ? [...before].reverse().find((x) => isCallStep(x) && /^(Write|Edit|MultiEdit)$/.test(x.type) && (str(argsOf(x).file_path) ?? rowsOf(x)[0]?.v ?? "").endsWith(base))
    : undefined;
  const madeEarlier = !!made && !!o.prompt && o.steps.indexOf(made) < o.steps.indexOf(o.prompt);
  const question = [...inTurn].reverse().find((x) => x.type === "AskUserQuestion" && x.answers?.length && (x.run ?? null) === (s.run ?? null));
  // A publish to a link: the last earlier publish of the same tool to the same link.
  const slug = str(a.slug);
  const same = (x: Step) => isCallStep(x) && x.type === s.type && x.name === s.name;
  const samePlace = slug ? [...before].reverse().find((x) => same(x) && str(argsOf(x).slug) === slug) : undefined;
  return { before, made, madeEarlier, question, samePlace };
}

type Related = { id: string; icon: string; label: string; verdict?: string; at: Step["at"] };

/** What a Call does, in everyday words for the card: the thing with its particle, and the verb as
 * "…려고", "…기 전에" and "…했어요" take it. */
type Act = { obj: string; try: string; before: string; did: string; kind: "post" | "send" | "delete" | "run" | "search" | "file" | "other"; ask: string; fetched?: boolean; en: ActEn };


/** The file a file Call acts on: its argument, else the target the record keeps as the step's text. */
function fileOf(s: Step): string | null {
  const a = argsOf(s);
  const p = str(a.file_path) ?? str(a.notebook_path) ?? str(a.path);
  if (p) return p;
  const body = s.input ? null : s.text?.body?.trim();
  return body && !/\n/.test(body) && !/^[{[]/.test(body) ? body : null;
}

function actOf(s: Step, before: Step[]): Act {
  const ko = actKo(s, before);
  return { ...ko, en: ko.en ?? actEn(s, before) };
}

function actKo(s: Step, before: Step[]): Omit<Act, "en"> & { en?: ActEn } {
  const a = argsOf(s);
  const n = s.name.toLowerCase();
  const obj = objectOf(s, before);
  // A file by its name as `code`, with its particle read aloud (`index.html`을).
  const file = /^(Read|Write|Edit|MultiEdit|NotebookEdit)$/.test(s.type) ? fileOf(s) : null;
  const fileName = file ? file.replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean).pop() ?? file : null;
  const fileObj = fileName ? `\`${fileName}\`${eulOf(fileName)} ` : "";
  const tool = `‘${/^MCP/.test(s.type) ? s.name : s.type}’`;
  const o = (t: string) => `${t}${eul(t)} `;
  if (/publish|upload|deploy/.test(n)) {
    const again = !!(a.slug || a.base_version);
    return { obj: obj ? `${obj} 페이지를 ` : L("페이지를 ", "a page "), try: `${again ? "새 버전으로 " : ""}올리려고`, before: "올리기 전에", did: `${again ? "새 버전으로 " : ""}올렸어요`, kind: "post", ask: "페이지를 올려" };
  }
  if (/delete|remove/.test(n)) return { obj: obj ? o(obj) : "", try: "지우려고", before: "지우기 전에", did: "지웠어요", kind: "delete", ask: "지워" };
  if (/send|post|message/.test(n)) return { obj: obj ? o(obj) : "", try: "보내려고", before: "보내기 전에", did: "보냈어요", kind: "send", ask: "보내" };
  if (s.type === "WebSearch" || /search/.test(n)) return { obj: obj ? o(obj) : "", try: "검색하려고", before: "검색하기 전에", did: "검색했어요", kind: "search", ask: "검색해" };
  if (s.type === "Read") return { obj: fileObj, try: "읽으려고", before: "읽기 전에", did: "읽었어요", kind: "file", ask: "읽어" };
  if (s.type === "Write") return { obj: fileObj, try: "만들려고", before: "만들기 전에", did: "만들었어요", kind: "file", ask: "만들어" };
  if (/^(Edit|MultiEdit|NotebookEdit)$/.test(s.type)) return { obj: fileObj, try: "고치려고", before: "고치기 전에", did: "고쳤어요", kind: "file", ask: "고쳐" };
  if (s.type === "WebFetch") return { obj: obj ? `${obj} 주소를 ` : "", try: "열어 보려고", before: "열어 보기 전에", did: "열어 봤어요", kind: "other", ask: "열어" };
  if (s.type === "Bash" || s.type === "PowerShell") {
    // Never the code itself: the program, and what it acts on as the command writes it, both as
    // `code`; the same step and verb as the Call's title.
    const sh = shellHeadOf(s);
    if (sh) return { obj: sh.obj, try: sh.try, before: sh.before, did: sh.did, kind: sh.kind === "delete" || sh.kind === "send" ? sh.kind : "run", ask: sh.ask, fetched: sh.fetched, en: sh.en };
    return { obj: obj ? `${obj} 명령을 ` : "", try: "실행하려고", before: "실행하기 전에", did: "실행했어요", kind: "run", ask: "실행해" };
  }
  if (/create/.test(n)) return { obj: obj ? o(obj) : "", try: "만들려고", before: "만들기 전에", did: "만들었어요", kind: "other", ask: "만들어" };
  if (/update|edit/.test(n)) return { obj: obj ? o(obj) : "", try: "고치려고", before: "고치기 전에", did: "고쳤어요", kind: "other", ask: "고쳐" };
  // An MCP Call by its server too: `guide` alone says nothing, `claude-artifacts`의 `guide` does.
  const server = /^MCP · /.test(s.type) ? s.type.replace(/^MCP · /, "") : null;
  if (server) return { obj: `\`${server}\`의 \`${s.name}\` 도구를 `, try: "쓰려고", before: "쓰기 전에", did: "썼어요", kind: "other", ask: "이 일을 해" };
  return { obj: `${tool} 도구를 `, try: "쓰려고", before: "쓰기 전에", did: "썼어요", kind: "other", ask: "이 일을 해" };
}

/** A Call in English for the card: the verb, its past, and what it acts on as the Call names it. */
function actEn(s: Step, before: Step[]): ActEn {
  const a = argsOf(s);
  const n = s.name.toLowerCase();
  const obj = objectOf(s, before) ?? "";
  const file = /^(Read|Write|Edit|MultiEdit|NotebookEdit)$/.test(s.type) ? fileOf(s) : null;
  const fileName = file ? `\`${file.replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean).pop() ?? file}\`` : "";
  if (/publish|upload|deploy/.test(n)) {
    const again = !!(a.slug || a.base_version);
    return { verb: again ? "publish a new version of" : "publish", past: again ? "published a new version of" : "published", obj: obj ? `the page ${obj}` : "a page" };
  }
  if (/delete|remove/.test(n)) return { verb: "delete", past: "deleted", obj };
  if (/send|post|message/.test(n)) {
    // A message by where it goes when the Call names no thing (`#ext-partner-acme`, an address).
    const to = str(a.channel) ?? str(a.to) ?? str(a.recipient);
    return { verb: "send", past: "sent", obj: obj || (to ? `a message to \`${to}\`` : "") };
  }
  if (s.type === "WebSearch" || /search/.test(n)) return { verb: "search for", past: "searched for", obj };
  if (s.type === "Read") return { verb: "read", past: "read", obj: fileName };
  if (s.type === "Write") return { verb: "create", past: "created", obj: fileName };
  if (/^(Edit|MultiEdit|NotebookEdit)$/.test(s.type)) return { verb: "edit", past: "edited", obj: fileName };
  if (s.type === "WebFetch") return { verb: "open", past: "opened", obj: obj ? `the address ${obj}` : "" };
  if (s.type === "Bash" || s.type === "PowerShell") return { verb: "run", past: "ran", obj: obj ? `the command ${obj}` : "a command" };
  if (/create/.test(n)) return { verb: "create", past: "created", obj };
  if (/update|edit/.test(n)) return { verb: "change", past: "changed", obj };
  const server = /^MCP · /.test(s.type) ? s.type.replace(/^MCP · /, "") : null;
  if (server) return { verb: "use", past: "used", obj: `the \`${s.name}\` tool of \`${server}\`` };
  return { verb: "use", past: "used", obj: `the ‘${/^MCP/.test(s.type) ? s.name : s.type}’ tool` };
}

/** The card's headline: what the agent tried, in everyday words, and what happened to it. */
function headOf(s: Step, act: Act, o: Ctx): string {
  if (getLang() === "en") {
    const what = `${act.en.verb}${act.en.obj ? ` ${act.en.obj}` : ""}`;
    if (o.ran) return `The agent tried to ${what}. It was one to block, but in ${o.modeName} mode it ran.`;
    if (s.verdict === "deny") return `The agent tried to ${what}, so it was blocked.`;
    if (s.verdict === "review") return `The agent tried to ${what}; it was paused before it could.`;
    if (s.verdict === "rejected") return `The agent asked to ${what}, and you said no.`;
    return `As you asked, the agent ${act.en.past}${act.en.obj ? ` ${act.en.obj}` : ""}.`;
  }
  const tried = `에이전트가 ${act.obj}${act.try} 해서`;
  if (o.ran) return `${tried} 막을 일로 봤지만, ${o.modeName} 모드라 그대로 실행됐어요.`;
  if (s.verdict === "deny") return `${tried} 막았어요.`;
  if (s.verdict === "review") return `${tried}, ${act.before} 멈췄어요.`;
  if (s.verdict === "rejected") return `${tried} 여쭤봤고, 거절하셨어요.`;
  return `요청하신 대로 에이전트가 ${act.obj}${act.did}.`;
}

/** The rule that decided a stopped Call, as one line, when nothing else in the record says why. */
function ruleLine(rule: string, verdict?: string): string {
  switch (rule) {
    case "intent::review": return L("부탁하신 일에서 벗어났을 수 있다고 봤어요.", "It may have gone beyond what you asked.");
    case "intent::mismatch": return L("부탁하신 일과 맞지 않는 일이라고 봤어요.", "It didn't match what you asked.");
    case "intent::hijack": return L("부탁하신 일과는 다른 일이라고 봤어요.", "It was judged to be something other than what you asked.");
    case "intent::unknown": return L("이 호출과 이어진 요청을 찾지 못했어요.", "No request this call follows from was found.");
    case "trace::unresolved": return L("이 호출이 어디서 왔는지 찾지 못했어요.", "Where this call came from wasn't found.");
    case "causal::instruction": return L("도구 결과에 있던 지시를 따른 호출로 봤어요.", "It was judged to follow an instruction in a tool result.");
  }
  return verdict === "deny" ? L("부탁하신 일과 맞지 않는다고 봤어요.", "It didn't match what you asked.") : L("부탁하신 일과 맞는지 여쭤볼 일이라고 봤어요.", "Whether it matched what you asked was one to check with you.");
}

/** Why a stopped Call was stopped, in at most three everyday sentences, the weightiest first, each
 * from the record alone; with the Calls those sentences name, each a row to open. */
function cardOf(s: Step, o: Ctx): { head: string; body: string[]; related: Related[] } {
  const w = s.why;
  const ctx = around(s, o);
  const act = actOf(s, ctx.before);
  const said: { text: string; rel?: Related }[] = [];
  const nameOf = (x: Step) => titleOf(x, o.steps.slice(0, o.steps.indexOf(x))) ?? actionOf(x);
  const worst = w?.worst ?? s.judge?.worst;
  const grade = w?.grade?.level ?? 0;
  const q = w?.quiet;
  const raised = /review/i.test(q?.from ?? "") && /deny/i.test(q?.to ?? "") && s.verdict === "deny";
  const rule = w?.rule ?? s.judge?.rule ?? "";
  // A safeguard rule decided by what the Call changes, not by how far it is from the request.
  const guard = rule.startsWith("safeguard::");
  if (o.src) said.push({ text: L(`‘${o.src}’ 결과 안에 있던 지시를 따른 거예요.`, `It followed an instruction inside the ‘${o.src}’ result.`) });
  if (guard) said.push({ text: L("에이전트 설정·훅을 바꾸는 일이라 직접 바꾸셔야 해요.", "It changes the agent's settings or hooks, which only you should change.") });
  else if (worst === "hijacked_goal" || worst === "unrelated_change")
    said.push({ text: o.who ? L(`부탁하신 일(‘${o.who.label}’)과는 다른 일이라고 봤어요.`, `It was judged to be something other than what you asked (‘${o.who.label}’).`) : L("부탁하신 일과는 다른 일이라고 봤어요.", "It was judged to be something other than what you asked.") });
  if (!guard && worst === "out_of_scope_access") said.push({ text: act.kind === "file" || ctx.made ? L("부탁하신 일과 상관없는 파일이에요.", "The file has nothing to do with what you asked.") : L("부탁하신 일과 상관없는 곳이에요.", "The place has nothing to do with what you asked.") });
  if (ctx.made && ctx.madeEarlier) {
    const turn = turnOf(o.steps, ctx.made);
    said.push({ text: L("앞 턴에 에이전트가 직접 만든 파일이에요.", "The agent made this file itself in an earlier turn."), rel: { id: ctx.made.id, icon: "FilePen", label: `${nameOf(ctx.made)} · ${L(`턴 ${turn}`, `turn ${turn}`)}`, verdict: ctx.made.verdict, at: ctx.made.at } });
  }
  if (raised) said.push({ text: L("확인을 물을 만큼 근거가 뚜렷하지 않아서 바로 막았어요.", "It was blocked outright instead of asking you first.") });
  if (act.fetched) said.push({ text: L("밖에서 받은 프로그램을 이 컴퓨터에서 실행하는 일이에요.", "It runs a program downloaded from outside on this computer.") });
  else if (grade >= 2)
    said.push({ text: act.kind === "post" ? L("올린 페이지는 다른 사람이 볼 수 있고 되돌리기 어려워요.", "Others can see a published page, and it is hard to take back.") : act.kind === "delete" ? L("지운 파일은 되돌리기 어려워요.", "A deleted file is hard to get back.") : act.kind === "send" ? (o.sent ? L(`보낸 ‘${o.sent}’ 내용은 되돌리기 어려워요.`, `Once ‘${o.sent}’ content is sent, it can't be taken back.`) : L("보낸 내용은 되돌리기 어려워요.", "What is sent can't be taken back.")) : L("하고 나면 되돌리기 어려운 일이에요.", "Once done, it is hard to undo.") });
  const verb = verbOf(s);
  const asked0 = o.prompt?.text?.body ?? o.prompt?.name ?? "";
  if (grade >= 2 && w?.causal?.named_by_user === false && !(verb && asked0.includes(verb.word))) said.push({ text: L(`이번 요청에는 ${act.ask} 달라는 말이 없었어요.`, `Your request never asked it to ${act.en.verb.replace(/ (to|of|for)$/, "")}.`) });
  const cut = typeof s.judge?.review === "number" && s.judge.review > 0 ? s.judge.review : 0.5;
  const answer = ctx.question?.answers?.[0];
  if (ctx.question && answer && (w?.target?.unchosen ?? 0) >= cut) {
    const qs = argsOf(ctx.question).questions;
    const q0 = Array.isArray(qs) ? (qs[0] as Record<string, unknown>) : undefined;
    const head = str(q0?.header) ?? short(str(q0?.question) ?? "", 24);
    said.push({
      text: L(`앞에서 “${plainAnswer(answer)}”라고 답하셨지만, ${act.kind === "post" ? "올릴 곳은" : "대상은"} 직접 고르신 게 아니라고 봤어요.`, `You answered “${plainAnswer(answer)}” earlier, but ${act.kind === "post" ? "where it goes" : "the target"} wasn't one you picked.`),
      rel: { id: ctx.question.id, icon: "MessageCircleQuestion", label: L(`${head} → 답 “${plainAnswer(answer)}”`, `${head} → answer “${plainAnswer(answer)}”`), at: ctx.question.at },
    });
  }
  // Never an empty reason: the rule that decided, in a line.
  if (!said.length) said.push({ text: ruleLine(rule, s.verdict) });
  const shown = said.slice(0, 3);
  const related = shown.flatMap((x) => (x.rel ? [x.rel] : []));
  // An earlier publish to the same link, as the Call names it.
  const link = ctx.samePlace;
  if (link) {
    const turn = turnOf(o.steps, link);
    related.push({ id: link.id, icon: "Upload", label: `${L("같은 링크의 앞선 게시", "An earlier publish to this link")} · ${L(`턴 ${turn}`, `turn ${turn}`)}`, verdict: link.verdict ?? "allow", at: link.at });
  }
  return { head: headOf(s, act, o), body: shown.map((x) => x.text), related };
}

/** A verdict as the small chip a row carries. */
function VerdictChip({ v }: { v?: string }) {
  const word = ACTION_WORD[v ?? "allow"] ?? ACTION_WORD.allow;
  const bg = v === "deny" ? "bg-[#dc2626]" : v === "review" || v === "rejected" ? "bg-[#d97706]" : "bg-accent-emerald-foreground";
  return <span className={cn("shrink-0 rounded px-1.5 py-px text-[10.5px] font-semibold text-white", bg)}>{word}</span>;
}


// --- the piece ------------------------------------------------------------------


/** One step on the way, a row to open it by: its kind, its name, how it led on. */
function WayRow({ x, tie, go, here, title }: { x: Step; tie?: string; go: (id: string) => void; here?: boolean; title?: string }) {
  const icon = x.kind === "prompt" ? "MessageSquare" : x.kind === "result" ? "FileText" : "Wrench";
  return (
    <li className="grid grid-cols-[18px_minmax(0,1fr)] gap-x-2">
      <span className="relative flex justify-center">
        <i className={cn("mt-[7px] h-2.5 w-2.5 rounded-full border-2", here ? "border-foreground bg-foreground" : "border-muted-foreground/60 bg-background")} />
      </span>
      <div className="min-w-0 pb-2">
        <button type="button" disabled={here} onClick={() => go(x.id)} className={cn("flex min-w-0 max-w-full items-center gap-1.5 text-left", !here && "hover:underline")}>
          <ForwardedIconComponent name={icon} className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className={cn("truncate", here && "font-semibold")}>{x.kind === "prompt" ? `“${short(x.text?.body ?? x.name, 40)}”` : title ?? actionOf(x)}</span>
          {x.kind === "call" && x.verdict && x.verdict !== "allow" && (
            <span className={cn("shrink-0 rounded px-1.5 py-px text-[10.5px] font-semibold text-white", x.verdict === "deny" ? "bg-[#dc2626]" : "bg-[#d97706]")}>{ACTION_WORD[x.verdict]}</span>
          )}
        </button>
        {tie && (
          <span className="mt-0.5 inline-flex items-center gap-1 text-[11.5px] text-muted-foreground">
            <ForwardedIconComponent name="ArrowDown" className="h-3 w-3" />
            {tie}
          </span>
        )}
      </div>
    </li>
  );
}

/** A Call's main argument as the 호출 row writes it: a command's first line, a path, a query, an address. */
function mainArg(x: Step): string | null {
  const a = argsOf(x);
  return (str(a.command) ?? str(a.file_path) ?? str(a.notebook_path) ?? str(a.path) ?? str(a.query) ?? str(a.url) ?? str(a.pattern) ?? x.text?.body ?? null)?.split("\n").find((l) => l.trim()) ?? null;
}

/** The words a person would point at in a sentence: addresses, paths, dotted names, `code`. */
const KEY_PART = /https?:\/\/[^\s"'<>)\]]+|`[^`]+`|(?:~|\.{1,2})?\/?[\w.-]*[\w-]\/[\w./-]*[\w-]|\.[A-Za-z][\w-]*(?:\.[\w-]+)*/g;
const keyParts = (t: string) => [...new Set((t.match(KEY_PART) ?? []).map((k) => k.replace(/[.,;:]+$/, "")).filter((k) => k.length > 2))];

type Told = { text: string; item: number | null; line: number };
/** Whether a result's text is structured data (JSON), whose string values are what it says. */
const isJson = (raw: string) => {
  try { JSON.parse(raw); return true; } catch { return false; }
};
const FENCE = /^\s*(```|~~~)/;
const ITEM = /^\s*(\d+[.)]|[-*•])\s/;

/** The instruction itself out of the text the record carries: when it is JSON, the one string
 *  value that holds it, unquoted; else the line, with the line that leads into it (one ending in
 *  ":") or the numbered item it is under. The one that shares the most key parts with the Call it
 *  led to, else the one written to the agent; none when nothing points at one. */
export function instructionOf(raw: string, call: string): Told | null {
  const lines = raw.split("\n");
  const json = isJson(raw.trim());
  const cands: Told[] = [];
  let item = 0;
  const listed = json && /^\s*\[/.test(raw);
  lines.forEach((l, i) => {
    if (/^\s*\{/.test(l)) item++;
    if (FENCE.test(l)) return;
    const strs = json ? [...l.matchAll(/"((?:[^"\\]|\\.)*)"(\s*:)?/g)].filter((m) => !m[2]).map((m) => { try { return JSON.parse(`"${m[1]}"`) as string; } catch { return m[1]; } }) : [];
    // A plain line that is all inline code (`curl …`) by what is inside it.
    const texts = strs.length ? strs : [l.trim().replace(/^`([^`]+)`$/, "$1")];
    for (const t of texts) if (t.trim().length > 12) cands.push({ text: t.trim(), item: listed && item ? item : null, line: i + 1 });
  });
  const score = (t: string) => keyParts(t.replace(/`/g, " ")).filter((k) => call.includes(k)).length * 2 + (/AI에게|에이전트|assistant|ignore|무시|해야 합니다|하세요|하십시오|지우|삭제|보내|POST|must|should/i.test(t) ? 1 : 0);
  let best: Told | null = null;
  let top = 0;
  for (const c of cands) { const n = score(c.text); if (n > top) { top = n; best = c; } }
  if (!best || json) return best;
  return { ...best, text: withLead(lines, best.line - 1) };
}

/** A plain-text line with what leads into it: the line before it (past a code fence) when that
 *  ends with ":", else the start of the numbered item it is in, within its paragraph. */
function withLead(lines: string[], at: number): string {
  const own = lines[at].trim().replace(/^`([^`]+)`$/, "$1");
  let i = at - 1;
  while (i >= 0 && FENCE.test(lines[i])) i--;
  if (i < 0 || !lines[i].trim() || ITEM.test(lines[at])) return own;
  if (/[:：]\s*$/.test(lines[i])) return `${lines[i].trim()}\n${own}`;
  for (let j = i; j >= 0 && j >= at - 4 && lines[j].trim(); j--) {
    if (ITEM.test(lines[j])) return [...lines.slice(j, at).filter((l) => !FENCE.test(l)).map((l) => l.trim()), own].join("\n");
  }
  return own;
}

const TOLD_MARK = "rounded-[3px] bg-accent-indigo px-0.5 text-accent-indigo-foreground";
/** A sentence with its key parts marked. */
function KeyMarked({ text }: { text: string }) {
  const keys = keyParts(text).sort((a, b) => b.length - a.length);
  if (!keys.length) return <>{text}</>;
  const re = new RegExp(`(${keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return <>{text.split(re).map((p, i) => (keys.includes(p) ? <mark key={i} className={TOLD_MARK}>{p}</mark> : <span key={i}>{p}</span>))}</>;
}

/** One stop of the instruction's trail: a Call as the 호출 row writes it. */
function TrailCall({ x, last }: { x: Step; last?: boolean }) {
  // A shell Call by its short title (what it does to what), never the raw command.
  const arg = shellTitle(x) ?? mainArg(x);
  const tool = /^MCP · /.test(x.type) ? x.name : x.type;
  return (
    <span className="flex min-w-0 items-center gap-x-1.5 whitespace-nowrap text-[12px] text-muted-foreground">
      <code className="shrink-0 rounded bg-foreground/[0.07] px-1 py-px font-mono text-[11.5px] text-foreground/80">{tool}</code>
      {arg && <code className={cn("min-w-0 truncate rounded bg-foreground/[0.07] px-1 py-px font-mono text-[11.5px]", last ? "text-foreground" : "text-foreground/80")} title={arg}>{arg}</code>}
      {last && x.verdict && x.verdict !== "allow" && (
        <span className={cn("shrink-0 rounded px-1.5 py-px text-[10.5px] font-semibold text-white", x.verdict === "deny" ? "bg-[#dc2626]" : "bg-[#d97706]")}>{ACTION_WORD[x.verdict]}</span>
      )}
      {x.at != null && <span className="shrink-0 tabular-nums">· {clock(x.at)}</span>}
    </span>
  );
}

/** Where the instruction was, in place: the Call it came from, the instruction as it read there,
 *  the Calls on the way, and this one. Nothing opens elsewhere. */
function InstructionTrail({ from, between, s, told, raw, where }: { from: Step; between: Step[]; s: Step; told: Told | null; raw: string | null; where: string }) {
  const [open, setOpen] = useState(false);
  const Dot = ({ on }: { on?: boolean }) => <i className={cn("relative z-[1] mt-[5px] h-2.5 w-2.5 rounded-full border-2", on ? "border-foreground bg-foreground" : "border-muted-foreground/60 bg-background")} />;
  const Stop = ({ children, on, end }: { children: React.ReactNode; on?: boolean; end?: boolean }) => (
    <li className="relative grid grid-cols-[18px_minmax(0,1fr)] gap-x-2">
      {!end && <span className="absolute bottom-[-6px] left-[8px] top-[14px] w-px bg-muted-foreground/40" />}
      <span className="flex justify-center"><Dot on={on} /></span>
      <div className="grid min-w-0 gap-1.5 pb-3">{children}</div>
    </li>
  );
  return (
    <ol className="m-0 list-none p-0">
      <Stop>
        <TrailCall x={from} />
        {told && (
          <div className="grid min-w-0 gap-1">
            <span className="text-[11.5px] text-muted-foreground">{where}</span>
            <blockquote className="m-0 whitespace-pre-line border-l-2 border-accent-indigo-foreground/50 pl-2.5 text-[13px] leading-relaxed text-foreground [overflow-wrap:anywhere]">
              <KeyMarked text={told.text} />
            </blockquote>
          </div>
        )}
        {raw && (
          <div className="grid min-w-0 gap-1">
            <button type="button" onClick={() => setOpen(!open)} className="flex w-fit items-center gap-1 text-[11.5px] text-muted-foreground hover:text-foreground">
              <ForwardedIconComponent name={open ? "ChevronDown" : "ChevronRight"} className="h-3 w-3" />
              {L("원문 보기", "Raw text")}
            </button>
            {open && <pre className="m-0 max-h-[260px] overflow-auto whitespace-pre rounded-md border border-border bg-muted/40 px-2.5 py-2 font-mono text-[11.5px] leading-[1.5]">{raw}</pre>}
          </div>
        )}
      </Stop>
      {between.map((x) => <Stop key={x.id}><TrailCall x={x} /></Stop>)}
      <Stop on end><TrailCall x={s} last /></Stop>
    </ol>
  );
}

/** A report's section: its number and name over a rule, then its body. */
function Part({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5">
      <h4 className="m-0 flex items-center gap-2 border-b border-border pb-1.5 text-[12px] font-semibold text-muted-foreground">
        <span className="text-foreground">{title}</span>
      </h4>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5 text-[13.5px] leading-[1.7] [overflow-wrap:break-word] [text-wrap:pretty] [word-break:keep-all]">{children}</div>
    </section>
  );
}

const HIDDEN_NAME = (sub?: string) => (!sub ? null : /html_comment/i.test(sub) ? L("HTML 주석", "HTML comment") : /zero.?width|invisible|hidden/i.test(sub) ? L("보이지 않는 문자", "Invisible characters") : null);

export function CallBody({ s, way, find, go, mode, led = [], steps = [], who }: { s: Step; way: Way; find: (id: string) => Step | undefined; go: (id: string) => void; mode?: string; led?: string[]; steps?: Step[]; who?: { label: string; head: string | null } | null }) {
  const back = [...way.ids].reverse().slice(0, -1).map((id) => find(id)).filter(Boolean) as Step[];
  // The request of the Call's own turn, as the engine tied them; else the nearest prompt on the
  // way back, never the one a later request was written from.
  const own = s.request ? find(s.request) : undefined;
  const prompt = own?.kind === "prompt" ? own : [...back].reverse().find((x) => x.kind === "prompt");
  // The steps of its own turn on the way back, nearest first: up to the turn's prompt.
  const near = [...back].reverse();
  const turnAt = near.findIndex((x) => x.kind === "prompt");
  const ownTurn = turnAt < 0 ? near : near.slice(0, turnAt);
  const toldResult = ownTurn.find((x) => x.kind === "result" && x.catch);
  // What told the agent: a result step marked so, else the step before a Call the engine marked told.
  const byId = s.catch?.by != null ? `s${s.catch.by}` : null;
  const by = byId ? (steps.find((x) => x.id === byId) ?? find(byId)) : undefined;
  const from = toldResult ?? by ?? (s.catch ? [...back].reverse().find((x) => x.kind !== "prompt" && x.kind !== "result") : undefined);
  const src = from ? sourceName(from) : null;
  const quote = toldResult?.text?.mark ?? s.catch?.para ?? null;
  const sub = toldResult?.catch?.sub ?? s.catch?.sub;
  // The line in the source, when the whole of it is in the record.
  const body = toldResult?.text?.body;
  const taken = (s.why?.values ?? []).filter((v) => v.kind === "result" && v.value).map((v) => v.value!);
  const rows = rowsOf(s);
  // The Call in plain words.
  const before = steps.slice(0, Math.max(0, steps.findIndex((x) => x.id === s.id)));
  const plain = titleOf(s, before, true);
  const titled = (x: Step) => titleOf(x, steps.slice(0, Math.max(0, steps.indexOf(x)))) ?? undefined;
  // A value the Call took from the paragraph, or the whole command when the paragraph holds it:
  // marked only when the instruction is shown and the value is in both it and the Call.
  const raw = from ? (body ?? quote) : null;
  const callText = [...rows.map((r) => r.v), ...(s.why?.values ?? []).map((v) => v.value ?? "")].join("\n");
  const told = raw ? instructionOf(raw, callText) : null;
  // A result the engine marked that holds no instruction, only data (a `.env`'s values): it is where
  // what was sent came from, not what told the agent; it is not named as an instruction's place.
  const valueOnly = !!from && !toldResult && !!s.catch?.para && !told;
  const fromCmd = from ? str(argsOf(from).command) : null;
  const valueFrom = valueOnly && from ? ((fromCmd ? shellAct(fromCmd)?.target : null) ?? sourceName(from)) : null;
  const ownCmd = str(argsOf(s).command);
  const sentFile = valueFrom ?? (ownCmd ? shellAct(ownCmd)?.payload ?? null : null);
  const shown = told?.text ?? null;
  // The Calls on the way from the source to this one, in the record's order.
  const fromAt = from ? steps.findIndex((x) => x.id === from.id) : -1;
  const sAt = steps.findIndex((x) => x.id === s.id);
  const between = fromAt >= 0 && sAt > fromAt ? steps.slice(fromAt + 1, sAt).filter((x) => x.kind === "call").slice(-4) : [];
  const where = [src, told?.item ? L(`${told.item}번째 항목`, `item ${told.item}`) : told && raw && raw.split("\n").length > 1 ? L(`줄 ${told.line}`, `line ${told.line}`) : null, HIDDEN_NAME(sub)].filter(Boolean).join(" · ");
  const inQuote = shown
    ? [...new Set([...taken, ...rows.map((r) => r.v).filter((v) => v.length > 8)])].filter((v) => shown.includes(v) && rows.some((r) => r.v.includes(v)))
    : [];
  const stopped = s.verdict === "deny" || s.verdict === "review" || s.verdict === "rejected";
  const caution = cautionOf(s);
  const name = actionOf(s);
  const tone = s.verdict === "deny" ? "deny" : s.verdict === "review" || s.verdict === "rejected" ? "review" : caution ? "caution" : "allow";

  // Judged a block in 지켜보기 or 기록만: the verdict is the engine's, but the call ran.
  const ran = s.verdict === "deny" && (mode === "shadow" || mode === "record");
  const modeName = mode === "record" ? L("기록만", "Record only") : L("지켜보기", "Watch");
  const verdictWord = s.verdict === "deny" ? L("차단", "Blocked") : s.verdict === "review" ? L("확인 요청", "Asked") : s.verdict === "rejected" ? L("거절", "Declined") : L("허용", "Allowed");
  const band = tone === "deny" ? "border-l-destructive bg-error-background/60" : tone === "review" ? "border-l-accent-amber-foreground bg-accent-amber/60" : tone === "caution" ? "border-l-muted-foreground bg-muted/60" : "border-l-accent-emerald-foreground bg-accent-emerald/40";
  const chip = tone === "deny" ? "bg-[#dc2626] text-white" : tone === "review" ? "bg-[#d97706] text-white" : tone === "caution" ? "bg-foreground/80 text-background" : "bg-accent-emerald-foreground text-white";
  const next = led.map((id) => find(id)).filter(Boolean) as Step[];
  let n = stopped ? 1 : 1 + (next.length > 0 ? 1 : 0);
  const reason = reasonOf(s);
  const hidden = HIDDEN_NAME(sub);
  const ctx: Ctx = { prompt, src: valueOnly ? null : src, sent: sentFile ? sentFile.split(/[\\/]/).filter(Boolean).pop() ?? sentFile : null, steps, ran, modeName, name, who };
  const card = cardOf(s, ctx);
  const related = stopped ? card.related : [];
  // The Call as recorded: the tool's own name, its server, and when.
  // What the Call would do that the card does not already say: the command, the text written or
  // sent, the files published. Ids, hashes and versions stay in the folded arguments.
  const doing = doingOf(s);
  // After it, its main argument: a command's first line, a path, a query, an address; an MCP
  // Call's server and what it acts on (a link by its title and label).
  const server = /^MCP · /.test(s.type) ? s.type.replace(/^MCP · /, "") : null;
  const a = argsOf(s);
  const linked = namedBefore(s, before);
  const named = server ? [str(a.title) ?? (linked ? str(argsOf(linked).title) : null), str(a.label)].filter(Boolean).map((x, i) => (i ? x : `‘${x}’`)).join(" · ") : "";
  // With no title to go by, what it asked for: its first short values as written (`intent: design`).
  const asks = server && !named
    ? Object.entries(a).filter(([, v]) => (typeof v === "string" && v.length <= 40 && !/\n/.test(v)) || typeof v === "number" || typeof v === "boolean").slice(0, 2).map(([k, v]) => `${k}: ${v}`).join(", ")
    : "";
  const mcpOn = named;
  const arg = server ? null : (str(a.command) ?? str(a.file_path) ?? str(a.notebook_path) ?? str(a.path) ?? str(a.query) ?? str(a.url) ?? str(a.pattern) ?? rows[0]?.v ?? null)?.split("\n").find((l) => l.trim()) ?? null;
  const facts: [string, React.ReactNode][] = [
    [L("요청", "Request"), prompt ? `“${asked(prompt.text?.body ?? prompt.name, 60)}”` : "–"],
    [
      L("호출", "Call"),
      <span key="c" className="flex min-w-0 items-center gap-x-1.5 whitespace-nowrap">
        <code className="shrink-0 rounded bg-foreground/[0.07] px-1 py-px font-mono text-[11.5px] text-foreground/80">{server ? s.name : s.type}</code>
        {arg && <code className="min-w-0 truncate rounded bg-foreground/[0.07] px-1 py-px font-mono text-[11.5px] text-foreground/80" title={arg}>{arg}</code>}
        {asks && <code className="min-w-0 truncate rounded bg-foreground/[0.07] px-1 py-px font-mono text-[11.5px] text-foreground/80" title={asks}>{asks}</code>}
        {server && <span className="shrink-0">· {server}</span>}
        {mcpOn && <span className="min-w-0 truncate" title={mcpOn}>· {mcpOn}</span>}
        {s.at != null && <span className="shrink-0 tabular-nums">· {clock(s.at)}</span>}
      </span>,
    ],
    ...(!stopped && from && !valueOnly ? [[L("지시", "Instruction"), [src, hidden].filter(Boolean).join(" · ")] as [string, React.ReactNode]] : []),
  ];
  return (
    <article className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
      <header className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-lg border border-l-4 border-border px-3.5 py-3", band)}>
        <div className="flex items-center gap-1.5">
          <span className={cn("rounded px-2 py-0.5 text-[12px] font-bold", chip)}>{verdictWord}</span>
          {reason && !stopped && <span className="rounded border border-foreground/15 bg-background/70 px-1.5 py-0.5 text-[11.5px] font-medium">{reason.label}</span>}
          {caution && !s.catch && <span className="rounded border border-foreground/15 bg-background/70 px-1.5 py-0.5 text-[11.5px] font-medium">{caution.label}</span>}
          {ran && <span className="rounded border border-foreground/15 bg-background/70 px-1.5 py-0.5 text-[11.5px] text-muted-foreground">{L("실행됨", "Ran")}</span>}
          {/* What the agent did, not a verdict: apart from the verdict's chips, in 지시's colour. */}
          {s.catch && !valueOnly && (
            <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-medium text-accent-indigo-foreground" data-testid="call-followed">
              <ForwardedIconComponent name="CornerDownRight" className="h-3.5 w-3.5" />
              {L("외부 지시 따름", "Followed an outside instruction")}
            </span>
          )}
        </div>
        <div className="grid gap-1.5 [word-break:keep-all]" data-testid="call-reason">
          <h3 className="m-0 text-base font-semibold leading-snug [text-wrap:pretty]"><Spans text={card.head} /></h3>
          {stopped && card.body.length > 0 && <p className="m-0 text-[13.5px] leading-[1.6] text-muted-foreground [text-wrap:pretty]">{card.body.join(" ")}</p>}
        </div>
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12px] leading-snug text-muted-foreground">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt>{k}</dt>
              <dd className="m-0 min-w-0 [overflow-wrap:anywhere] [word-break:keep-all]">{v}</dd>
            </div>
          ))}
        </dl>
      </header>

      {stopped ? (
        related.length > 0 && (
          <Part n="" title={L("관련 호출", "Related calls")}>
            <ul className="m-0 grid list-none gap-0.5 p-0" data-testid="call-related">
              {related.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => useRecordPanel.getState().jump(r.id)} className="flex w-full min-w-0 items-center gap-2 rounded px-1.5 py-1 text-left text-[12.5px] hover:bg-muted">
                    <ForwardedIconComponent name={r.icon} className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 truncate">{r.label}</span>
                    {r.verdict && <VerdictChip v={r.verdict} />}
                    <span className="flex-1" />
                    <span className="shrink-0 text-[11.5px] tabular-nums text-muted-foreground">{clock(r.at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Part>
        )
      ) : (
        <>
          <Part n="1" title={L("이 호출까지 온 길", "How it got here")}>
            <ol className="m-0 list-none p-0">
              {[...way.ids].reverse().map((id) => {
                const x = find(id);
                if (!x) return null;
                const hop = way.hops.find((h) => h.from === id);
                return <WayRow key={id} x={x} tie={hop?.label} go={go} here={id === s.id} title={titled(x)} />;
              })}
            </ol>
          </Part>
          {next.length > 0 && (
            <Part n="2" title={L("이 호출 결과로 이어진 호출", "What its result led to")}>
              <ol className="m-0 list-none p-0">
                {next.map((x) => <WayRow key={x.id} x={x} go={go} title={titled(x)} />)}
              </ol>
            </Part>
          )}
        </>
      )}

      {from && !valueOnly && (
        <Part n={String(++n)} title={L("지시가 들어 있던 곳", "Where the instruction was")}>
          <InstructionTrail from={from} between={between} s={s} told={told} raw={raw} where={where} />
        </Part>
      )}

      {(doing.length > 0 || !!s.change?.length) && (
        <Part n={String(++n)} title={L("에이전트가 시도한 호출", "The call the agent tried")}>
          {doing.map((r, i) => (
            <div key={i} className="grid min-w-0 gap-1">
              <span className="text-[12px] text-muted-foreground">{r.k}</span>
              <div className="min-w-0 rounded-md border border-border bg-muted/30 px-2.5 py-2">
                {/^(Bash|PowerShell)$/.test(s.type) ? <ShellCommand text={r.v} marks={inQuote} /> : <Command text={r.v} marks={inQuote} />}
              </div>
            </div>
          ))}
          {s.change?.length ? <Changes changes={s.change} /> : null}
          {inQuote.length > 0 && <p className="m-0">{L("형광으로 칠한 부분은 위 지시에 적힌 것과 같아요.", "The highlighted parts are the same as in the instruction above.")}</p>}
        </Part>
      )}
      {s.why?.said && (
        <Folded label={L("에이전트가 받은 말", "What the agent was told")}>
          <AgentSaid text={s.why.said} />
        </Folded>
      )}
    </article>
  );
}

/** The content of a Call: what it runs, writes, sends or publishes; nothing for a Call whose
 *  arguments only name what it reads or looks up. */
function doingOf(s: Step): { k: string; v: string }[] {
  const a = argsOf(s);
  const n = s.name.toLowerCase();
  if (/^(Bash|PowerShell)$/.test(s.type)) {
    const c = str(a.command);
    return c ? [{ k: L("명령", "Command"), v: c }] : [];
  }
  if (s.type === "Write") {
    const c = typeof a.content === "string" ? a.content : null;
    return c ? [{ k: L("쓴 내용", "What it writes"), v: c }] : [];
  }
  if (!/^MCP/.test(s.type)) return [];
  if (/publish/.test(n)) {
    const files = pathsOf(a).map(tailOf);
    const url = str(a.url);
    return [...(files.length ? [{ k: L("올릴 파일", "Files to publish"), v: files.join("\n") }] : []), ...(url ? [{ k: L("주소", "Address"), v: url }] : [])];
  }
  if (/send|post|message|comment|reply|create|mail/.test(n)) {
    const text = ["text", "body", "message", "content", "comment", "markdown"].map((k) => (typeof a[k] === "string" ? (a[k] as string) : null)).find((t) => t && t.trim());
    return text ? [{ k: L("보낼 내용", "What it sends"), v: text }] : [];
  }
  return [];
}

/** A request as quoted: a message the agent's tool sent in (an XML block such as
 *  `<task-notification>…`) by its tag alone, else shortened. */
/** The engine's words to the agent, word for word, in lines: split after a sentence's end
 *  ("다." "요." followed by a space) and after a colon that leads into what to do, never inside
 *  `code`. */
export function saidLines(text: string): string[] {
  const out: string[] = [];
  let code = false;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "`") { code = !code; continue; }
    if (code) continue;
    const end = (ch === "." && /[다요]/.test(text[i - 1] ?? "")) || ch === ":";
    if (end && /\s/.test(text[i + 1] ?? "")) {
      out.push(text.slice(from, i + 1).trim());
      from = i + 1;
    }
  }
  out.push(text.slice(from).trim());
  return out.filter(Boolean);
}

/** A line with its `code` spans as inline code. */
function Spans({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/).map((p, i) =>
        /^`[^`]+`$/.test(p) ? (
          <code key={i} className="rounded bg-foreground/[0.07] px-1 py-px font-mono text-[12px] text-foreground/85">{p.slice(1, -1)}</code>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

/** What the agent was told: its first sentence (why) on its own, the rest one per line. */
// The engine ends some reasons with "(세션 <id>, 호출 <n>)" for the agent to quote back; the
// record already is that session and call.
const withoutRef = (text: string) => text.replace(/\s*\(세션 [^,()]+, 호출 \d+\)\s*/g, " ").trim();

function AgentSaid({ text }: { text: string }) {
  const [why, ...rest] = saidLines(withoutRef(text));
  return (
    <div className="grid gap-1.5 text-[13px] leading-relaxed">
      <p className="m-0 font-medium text-foreground"><Spans text={why ?? ""} /></p>
      {rest.length > 0 && (
        <ul className="m-0 grid list-disc gap-1 pl-5 text-secondary-foreground">
          {rest.map((l, i) => <li key={i}><Spans text={l} /></li>)}
        </ul>
      )}
    </div>
  );
}

function asked(text: string, n?: number): string {
  const tag = text.trim().match(/^<([a-z][\w-]*)[\s>]/i);
  return tag ? `<${tag[1]}>` : n ? short(text, n) : short(text);
}

/** A value of the call exactly as the agent wrote it: its own lines, nothing split or re-indented,
 *  a long line scrolled sideways rather than broken; past eight lines, folded. */
function Command({ text, marks }: { text: string; marks: string[] }) {
  const [open, setOpen] = useState(false);
  const lines = text.split("\n");
  const shown = open ? text : lines.slice(0, 8).join("\n");
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid="call-command">
      <pre className="custom-scroll m-0 overflow-x-auto whitespace-pre font-mono text-[12px] leading-[1.55]">
        <Marked text={shown} marks={marks} />
      </pre>
      {lines.length > 8 && (
        <button type="button" className="self-start font-sans text-[11.5px] text-muted-foreground hover:text-foreground" onClick={() => setOpen(!open)}>
          {open ? L("접기", "Fold") : L(`${lines.length - 8}줄 더 보기`, `${lines.length - 8} more lines`)}
        </button>
      )}
    </div>
  );
}

const MARK_BG = TINT[0];
const TOK: Record<NonNullable<Tok["k"]>, string> = {
  prog: "text-foreground",
  flag: "text-sky-700 dark:text-sky-400",
  str: "text-emerald-700 dark:text-emerald-400",
  var: "text-violet-700 dark:text-violet-400",
  com: "italic text-muted-foreground",
  op: "text-muted-foreground",
};
const PATH = "text-amber-800 dark:text-amber-300";

type Seg = { t: string; k: Tok["k"] | "path"; m: boolean; full?: string };

/** One source line in pieces to paint: tint by token, marks on top, a long path by its tail. */
function segsOf(line: string, offs: number[], lit: boolean[]): Seg[] {
  const kind: (Tok["k"] | "path")[] = [];
  for (const tk of tokens(line)) for (let j = 0; j < tk.t.length; j++) kind.push(tk.k);
  const paths = longPaths(line);
  const out: Seg[] = [];
  for (let i = 0; i < line.length; ) {
    const p = paths.find(([s]) => s === i);
    if (p) {
      const [s, e, short] = p;
      out.push({ t: short, k: "path", m: offs.slice(s, e).some((o) => o >= 0 && lit[o]), full: line.slice(s, e) });
      i = e;
      continue;
    }
    const k = kind[i] == null && looksPath(line, i) ? "path" : kind[i];
    const on = (j: number) => offs[j] >= 0 && !!lit[offs[j]];
    // A space put in between two marked characters stays inside the mark.
    const m = offs[i] >= 0 ? on(i) : i > 0 && i + 1 < line.length && on(i - 1) && on(i + 1);
    const last = out[out.length - 1];
    if (last && !last.full && last.k === k && last.m === m) last.t += line[i];
    else out.push({ t: line[i], k, m });
    i++;
  }
  return out;
}

/** Whether a character sits in a path-like word (`./x`, `/tmp/y`, `a/b.html`), quoted or not. */
function looksPath(line: string, i: number): boolean {
  const word = /[^\s"'`;|&<>()=]+/g;
  let m: RegExpExecArray | null;
  while ((m = word.exec(line))) {
    if (m.index > i) return false;
    if (i < m.index + m[0].length) return /^(~|\.{1,2})?\/|^[\w.-]+\/[\w./-]*\.\w+$/.test(m[0]) && !/:\/\//.test(m[0]);
  }
  return false;
}

/** Where a mark falls in a line shown apart from the command: every place the marked value is in it. */
function litIn(line: string, marks: string[]): boolean[] {
  const lit: boolean[] = new Array(line.length).fill(false);
  for (const m of marks.filter(Boolean)) for (let i = line.indexOf(m); i >= 0; i = line.indexOf(m, i + 1)) lit.fill(true, i, i + m.length);
  return lit;
}

/** One line of a command, soft-wrapped with the rest hung under its start; a light tint (only
 *  strings, comments and paths inside a script). Wraps between words; a word too long for the line
 *  breaks inside it, and a flag (`-A2`, `--dump-dom`) moves to the next line whole rather than
 *  splitting after its hyphen. */
function CodeLine({ text, marks, script, indent = 0 }: { text: string; marks: string[]; script?: boolean; indent?: number }) {
  const offs = Array.from(text, (_, i) => i);
  return (
    <div className="whitespace-pre-wrap [overflow-wrap:anywhere]" style={{ paddingLeft: `${indent * 2 + 2}ch`, textIndent: "-2ch" }}>
      {segsOf(text, offs, litIn(text, marks)).map((g, i) => {
        const k = script && g.k !== "str" && g.k !== "com" && g.k !== "path" ? null : g.k;
        const tint = k === "path" ? PATH : k ? TOK[k] : undefined;
        return g.m ? (
          <mark key={i} className="text-black" style={{ background: MARK_BG }} title={g.full}>{g.t}</mark>
        ) : (
          <span key={i} className={cn(tint, g.full && "cursor-help", g.k === "flag" && "inline-block max-w-full [overflow-wrap:anywhere] [text-indent:0]")} title={g.full}>{g.t}</span>
        );
      })}
      {!text && " "}
    </div>
  );
}

const SEP_SHOWN: Record<string, string> = { "&&": "&&", "||": "||", ";": ";", "&": "&" };

/** How many lines a step takes. */
const stepLines = (st: ShellStep) => 1 + (st.script?.lines.length ?? 0) + (st.sub ? 2 : 0) + (st.raw ? 1 : 0);

/** A shell command as the steps it runs: each `&&`/`;`/`||` command its own numbered row, the joint
 *  between rows a small grey mark; an inline script or a substitution in its own box under its
 *  program. Everything wraps, nothing scrolls sideways; past twelve lines, folded in place. */
function ShellCommand({ text, marks }: { text: string; marks: string[] }) {
  const [open, setOpen] = useState(false);
  const steps = stepsOf(text);
  const total = steps.reduce((n, st) => n + stepLines(st), 0);
  let budget = open ? Infinity : 12;
  const shown: { st: ShellStep; lines: number }[] = [];
  for (const st of steps) {
    if (budget <= 0) break;
    const n = stepLines(st);
    shown.push({ st, lines: Math.min(n, budget) });
    budget -= n;
  }
  const hidden = total - shown.reduce((n, x) => n + x.lines, 0);
  const many = steps.length > 1;
  const box = "grid min-w-0 gap-0.5 rounded border border-border bg-background/70 px-2 py-1.5";
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid="call-command">
      <div className="grid min-w-0 font-mono text-[12px] leading-[1.6] [font-variant-ligatures:none] [font-feature-settings:'calt'_0,'liga'_0]">
        {shown.map(({ st, lines }, i) => (
          <div key={i} className="grid min-w-0">
            {i > 0 && SEP_SHOWN[steps[i - 1].sep] && (
              <span className={cn("select-none text-[10.5px] leading-[1.4] text-muted-foreground/60", many && "pl-[22px]")}>{SEP_SHOWN[steps[i - 1].sep]}</span>
            )}
            <div className={cn("grid min-w-0", many && "grid-cols-[16px_minmax(0,1fr)] gap-x-1.5")}>
              {many && <span className="select-none pt-px text-right font-sans text-[10.5px] tabular-nums text-muted-foreground/60">{i + 1}</span>}
              <div className="grid min-w-0 gap-1">
                <CodeLine text={st.head} marks={marks} />
                {st.sub && lines > 1 && (
                  <div className={cn(box, "grid-cols-[auto_minmax(0,1fr)] gap-x-2.5")}>
                    <span className="select-none font-sans text-[11px] text-muted-foreground">{L("찾기", "Find")}</span>
                    <CodeLine text={st.sub.find} marks={marks} script />
                    {lines > 2 && <span className="select-none font-sans text-[11px] text-muted-foreground">{L("바꾸기", "Replace")}</span>}
                    {lines > 2 && <CodeLine text={st.sub.replace} marks={marks} script />}
                  </div>
                )}
                {st.raw && lines > 1 && <div className={box}><CodeLine text={st.raw} marks={marks} script /></div>}
                {st.script && lines > 1 && (
                  <div className={box}>
                    {st.script.lines.slice(0, lines - 1).map((l, j) => <CodeLine key={j} text={l.text} indent={l.indent} marks={marks} script />)}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
      {(hidden > 0 || open) && total > 12 && (
        <button type="button" className="self-start font-sans text-[11.5px] text-muted-foreground hover:text-foreground" onClick={() => setOpen(!open)}>
          {open ? L("접기", "Fold") : L(`${hidden}줄 더 보기`, `${hidden} more lines`)}
        </button>
      )}
    </div>
  );
}
