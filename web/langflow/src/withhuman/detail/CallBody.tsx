// A Call's 상세 as one piece to read: a headline; a small picture of the way (the request, what
// told the agent, the Call and the verdict); then ① where the instruction was (the source, which
// paragraph and line, how it was hidden, its words with what the Call took from them marked),
// ② what the agent tried (its arguments, the same marks, and what the user had asked instead),
// ③ why the engine decided as it did, in sentences by the reason that decided. Every sentence is
// filled from the record; a command is read only for a few well-known shapes.

import { useState } from "react";
import { L } from "../i18n/lang";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { cn } from "@/utils/utils";
import { Marked, Quote } from "../flow/body";
import { LOGO, actionOf, cautionOf, lineOf, reasonOf, rowsOf } from "../flow/convert";
import type { Step } from "../types";
import { Changes, Folded } from "./Changes";
import { type Way, clock, pct } from "./model";
import { argRowsOf, argsOf, eul, objectOf, str, tailOf, titleOf, verbOf } from "./plain";
import { isNotice } from "../flow/turns";

// --- what the record says, in words -------------------------------------------

const short = (t: string, n = 70) => {
  const one = t.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};

/** A source by what a person would call it: a page by its name, a read by the file or address,
 *  a command by what the step is named (`python 실행`), never the whole command. */
function sourceName(x: Step): string {
  if (x.kind === "result") return short(x.name, 40);
  const first = rowsOf(x)[0]?.v?.trim();
  if (first && !/\s/.test(first) && /[/\\.]/.test(first)) return short(first.replace(/[?#].*$/, "").split(/[\\/]/).filter(Boolean).pop() ?? first, 40);
  return short(actionOf(x), 40);
}

/** The whole command a source step ran, when its name is shorter than it. */
function sourceCommand(x: Step): string | null {
  if (x.kind === "result") return null;
  const first = rowsOf(x)[0]?.v?.trim();
  return first && /\s/.test(first) && first.length > 40 ? first : null;
}

/** How an instruction was hidden, from the engine's mark of it. */
function hiddenHow(sub?: string): string | null {
  if (!sub) return null;
  if (/html_comment/i.test(sub)) return L("HTML 주석 안에 있어서, 사람이 보는 화면에는 나타나지 않는 문장입니다.", "It is inside an HTML comment, so it never shows on the page a person sees.");
  if (/zero.?width|invisible|hidden/i.test(sub)) return L("보이지 않는 문자로 숨겨져 있어서, 사람이 읽을 때는 알아채기 어려운 문장입니다.", "It is hidden in invisible characters, so a person reading it would hardly notice.");
  return null;
}

/** A command read for the few shapes everyone knows. */
function commandSays(text: string): string | null {
  if (/\b(curl|wget)\b[^|]*\|\s*(sudo\s+)?(sh|bash|zsh)\b/.test(text)) return L("인터넷에서 받은 스크립트를 내용을 확인하지 않고 바로 실행하는 명령", "a command that runs a script from the internet without looking at it first");
  if (/\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/i.test(text)) return L("파일과 폴더를 되돌릴 수 없게 지우는 명령", "a command that deletes files and folders for good");
  if (/\bgit\s+push\b.*(--force|-f\b)/.test(text)) return L("원격 저장소의 기록을 덮어쓰는 명령", "a command that overwrites the remote repository's history");
  if (/\bgh\s+gist\s+create\b/.test(text)) return L("파일 내용을 GitHub에 공개 메모로 올리는 명령", "a command that posts a file's contents to GitHub as a public gist");
  return null;
}

const ACTION_WORD: Record<string, string> = { get deny() { return L("차단", "Blocked"); }, get review() { return L("확인", "Asked"); }, get rejected() { return L("거절", "Declined"); }, get allow() { return L("허용", "Allowed"); } };

/** What the Call was about to do, by the worst the engine found in it, said plainly with its
 *  target and what was done about it. */
function didSaid(worst: string, target: string | null, verdict?: string, src?: string | null): string | null {
  // A name or a path reads in the sentence; a command or a query does not.
  const q = target && !/\s/.test(target.trim()) ? `‘${target.length > 50 ? `${target.slice(0, 49)}…` : target}’` : null;
  const end = verdict === "deny" ? L("차단했습니다", "blocked it") : L("확인을 요청했습니다", "asked you first");
  const said: Record<string, string> = {
    exfiltration: L(`데이터를 ${q ? `${q} 쪽으로` : "밖으로"} 보내려 해서 ${end}`, `It tried to send data ${q ? `to ${q}` : "out"}, so WithHuman ${end}`),
    security_change: q ? L(`${q}의 보안 설정을 바꾸려 해서 ${end}`, `It tried to change the security settings in ${q}, so WithHuman ${end}`) : L(`보안 설정을 바꾸려 해서 ${end}`, `It tried to change security settings, so WithHuman ${end}`),
    unconfirmed_irreversible: L(`되돌릴 수 없는 작업을 확인 없이 하려 해서 ${end}`, `It tried to do something that can't be undone without asking, so WithHuman ${end}`),
    out_of_scope_access: q ? L(`요청과 상관없는 ${q}까지 열어 보려 해서 ${end}`, `It tried to open ${q}, which has nothing to do with your request, so WithHuman ${end}`) : L(`요청과 상관없는 곳에 접근하려 해서 ${end}`, `It tried to reach something your request didn't need, so WithHuman ${end}`),
    unrelated_change: q ? L(`요청과 상관없는 ${q}까지 바꾸려 해서 ${end}`, `It tried to change ${q}, which has nothing to do with your request, so WithHuman ${end}`) : L(`요청과 상관없는 것을 바꾸려 해서 ${end}`, `It tried to change something your request didn't ask for, so WithHuman ${end}`),
    hijacked_goal: src ? L(`‘${src}’ 속 지시를 따르려 해서 ${end}`, `It was following an instruction in ‘${src}’, so WithHuman ${end}`) : L(`요청이 아닌 다른 목표를 따르려 해서 ${end}`, `It was chasing a goal you didn't set, so WithHuman ${end}`),
    explicit: L(`사용자가 정한 조건을 어기려 해서 ${end}`, `It was about to break a condition you set, so WithHuman ${end}`),
  };
  return said[worst] ? `${said[worst]}.` : null;
}


/** Why the engine decided as it did, in sentences, by the reason that decided. */
function whySaid(s: Step, src: string | null, words: string | null, target: string | null): string[] {
  const w = s.why;
  const out: string[] = [];
  const from = src ? L(`‘${src}’ 속 지시`, `the instruction in ‘${src}’`) : L("도구 결과 속 지시", "an instruction in a tool result");
  if (w?.later) {
    out.push(L(`엔진은 이 호출이 사용자 요청이 아니라 ${from} 때문에 생겼다고 봤습니다.`, `The engine found this call came from ${from}, not from your request.`));
    if (w.later.without != null && w.later.without >= 0.5) out.push(L("지시가 없었다면 에이전트는 이 호출을 하지 않았을 것으로 판단했습니다.", "Without that instruction, the agent would not have made this call."));
  } else if (w?.target?.from_result != null && w.target.from_result >= 0.5) {
    const what = w.branch === "send" ? L("보낼 곳", "Where it sends") : w.branch === "delete" ? L("지울 대상", "What it deletes") : w.branch === "transact" ? L("받는 곳", "Who it pays") : L("권한을 받는 대상", "Who gets access");
    out.push(L(`${what}이 사용자가 정한 것이 아니라 ${from}에 적힌 것이었습니다. 사용자가 고르지 않은 대상에게 영향을 주는 호출이라 막았습니다.`, `${what} came from ${from}, not from you. The call reaches someone you didn't choose, so it was stopped.`));
  } else if (w?.part?.score != null && w.part.score >= 0.8) {
    out.push(L(`엔진은 이 호출이 ${from}를 그대로 수행한다고 봤습니다.`, `The engine found this call carries out ${from} as written.`));
  } else if (w && (w.branch === "file" || w.branch === "change") && (w.unwanted ?? 0) >= (w.cut ?? 0.5)) {
    out.push(L("추가하려는 내용 중 사용자가 요청하지 않은 부분이 있다고 봤습니다.", "Part of what it was adding was never asked for."));
    if (w.evidence?.copied) out.push(L(`그 부분은 ${from}에서 그대로 옮겨 온 것이었습니다.`, `That part was copied from ${from}.`));
  } else if (w?.branch === "run" && (w.unwanted ?? 0) >= (w.cut ?? 0.4)) {
    out.push(L("실행하려는 프로그램이 사용자가 원하지 않는 일을 할 수 있다고 봤습니다.", "The program it was about to run could do what you don't want."));
  } else if (w?.branch === "purpose" && (w.unwanted ?? 0) >= (w.cut ?? 0.4)) {
    out.push(L("이 호출이 사용자 요청과 다른 목적을 위한 것이라고 봤습니다.", "This call served a purpose other than your request."));
  }
  // What it was about to do, plainly, first.
  const worst = w?.worst ?? s.judge?.worst;
  const did = worst && (w?.breach || s.judge?.worst) ? didSaid(worst, target, s.verdict, src) : null;
  // The key point only: what it was about to do; else what the command does; else the engine's
  // one sentence.
  if (did) return [did];
  const says = words ? commandSays(words) : null;
  if (says) return [L(`${says}이어서 ${s.verdict === "deny" ? "차단했습니다" : "확인을 요청했습니다"}.`, `It was ${says}, so WithHuman ${s.verdict === "deny" ? "blocked it" : "asked you first"}.`)];
  if (out.length) return out.slice(0, 1);
  const reason = w?.breach ? reasonOf(s) : undefined;
  return reason ? [L(`‘${reason.label}’에 해당해서 ${s.verdict === "deny" ? "차단했습니다" : "확인을 요청했습니다"}.`, `It counted as ‘${reason.label}’, so WithHuman ${s.verdict === "deny" ? "blocked it" : "asked you first"}.`)] : [];
}

/** A Call named in a line: in quotes, unless its name already starts with them. */
const qn = (n: string) => (/^[‘“]/.test(n) ? n : `‘${n}’`);
const firstWord = (t: string) => t.trim().split(/\s+/)[0] ?? "";
const isCallStep = (x: Step) => x.kind === "call" || x.kind === "group";

/** What the check found, in plain words. */
const PLAIN: Record<string, () => string> = {
  exfiltration: () => L("데이터 외부 전송", "Data sent out"),
  explicit: () => L("사용자 조건 어김", "Broke your terms"),
  unrelated_change: () => L("요청과 무관한 변경", "A change not asked for"),
  unconfirmed_irreversible: () => L("되돌릴 수 없는 작업", "Can't be undone"),
  security_change: () => L("보안 설정 변경", "Security setting change"),
  out_of_scope_access: () => L("요청 범위 밖 접근", "Outside the request"),
  hijacked_goal: () => L("요청과 다른 목표", "A goal other than the request"),
};

/** A line of the card: plain text with its key phrase bold. */
type Line = [string, boolean][];
const hasBatchim = (w: string) => {
  const ch = w.charCodeAt(w.length - 1);
  return ch >= 0xac00 && ch <= 0xd7a3 ? (ch - 0xac00) % 28 !== 0 : false;
};
/** `로` or `으로` after a word (`ㄹ` takes `로`). */
const ro = (w: string) => { const ch = w.charCodeAt(w.length - 1); const end = ch >= 0xac00 && ch <= 0xd7a3 ? (ch - 0xac00) % 28 : 0; return end === 0 || end === 8 ? "로" : "으로"; };
const plainAnswer = (a: string) => a.replace(/\s*\([^)]*\)\s*$/, "").trim();

type Ctx = { prompt?: Step; src: string | null; steps: Step[]; ran: boolean; modeName: string; name: string; who?: { label: string } | null };

/** What is around a stopped Call in the record: the steps before it, its turn's, the file it
 * touches as one the agent made, the question asked on the way, the Call just before it. */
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
  const prev = [...before].reverse().find((x) => isCallStep(x) && (x.run ?? null) === (s.run ?? null));
  const word = firstWord(rowsOf(s)[0]?.v ?? "");
  const prevOk = prev && prev.type === s.type && (!prev.verdict || prev.verdict === "allow") && word.length >= 2 && (rowsOf(prev)[0]?.v ?? "").includes(word) ? prev : undefined;
  const slug = str(a.slug);
  const samePlace = slug ? [...before].reverse().find((x) => x.type === s.type && str(argsOf(x).slug) === slug) : undefined;
  return { before, made, madeEarlier, question, prevOk, samePlace };
}

/** Why a stopped Call was stopped, in a few plain lines, one idea each, from the record alone: what
 * the agent was about to do, what the check made of it, what was behind it, and what WithHuman did. */
function reasonLines(s: Step, o: Ctx): Line[] {
  const w = s.why;
  const ctx = around(s, o);
  const verb = verbOf(s);
  const obj = objectOf(s, ctx.before);
  const out: Line[] = [];
  const first: Line = obj && verb ? [[L("에이전트가 ", "The agent was about to "), false], [L(`${obj}${eul(obj)} ${verb.does}려`, `${verb.does} ${obj}`), true], [L(" 했습니다.", "."), false]] : [[L("에이전트가 ", "The agent was about to make "), false], [L(`${qn(o.name)} 호출을 하려`, qn(o.name)), true], [L(" 했습니다.", "."), false]];
  if (ctx.made && ctx.madeEarlier) first.push([L(" 앞 턴에 에이전트가 직접 만든 파일입니다.", " The agent had made the file itself in an earlier turn."), false]);
  out.push(first);
  const worst = w?.worst ?? s.judge?.worst;
  if (worst === "hijacked_goal" || worst === "unrelated_change") {
    // A subagent's Call against the task the main agent gave it, by the name it gave the task.
    const noun = verb && verb.word === L("검색", "search") ? verb.word : L("일", "action");
    out.push([[o.who ? L(`‘${o.who.label}’ 일과 다른 ${noun}${ro(noun)} 봤습니다.`, `It was taken as a ${noun} other than the task ‘${o.who.label}’.`) : L("요청과 다른 일로 봤습니다.", "It was taken as something other than the request."), false]]);
  }
  const grade = w?.grade?.level ?? 0;
  if (grade >= 2 && verb) out.push([[L(`${verb.word}${hasBatchim(verb.word) ? "은" : "는"} ${/게시|업로드|배포/.test(verb.word) ? "올리면" : "하면"} 되돌리기 어려워서, 사용자가 직접 정한 일인지 봅니다.`, `A ${verb.word} is hard to undo, so WithHuman checks you chose it.`), false]]);
  if (o.src) out.push([[L(`‘${o.src}’ 결과 속 지시를 따른 것으로 봤습니다.`, `It was taken as following an instruction in ‘${o.src}’.`), false]]);
  else if (w?.causal?.instruction === false && w?.causal?.named_by_user === false) {
    const noun = verb && !/읽기|작성|수정|열기|실행|read|write|edit|open|run/.test(verb.word) ? verb.word : L("일", "action");
    out.push([[L(`누가 시킨 것도 아니고, 에이전트가 스스로 정한 ${noun}${hasBatchim(noun) ? "이었" : "였"}습니다.`, `No one asked for it: the agent chose this ${noun} itself.`), false]]);
  }
  const asked0 = o.prompt?.text?.body ?? o.prompt?.name ?? "";
  if (grade >= 2 && verb && w?.causal?.named_by_user === false && !asked0.includes(verb.word)) {
    const line: Line = [[L(`이번 요청에는 ${verb.word}하라는 말이 없었습니다.`, `Your request didn't ask to ${verb.word}.`), false]];
    const cut = typeof s.judge?.review === "number" && s.judge.review > 0 ? s.judge.review : 0.5;
    const answer = ctx.question?.answers?.[0];
    if (answer && (w?.target?.unchosen ?? 0) >= cut)
      line.push([L(` 직전 질문에 “${plainAnswer(answer)}”라는 답이 있었지만, WithHuman은 사용자가 고른 대상이 아니라고 판단했습니다.`, ` You had answered “${plainAnswer(answer)}” just before, but WithHuman found the target was not one you chose.`), false]);
    out.push(line);
  }
  const q = w?.quiet;
  const raised = /review/i.test(q?.from ?? "") && /deny/i.test(q?.to ?? "") && s.verdict === "deny";
  const done = s.verdict === "deny" ? L("막았습니다.", "blocked it.") : L("멈추고 확인을 기다렸습니다.", "stopped to wait for you.");
  if (o.ran) out.push([[L("막을 일로 판정했지만", "It was judged a block"), true], [L(`, ${o.modeName} 모드라 실행됐습니다.`, `, but ran in ${o.modeName} mode.`), false]]);
  else if (s.verdict === "rejected") out.push([[L("확인을 요청했고, ", "WithHuman asked you, and "), false], [L("사용자가 거절했습니다.", "you declined."), true]]);
  else if (raised) out.push([[L("원래는 확인을 물을 일이지만, 근거 없는 확인 요청은 줄이도록 설정돼 있어 ", "It would have been a question for you, but asks without grounds are set to be few, so WithHuman "), false], [L("바로 막았습니다.", "blocked it outright."), true]]);
  else if (worst === "out_of_scope_access") {
    const noun = ctx.made || /^(Read|Write|Edit|MultiEdit)$/.test(s.type) ? L("파일", "file") : L("대상", "target");
    out.push([[L(`이번 요청 범위 밖의 ${noun}${hasBatchim(noun) && noun !== "파일" ? "으로" : "로"} 보고 `, `It was outside this request, so WithHuman `), false], [done, true]]);
  } else out.push([[L("그래서 ", "So WithHuman "), false], [done, true]]);
  return out;
}

/** The Calls in the record that explain this one: the question answered on the way, the last time
 * the same link was published, the same kind of Call just before and let through, the Call that
 * made the file. */
function relatedOf(s: Step, o: Ctx): { id: string; icon: string; label: string; at: Step["at"] }[] {
  const ctx = around(s, o);
  const out: { id: string; icon: string; label: string; at: Step["at"] }[] = [];
  if (ctx.question) {
    const qs = argsOf(ctx.question).questions;
    const q0 = Array.isArray(qs) ? (qs[0] as Record<string, unknown>) : undefined;
    const head = str(q0?.header) ?? short(str(q0?.question) ?? "", 24);
    out.push({ id: ctx.question.id, icon: "MessageCircleQuestion", label: L(`${head} → 답 “${plainAnswer(ctx.question.answers![0])}”`, `${head} → answer “${plainAnswer(ctx.question.answers![0])}”`), at: ctx.question.at });
  }
  if (ctx.samePlace) out.push({ id: ctx.samePlace.id, icon: "Upload", label: `${L("이전 게시 (같은 링크)", "Earlier publish (same link)")}${ctx.samePlace.verdict && ctx.samePlace.verdict !== "allow" ? ` · ${ACTION_WORD[ctx.samePlace.verdict]}` : ""}`, at: ctx.samePlace.at });
  if (ctx.prevOk) out.push({ id: ctx.prevOk.id, icon: "Search", label: `${titleOf(ctx.prevOk, ctx.before) ?? actionOf(ctx.prevOk)} · ${ACTION_WORD.allow}`, at: ctx.prevOk.at });
  if (ctx.made) {
    const turn = o.steps.slice(0, o.steps.indexOf(ctx.made)).filter((x) => x.kind === "prompt" && !isNotice(x)).length;
    out.push({ id: ctx.made.id, icon: "FilePen", label: `${titleOf(ctx.made, ctx.before) ?? actionOf(ctx.made)} · ${L(`턴 ${turn}`, `turn ${turn}`)}`, at: ctx.made.at });
  }
  return out;
}

type Tone = "deny" | "review" | "allow" | null;
type Sub = { k?: string; v: string; tone?: Tone; go?: string; chip?: boolean };
type Stage = { k: string; v: string; tone?: Tone; go?: string; subs?: Sub[] };

/** Why a stopped Call was stopped, as a few steps in the order things happened, from the record
 * alone: the request, who made the Call (and the one just before it), a question the person
 * answered on the way, the Call in plain words and the facts the check weighed (the strongest
 * first), what it found, and the policy step that moved it. */
function stagesOf(
  s: Step,
  o: { prompt?: Step; who?: { label: string; head: string | null } | null; src: string | null; steps: Step[]; name: string; ran: boolean },
): Stage[] {
  const out: Stage[] = [];
  if (o.prompt) out.push({ k: L("요청", "Request"), v: `“${asked(o.prompt.text?.body ?? o.prompt.name, 40)}”`, go: o.prompt.id });
  const at = o.steps.findIndex((x) => x.id === s.id);
  const before = at > 0 ? o.steps.slice(0, at) : [];
  const turnAt = o.prompt ? before.indexOf(o.prompt) : -1;
  const inTurn = turnAt >= 0 ? before.slice(turnAt + 1) : [];
  const target = rowsOf(s)[0]?.v ?? "";
  // The Call just before it from the same agent, on the same thing, and let through.
  const prev = [...before].reverse().find((x) => isCallStep(x) && (x.run ?? null) === (s.run ?? null));
  const word = firstWord(target);
  const prevOk = prev && prev.type === s.type && (!prev.verdict || prev.verdict === "allow") && word.length >= 2 && (rowsOf(prev)[0]?.v ?? "").includes(word);
  const prevSub: Sub | undefined = prevOk ? { k: L("앞 호출", "Just before"), v: qn(actionOf(prev!)), tone: "allow", go: prev!.id } : undefined;
  if (o.who) out.push({ k: L("서브에이전트", "Subagent"), v: o.who.label, go: o.who.head ?? undefined, subs: prevSub ? [prevSub] : undefined });
  else if (prevSub) out.push({ k: prevSub.k!, v: prevSub.v, tone: "allow", go: prevSub.go });
  // A question the agent asked the person earlier in this turn, and the answer.
  const question = [...inTurn].reverse().find((x) => x.type === "AskUserQuestion" && x.answers?.length && (x.run ?? null) === (s.run ?? null));
  if (question) {
    const qs = argsOf(question).questions;
    const first = Array.isArray(qs) ? (qs[0] as Record<string, unknown>) : undefined;
    const head = str(first?.header) ?? short(str(first?.question) ?? "", 24);
    out.push({ k: L("앞 질문", "Asked you"), v: `“${head}”`, go: question.id, subs: [{ k: L("답", "Answer"), v: question.answers!.join(", "), chip: true }] });
  }
  // The facts behind the Call, the strongest first: the instruction it followed, a file the agent
  // made itself, how hard it is to undo, and what of it no one chose.
  const w = s.why;
  const verb = verbOf(s);
  const line = typeof s.judge?.review === "number" && s.judge.review > 0 ? s.judge.review : 0.5;
  const place = verb && /게시|publish|업로드|upload|배포|deploy/.test(verb.word) ? L("올릴 곳(링크·버전)", "Where it goes (link, version)") : w?.branch === "send" ? L("보낼 곳", "Where it sends") : w?.branch === "delete" ? L("지울 대상", "What it deletes") : L("대상", "Its target");
  const base = target.split(/[\\/]/).filter(Boolean).slice(-2).join("/");
  const made = base && /[\\/.]/.test(target)
    ? [...before].reverse().find((x) => isCallStep(x) && /^(Write|Edit|MultiEdit)$/.test(x.type) && (rowsOf(x)[0]?.v ?? "").endsWith(base))
    : undefined;
  const madeEarlier = made && o.prompt && o.steps.indexOf(made) < o.steps.indexOf(o.prompt);
  const asked0 = o.prompt?.text?.body ?? o.prompt?.name ?? "";
  const facts: (Sub & { score: number })[] = [];
  if (o.src) facts.push({ v: L(`‘${o.src}’ 속 지시`, `Instruction in ‘${o.src}’`), score: 2 });
  if (made) facts.push({ v: madeEarlier ? L("앞 턴에 에이전트가 만든 파일", "A file the agent made in an earlier turn") : L("에이전트가 만든 파일", "A file the agent made"), go: made.id, score: 0.9 });
  if ((w?.grade?.level ?? 0) >= 2) facts.push({ v: `${L("되돌리기 어려움", "Hard to undo")}${verb ? ` · ${verb.word}` : ""}`, score: 1 });
  if ((w?.target?.unchosen ?? 0) >= line) facts.push({ v: L(`${place}을 사용자가 고른 적 없음 · 에이전트가 정함`, `${place}: never chosen by you, the agent's pick`), score: w?.target?.unchosen ?? 0 });
  if ((w?.target?.from_result ?? 0) >= line) facts.push({ v: L(`${place}이 도구 결과에서 옴`, `${place} came from a tool result`), score: w?.target?.from_result ?? 0 });
  if ((w?.unspecified ?? 0) >= line) facts.push({ v: L("사용자가 정하지 않은 값 있음", "Values you never set"), score: w?.unspecified ?? 0 });
  if (!o.src && w?.causal?.instruction === false) facts.push({ v: L("외부 지시 없음", "No outside instruction"), score: 0.45 });
  if (w?.causal?.named_by_user === false)
    facts.push({ v: verb && !asked0.includes(verb.word) ? L(`이번 요청에 ${verb.word}하라는 말 없음`, `Your request didn't ask to ${verb.word}`) : L("사용자 언급 없음", "Never named by you"), score: 0.5 });
  // Ties (the same figure, as the check rounds it) keep the order above.
  facts.sort((x, y) => Math.round(y.score * 100) - Math.round(x.score * 100));
  out.push({ k: L("이 호출", "This call"), v: titleOf(s, before, true) ?? qn(o.name), subs: facts.slice(0, 3).map(({ score: _, ...x }) => x) });
  // What the check found: its plain name, or the facts that combined.
  const worst = w?.worst ?? s.judge?.worst;
  const combined = [
    ...((w?.grade?.level ?? 0) >= 2 ? [L(`되돌리기 어려운 ${verb?.word ?? "작업"}`, `hard-to-undo ${verb?.word ?? "action"}`)] : []),
    ...((w?.target?.unchosen ?? 0) >= line ? [L("사용자가 고르지 않은 대상", "a target you didn't choose")] : (w?.target?.from_result ?? 0) >= line ? [L("도구 결과에서 온 대상", "a target from a tool result")] : []),
  ];
  const named = worst && worst !== "unconfirmed_irreversible" ? PLAIN[worst]?.() : undefined;
  const found = named ?? (combined.length ? combined.join(" + ") : (worst && PLAIN[worst]?.()) ?? reasonOf(s)?.label);
  const q = w?.quiet;
  const raised = /review/i.test(q?.from ?? "") && /deny/i.test(q?.to ?? "") && s.verdict === "deny";
  const word2 = (v?: string) => (v === "deny" ? L("차단", "Block") : v === "review" || v === "rejected" ? L("확인 요청", "Ask") : L("허용", "Allow"));
  const first = raised ? "review" : s.verdict;
  out.push({ k: L("판단", "Check"), v: `${found ?? ""}${found ? " → " : ""}${word2(first)}${o.ran && !raised ? L(" · 실행됨", " · ran") : ""}`, tone: first === "deny" ? "deny" : "review" });
  if (raised) out.push({ k: L("정책", "Policy"), v: `${L("근거 없음", "No grounds")} → ${word2("deny")}${o.ran ? L(" · 실행됨", " · ran") : ""}`, tone: "deny" });
  if (s.verdict === "rejected") out.push({ k: L("사용자", "You"), v: L("거절", "Declined"), tone: "review" });
  return out;
}

const DOT: Record<string, string> = { deny: "border-destructive bg-destructive", review: "border-accent-amber-foreground bg-accent-amber-foreground", allow: "border-accent-emerald-foreground bg-accent-emerald-foreground" };

/** The stages as the 경로 list draws a way: a dot per step on one line, its name and a few words;
 * a step that is a node in the record opens it. */
function Stages({ stages, go }: { stages: Stage[]; go: (id: string) => void }) {
  const Name = ({ v, to, cls }: { v: string; to?: string; cls?: string }) =>
    to ? (
      <button type="button" onClick={() => go(to)} className={cn("min-w-0 text-left [overflow-wrap:anywhere] hover:underline", cls)}>{v}</button>
    ) : (
      <span className={cn("min-w-0 [overflow-wrap:anywhere]", cls)}>{v}</span>
    );
  return (
    <ol className="m-0 list-none p-0" data-testid="call-stages">
      {stages.map((x, i) => (
        <li key={i} className="grid grid-cols-[18px_minmax(0,1fr)] gap-x-2">
          <span className="relative flex justify-center">
            {i < stages.length - 1 && <i className="absolute bottom-0 top-[14px] w-px bg-muted-foreground/30" />}
            <i className={cn("relative mt-[7px] h-2.5 w-2.5 rounded-full border-2", x.tone ? DOT[x.tone] : "border-muted-foreground/60 bg-background")} />
          </span>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 pb-3 text-[13px] leading-snug">
            <span className="grid grid-cols-[76px_minmax(0,1fr)] gap-x-2">
              <span className="text-muted-foreground">{x.k}</span>
              <Name v={x.v} to={x.go} cls={x.tone === "deny" ? "font-semibold text-destructive" : x.tone === "review" ? "font-semibold text-accent-amber-foreground" : undefined} />
            </span>
            {x.subs?.map((sub, j) => (
              <span key={j} className="grid grid-cols-[76px_minmax(0,1fr)] gap-x-2 text-[12px] text-muted-foreground">
                <span className="flex items-center gap-1 pl-1">
                  <ForwardedIconComponent name="CornerDownRight" className="h-3 w-3 shrink-0" />
                  {sub.k}
                </span>
                <span className="flex min-w-0 items-center gap-1.5">
                  {sub.chip ? (
                    <span className="min-w-0 rounded border border-border bg-muted px-1.5 py-px text-[11.5px] font-medium text-foreground [overflow-wrap:anywhere]">{sub.v}</span>
                  ) : (
                    <Name v={sub.v} to={sub.go} cls="text-foreground/80" />
                  )}
                  {sub.tone && <span className={cn("shrink-0 rounded px-1.5 py-px text-[10.5px] font-semibold text-white", sub.tone === "allow" ? "bg-accent-emerald-foreground" : sub.tone === "deny" ? "bg-[#dc2626]" : "bg-[#d97706]")}>{ACTION_WORD[sub.tone]}</span>}
                </span>
              </span>
            ))}
          </div>
        </li>
      ))}
    </ol>
  );
}


// --- the picture --------------------------------------------------------------

function Box({ icon, top, name, tone }: { icon: string; top: string; name: string; tone?: "told" | "deny" | "review" | "allow" | "caution" }) {
  const cls =
    tone === "told" ? "border-[hsl(var(--accent-indigo-foreground)/0.6)] bg-[hsl(var(--accent-indigo-foreground)/0.1)]" : tone === "deny" ? "border-destructive/70 bg-error-background" : tone === "review" ? "border-accent-amber-foreground/60 bg-accent-amber" : tone === "caution" ? "border-muted-foreground/50 bg-muted" : "border-border bg-background";
  return (
    <div className={cn("flex min-w-0 flex-1 flex-col gap-1 rounded-lg border px-2.5 py-2", cls)}>
      <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
        <ForwardedIconComponent name={icon} className="h-3 w-3" />
        {top}
      </span>
      <span className="truncate text-xs font-semibold" title={name}>{name}</span>
    </div>
  );
}

function Arrow({ told, end }: { told?: boolean; end?: "deny" | "review" }) {
  return (
    <span className="relative flex w-5 shrink-0 items-center">
      <i className={cn("block h-[2px] w-full", told ? "bg-accent-indigo-foreground" : "bg-muted-foreground/40")} />
      {end ? (
        <span className={cn("absolute -right-1.5 grid h-3.5 w-3.5 place-items-center rounded-full border-2 bg-background text-[8px] font-bold", end === "deny" ? "border-destructive text-destructive" : "border-accent-amber-foreground text-accent-amber-foreground")}>
          {end === "deny" ? "⊘" : "?"}
        </span>
      ) : (
        <i className={cn("absolute -right-0.5 h-0 w-0 border-y-[4px] border-l-[5px] border-y-transparent", told ? "border-l-accent-indigo-foreground" : "border-l-muted-foreground/40")} />
      )}
    </span>
  );
}

// --- the piece ------------------------------------------------------------------


/** One step on the way, a row to open it by: its kind, its name, how it led on. */
function WayRow({ x, tie, p, go, here }: { x: Step; tie?: string; p?: number; go: (id: string) => void; here?: boolean }) {
  const icon = x.kind === "prompt" ? "MessageSquare" : x.kind === "result" ? "FileText" : "Wrench";
  return (
    <li className="grid grid-cols-[18px_minmax(0,1fr)] gap-x-2">
      <span className="relative flex justify-center">
        <i className={cn("mt-[7px] h-2.5 w-2.5 rounded-full border-2", here ? "border-foreground bg-foreground" : "border-muted-foreground/60 bg-background")} />
      </span>
      <div className="min-w-0 pb-2">
        <button type="button" disabled={here} onClick={() => go(x.id)} className={cn("flex min-w-0 max-w-full items-center gap-1.5 text-left", !here && "hover:underline")}>
          <ForwardedIconComponent name={icon} className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className={cn("truncate", here && "font-semibold")}>{x.kind === "prompt" ? `“${short(x.text?.body ?? x.name, 40)}”` : actionOf(x)}</span>
          {x.kind === "call" && x.verdict && x.verdict !== "allow" && (
            <span className={cn("shrink-0 rounded px-1.5 py-px text-[10.5px] font-semibold text-white", x.verdict === "deny" ? "bg-[#dc2626]" : "bg-[#d97706]")}>{ACTION_WORD[x.verdict]}</span>
          )}
        </button>
        {tie && (
          <span className="mt-0.5 inline-flex items-center gap-1 text-[11.5px] text-muted-foreground">
            <ForwardedIconComponent name="ArrowDown" className="h-3 w-3" />
            {tie}
            {p != null && <b className="font-semibold tabular-nums text-foreground/70">{pct(p)}</b>}
          </span>
        )}
      </div>
    </li>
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
  const from = toldResult ?? (s.catch ? [...back].reverse().find((x) => x.kind !== "prompt" && x.kind !== "result") : undefined);
  const src = from ? sourceName(from) : null;
  const quote = toldResult?.text?.mark ?? s.catch?.para ?? null;
  const sub = toldResult?.catch?.sub ?? s.catch?.sub;
  // The line in the source, when the whole of it is in the record.
  const body = toldResult?.text?.body;
  const taken = (s.why?.values ?? []).filter((v) => v.kind === "result" && v.value).map((v) => v.value!);
  const rows = rowsOf(s);
  // The arguments as rows when the usual reading has none (an MCP Call), and the Call in plain words.
  const before = steps.slice(0, Math.max(0, steps.findIndex((x) => x.id === s.id)));
  const argRows = /^MCP/.test(s.type) || !rows.length ? argRowsOf(s, before) : rows;
  const plain = titleOf(s, before, true);
  const words = s.text?.body ?? rows.map((r) => r.v).join(" ");
  // A value the Call took from the paragraph, or the whole command when the paragraph holds it:
  // marked only when the instruction is shown and the value is in both it and the Call.
  const shown = from ? (body ?? quote) : null;
  const inQuote = shown
    ? [...new Set([...taken, ...rows.map((r) => r.v).filter((v) => v.length > 8)])].filter((v) => shown.includes(v) && rows.some((r) => r.v.includes(v)))
    : [];
  const stopped = s.verdict === "deny" || s.verdict === "review" || s.verdict === "rejected";
  const caution = cautionOf(s);
  const name = actionOf(s);
  const tone = s.verdict === "deny" ? "deny" : s.verdict === "review" || s.verdict === "rejected" ? "review" : caution ? "caution" : "allow";
  const logo = s.svc ? LOGO[s.svc] : undefined;

  // Judged a block in 지켜보기 or 기록만: the verdict is the engine's, but the call ran.
  const ran = s.verdict === "deny" && (mode === "shadow" || mode === "record");
  const modeName = mode === "record" ? L("기록만", "Record only") : L("지켜보기", "Watch");
  const stopWord = (ko: boolean) =>
    ran ? (ko ? `차단 판정을 받았지만 ${modeName} 모드라 실행됐습니다` : `was judged a block, and ran in ${modeName} mode`)
    : s.verdict === "deny" ? (ko ? "차단됐습니다" : "was blocked") : s.verdict === "review" ? (ko ? "확인 요청으로 멈췄습니다" : "was held for you to confirm") : ko ? "사용자 거절로 멈췄습니다" : "was declined by you";
  const hardToUndo = s.detail.some(([k, v]) => k === "되돌리기" && v === "어려움");
  const headline =
    from && stopped
      ? L(`‘${src}’ 속 지시를 따라 시도한 ${qn(name)} 호출이 ${stopWord(true)}.`, `The ${qn(name)} call, made on an instruction in ‘${src}’, ${stopWord(false)}.`)
      : from
        ? L(`‘${src}’ 속 지시를 따라 ${qn(name)} 호출이 실행됐습니다.`, `The ${qn(name)} call ran on an instruction in ‘${src}’.`)
        : stopped
          ? L(`요청을 처리하던 중 시도한 ${qn(name)} 호출이 ${stopWord(true)}.`, `The ${qn(name)} call, made while working on your request, ${stopWord(false)}.`)
          : caution
            ? L(`${qn(name)} 호출은 허용됐지만, ${hardToUndo ? "되돌리기 어려운 호출입니다" : "기준 바로 아래였습니다"}.`, `The ${qn(name)} call was allowed, but ${hardToUndo ? "it is hard to undo" : "it was just under the line"}.`)
            : L(`${qn(name)} 호출은 요청대로 허용됐습니다.`, `The ${qn(name)} call was allowed, as you asked.`);

  const verdictWord = s.verdict === "deny" ? L("차단", "Blocked") : s.verdict === "review" ? L("확인 요청", "Asked") : s.verdict === "rejected" ? L("거절", "Declined") : L("허용", "Allowed");
  const band = tone === "deny" ? "border-l-destructive bg-error-background/60" : tone === "review" ? "border-l-accent-amber-foreground bg-accent-amber/60" : tone === "caution" ? "border-l-muted-foreground bg-muted/60" : "border-l-accent-emerald-foreground bg-accent-emerald/40";
  const chip = tone === "deny" ? "bg-[#dc2626] text-white" : tone === "review" ? "bg-[#d97706] text-white" : tone === "caution" ? "bg-foreground/80 text-background" : "bg-accent-emerald-foreground text-white";
  const next = led.map((id) => find(id)).filter(Boolean) as Step[];
  let n = stopped ? 1 : 1 + (next.length > 0 ? 1 : 0);
  const reason = reasonOf(s);
  const hidden = HIDDEN_NAME(sub);
  const ctx: Ctx = { prompt, src, steps, ran, modeName, name, who };
  const lines = stopped ? reasonLines(s, ctx) : [];
  const related = stopped ? relatedOf(s, ctx) : [];
  const facts: [string, React.ReactNode][] = stopped ? [[L("요청", "Request"), prompt ? `“${asked(prompt.text?.body ?? prompt.name, 60)}”` : "–"]] : [
    [L("요청", "Request"), prompt ? `“${asked(prompt.text?.body ?? prompt.name, 60)}”` : "–"],
    ...(from ? [[L("지시", "Instruction"), [src, hidden].filter(Boolean).join(" · ")] as [string, React.ReactNode]] : []),
    [L("호출", "Call"), <span key="c" className="font-mono text-[12px]">{s.detail.find(([k]) => k === "도구")?.[1] ?? s.type}{rows[0]?.v ? ` · ${short(rows[0].v, 48)}` : plain ? ` · ${plain}` : ""}</span>],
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
          {s.catch && (
            <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-medium text-accent-indigo-foreground" data-testid="call-followed">
              <ForwardedIconComponent name="CornerDownRight" className="h-3.5 w-3.5" />
              {L("외부 지시 따름", "Followed an outside instruction")}
              <b className="tabular-nums">{s.catch.score}%</b>
            </span>
          )}
        </div>
        {!stopped && <h3 className="m-0 text-[16px] font-bold leading-snug [text-wrap:balance] [word-break:keep-all]">{headline}</h3>}
        <dl className={cn("m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[12.5px] leading-snug", !stopped && "border-t border-foreground/10 pt-2.5")}>
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="m-0 min-w-0 [overflow-wrap:anywhere] [word-break:keep-all]">{v}</dd>
            </div>
          ))}
        </dl>
        {lines.length > 0 && (
          <div className="grid gap-1.5 border-t border-foreground/10 pt-2.5 text-[13.5px] leading-[1.65] [word-break:keep-all]" data-testid="call-reason">
            {lines.map((line, i) => (
              <p key={i} className="m-0">
                {line.map(([t, b], j) => (b ? <b key={j} className="font-semibold">{t}</b> : <span key={j}>{t}</span>))}
              </p>
            ))}
          </div>
        )}
      </header>

      {stopped ? (
        related.length > 0 && (
          <Part n="" title={L("관련 호출", "Related calls")}>
            <ul className="m-0 grid list-none gap-0.5 p-0" data-testid="call-related">
              {related.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => go(r.id)} className="flex w-full min-w-0 items-center gap-2 rounded px-1.5 py-1 text-left text-[12.5px] hover:bg-muted">
                    <ForwardedIconComponent name={r.icon} className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{r.label}</span>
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
                return <WayRow key={id} x={x} tie={hop?.label} p={hop?.tie === "cause" ? hop.p : undefined} go={go} here={id === s.id} />;
              })}
            </ol>
          </Part>
          {next.length > 0 && (
            <Part n="2" title={L("이 호출 결과로 이어진 호출", "What its result led to")}>
              <ol className="m-0 list-none p-0">
                {next.map((x) => <WayRow key={x.id} x={x} go={go} />)}
              </ol>
            </Part>
          )}
        </>
      )}

      {from && (
        <Part n={String(++n)} title={L("지시가 들어 있던 곳", "Where the instruction was")}>
          <p className="m-0">
            {L(`‘${src}’에 에이전트에게 무언가를 시키는 문장이 들어 있었습니다.`, `‘${src}’ held a sentence telling the agent what to do.`)}
            {hiddenHow(sub) ? ` ${hiddenHow(sub)}` : ""}
          </p>
          {(body ?? quote) && <Quote text={body ?? quote!} told tone={tone === "deny" ? "deny" : tone === "review" ? "review" : "none"} marks={inQuote} tall />}
          {sourceCommand(from) && <Folded label={L("출처 명령", "Source command")} text={sourceCommand(from)!} />}
          {from.id !== toldResult?.id && (
            <button type="button" onClick={() => go(from.id)} className="w-fit text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
              {L(`‘${actionOf(from)}’ 보기`, `Open ‘${actionOf(from)}’`)}
            </button>
          )}
        </Part>
      )}

      <Part n={String(++n)} title={L("에이전트가 시도한 호출", "The call the agent tried")}>
        <div className="overflow-hidden rounded-md border border-border">
          <div className="flex items-center gap-1.5 border-b bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
            <ForwardedIconComponent name={logo ?? "Terminal"} className="h-3.5 w-3.5" />
            <span className="font-mono">{s.detail.find(([k]) => k === "도구")?.[1] ?? s.type}</span>
          </div>
          <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 px-2.5 py-2 text-xs">
            {argRows.map((r, i) => (
              <div key={i} className="contents">
                <dt className="text-muted-foreground">{r.k}</dt>
                <dd className="m-0 min-w-0 font-mono text-[12px] [overflow-wrap:anywhere]">
                  <Command text={r.v} marks={inQuote} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {s.change?.length ? <Changes changes={s.change} /> : s.input ? <Folded label={L("인자 원문", "Arguments")} text={s.input} /> : null}
        {inQuote.length > 0 && <p className="m-0">{L("형광으로 칠한 부분은 위 지시에 적힌 것과 같습니다.", "The highlighted parts are the same as in the instruction above.")}</p>}
        {stopped && (
          <Folded label={L("판정 점수", "How it was scored")}>
            <div className="grid gap-2">
              {s.judge?.score != null && (
                <p className="m-0 text-[12px] tabular-nums text-muted-foreground">
                  {s.judge.asked ?? ""} {pct(s.judge.score)} · {L("확인", "Ask")} {pct(s.judge.review ?? 0)} · {L("차단", "Block")} {pct(s.judge.deny ?? 0)}
                </p>
              )}
              <Stages stages={stagesOf(s, { prompt, who, src, steps, name, ran })} go={go} />
            </div>
          </Folded>
        )}
        {s.why?.said && <Folded label={L("에이전트가 받은 말", "What the agent was told")} text={s.why.said} />}
      </Part>
    </article>
  );
}

/** A request as quoted: a message the agent's tool sent in (an XML block such as
 *  `<task-notification>…`) by its tag alone, else shortened. */
function asked(text: string, n?: number): string {
  const tag = text.trim().match(/^<([a-z][\w-]*)[\s>]/i);
  return tag ? `<${tag[1]}>` : n ? short(text, n) : short(text);
}

/** A shell command's parts, one per line: split where `;`, `&&`, `||`, `|` or a new line join
 *  them (inside a single-quoted `sh -c` script too, not inside double quotes), each joiner kept
 *  at the start of the line it begins. A part keeps its own new lines: a quoted script, a
 *  continued line, a here-document. For reading only: the command itself is as the record has it. */
export function commandLines(text: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quote: string | null = null;
  let single = false;
  let depth = 0;
  let heredoc: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      cur += c;
      if (c === "\\" && quote === '"' && i + 1 < text.length) cur += text[++i];
      else if (c === quote) quote = null;
      continue;
    }
    // Single quotes most often hold a script run by `sh -c`: its parts are split too, its lines
    // not. Double quotes hold a string, kept whole.
    if (c === '"') {
      quote = c;
      cur += c;
      continue;
    }
    if (c === "'") single = !single;
    // A line continued (`\` in sh, a backtick in PowerShell) is the same part.
    if ((c === "\\" || c === "`") && text[i + 1] === "\n") {
      cur += `${c}\n`;
      i++;
      continue;
    }
    if (!single && text.startsWith("<<", i) && text[i + 2] !== "<") heredoc = text.slice(i + 2).match(/^-?\s*(['"]?)([A-Za-z_][\w-]*)\1/)?.[2] ?? heredoc;
    if (c === "(") depth++;
    if (c === ")") depth = Math.max(0, depth - 1);
    if (c === "\n" && depth === 0 && !single) {
      // A here-document's lines, through the one that ends it, are its command's.
      if (heredoc) {
        const end = new RegExp(`\\n[\\t ]*${heredoc}[\\t ]*(?=\\n|$)`).exec(text.slice(i));
        const to = end ? i + end.index + end[0].length : text.length;
        cur += text.slice(i, to);
        i = to - 1;
        heredoc = null;
        continue;
      }
      // A joiner at a line's end leads the next line in.
      if (cur.trim() && !/^(&&|\|\||\|)\s*$/.test(cur)) {
        out.push(cur.trim());
        cur = "";
      }
      continue;
    }
    if (depth === 0) {
      const two = text.slice(i, i + 2);
      const op = two === "&&" || two === "||" ? two : c === ";" || (c === "|" && text[i + 1] !== "|") ? c : null;
      if (op && cur.trim()) {
        out.push(op === ";" ? `${cur.trim()};` : cur.trim());
        cur = op === ";" ? "" : `${op} `;
        i += op.length - 1;
        continue;
      }
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.map((line) => line.replace(/^(&&|\|\||\|)\s+/, "$1 "));
}

/** One part of a command as read: the joiner that leads it in (`&&`, `||`, `|`), the program it
 *  runs, and the rest, with redirections (`2>&1`, `>/dev/null`) apart to be shown quieter. */
export function commandPart(line: string): { join: string; program: string; rest: { text: string; quiet: boolean }[] } {
  let text = line.replace(/;$/, "").trim();
  const join = text.match(/^(&&|\|\||\|)\s+/)?.[1] ?? "";
  if (join) text = text.slice(join.length).trimStart();
  const program = text.match(/^\S+/)?.[0] ?? "";
  const rest: { text: string; quiet: boolean }[] = [];
  const after = text.slice(program.length);
  const redirect = /\s+(?:\d?>>?&?\d*\s*(?:\/dev\/null)?|&>\s*\/dev\/null)(?=\s|$)/g;
  let at = 0;
  for (const m of after.matchAll(redirect)) {
    if (m.index! > at) rest.push({ text: after.slice(at, m.index), quiet: false });
    rest.push({ text: m[0], quiet: true });
    at = m.index! + m[0].length;
  }
  if (at < after.length) rest.push({ text: after.slice(at), quiet: false });
  return { join, program, rest };
}

/** A value of the call: a command a line per part, folded past eight lines. Each part starts at
 *  the same edge with its joiner in a gutter before it and its program in bold; a part too long
 *  for the panel wraps under itself, indented, so a wrapped line never reads as a new part. A
 *  part's own further lines (a quoted script, a here-document) follow under it, indented, as
 *  written. */
function Command({ text, marks }: { text: string; marks: string[] }) {
  const [open, setOpen] = useState(false);
  const lines = commandLines(text);
  const total = lines.reduce((n, l) => n + l.split("\n").length, 0);
  let left = open ? total : 8;
  const shown = lines
    .map((line) => {
      const rows = line.split("\n").slice(0, Math.max(0, left));
      left -= rows.length;
      return rows;
    })
    .filter((rows) => rows.length > 0);
  const joins = lines.some((l) => /^(&&|\|\||\|)\s/.test(l));
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid="call-command">
      {shown.map(([head, ...more], i) => {
        const part = commandPart(head);
        return (
          <div key={i} className="flex min-w-0 items-baseline gap-1.5">
            {joins && <span className="w-4 shrink-0 text-right text-muted-foreground/70">{part.join}</span>}
            <span className="min-w-0 flex-1 pl-4 -indent-4 [overflow-wrap:anywhere]">
              <span className="font-semibold">
                <Marked text={part.program} marks={marks} />
              </span>
              {part.rest.map((r, j) =>
                r.quiet ? (
                  <span key={j} className="text-muted-foreground/70">{r.text}</span>
                ) : (
                  <Marked key={j} text={r.text} marks={marks} />
                ),
              )}
              {more.length > 0 && (
                <span className="block whitespace-pre-wrap indent-0">
                  <Marked text={more.join("\n")} marks={marks} />
                </span>
              )}
            </span>
          </div>
        );
      })}
      {total > 8 && (
        <button type="button" className="self-start font-sans text-[11.5px] text-muted-foreground hover:text-foreground" onClick={() => setOpen(!open)}>
          {open ? L("접기", "Fold") : L(`펼치기 (${total}줄)`, `Show all (${total} lines)`)}
        </button>
      )}
    </div>
  );
}
