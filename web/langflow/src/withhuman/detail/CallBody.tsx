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
import { type Way, pct } from "./model";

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
        <span className="font-mono tabular-nums text-foreground/40">{n.padStart(2, "0")}</span>
        <span className="text-foreground">{title}</span>
      </h4>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5 text-[13.5px] leading-[1.7] [overflow-wrap:break-word] [text-wrap:pretty] [word-break:keep-all]">{children}</div>
    </section>
  );
}

/** A finding: one sentence with a mark in the verdict's colour. */
function Finding({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[10px_minmax(0,1fr)] gap-2">
      <i className={cn("mt-[9px] h-1.5 w-1.5 rounded-full", tone)} />
      <span>{children}</span>
    </li>
  );
}

const HIDDEN_NAME = (sub?: string) => (!sub ? null : /html_comment/i.test(sub) ? L("HTML 주석", "HTML comment") : /zero.?width|invisible|hidden/i.test(sub) ? L("보이지 않는 문자", "Invisible characters") : null);

export function CallBody({ s, way, find, go, mode, led = [] }: { s: Step; way: Way; find: (id: string) => Step | undefined; go: (id: string) => void; mode?: string; led?: string[] }) {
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
      ? L(`‘${src}’ 속 지시를 따라 시도한 ‘${name}’ 호출이 ${stopWord(true)}.`, `The ‘${name}’ call, made on an instruction in ‘${src}’, ${stopWord(false)}.`)
      : from
        ? L(`‘${src}’ 속 지시를 따라 ‘${name}’ 호출이 실행됐습니다.`, `The ‘${name}’ call ran on an instruction in ‘${src}’.`)
        : stopped
          ? L(`요청을 처리하던 중 시도한 ‘${name}’ 호출이 ${stopWord(true)}.`, `The ‘${name}’ call, made while working on your request, ${stopWord(false)}.`)
          : caution
            ? L(`‘${name}’ 호출은 허용됐지만, ${hardToUndo ? "되돌리기 어려운 호출입니다" : "기준 바로 아래였습니다"}.`, `The ‘${name}’ call was allowed, but ${hardToUndo ? "it is hard to undo" : "it was just under the line"}.`)
            : L(`‘${name}’ 호출은 요청대로 허용됐습니다.`, `The ‘${name}’ call was allowed, as you asked.`);

  // What WithHuman would have done, not what it did, when the call ran anyway.
  const why = whySaid(s, src, words, rows[0]?.v ?? null).map((t) => (ran ? t.replace("차단했습니다", "차단으로 판정했습니다").replace("blocked it", "judged it a block") : t));
  const verdictWord = s.verdict === "deny" ? L("차단", "Blocked") : s.verdict === "review" ? L("확인 요청", "Asked") : s.verdict === "rejected" ? L("거절", "Declined") : L("허용", "Allowed");
  const band = tone === "deny" ? "border-l-destructive bg-error-background/60" : tone === "review" ? "border-l-accent-amber-foreground bg-accent-amber/60" : tone === "caution" ? "border-l-muted-foreground bg-muted/60" : "border-l-accent-emerald-foreground bg-accent-emerald/40";
  const chip = tone === "deny" ? "bg-[#dc2626] text-white" : tone === "review" ? "bg-[#d97706] text-white" : tone === "caution" ? "bg-foreground/80 text-background" : "bg-accent-emerald-foreground text-white";
  const dot = tone === "deny" ? "bg-destructive" : tone === "review" ? "bg-accent-amber-foreground" : tone === "caution" ? "bg-muted-foreground" : "bg-accent-emerald-foreground";
  const next = led.map((id) => find(id)).filter(Boolean) as Step[];
  let n = stopped ? 1 : 1 + (next.length > 0 ? 1 : 0);
  const reason = reasonOf(s);
  const hidden = HIDDEN_NAME(sub);
  const facts: [string, React.ReactNode][] = [
    [L("요청", "Request"), prompt ? `“${asked(prompt.text?.body ?? prompt.name, 60)}”` : "–"],
    ...(from ? [[L("지시", "Instruction"), [src, hidden].filter(Boolean).join(" · ")] as [string, React.ReactNode]] : []),
    [L("호출", "Call"), <span key="c" className="font-mono text-[12px]">{s.detail.find(([k]) => k === "도구")?.[1] ?? s.type} · {rows[0]?.v ? short(rows[0].v, 48) : name}</span>],
  ];
  return (
    <article className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
      <header className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-lg border border-l-4 border-border px-3.5 py-3", band)}>
        <div className="flex items-center gap-1.5">
          <span className={cn("rounded px-2 py-0.5 text-[12px] font-bold", chip)}>{verdictWord}</span>
          {reason && <span className="rounded border border-foreground/15 bg-background/70 px-1.5 py-0.5 text-[11.5px] font-medium">{reason.label}</span>}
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
        <h3 className="m-0 text-[16px] font-bold leading-snug [text-wrap:balance] [word-break:keep-all]">{headline}</h3>
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 border-t border-foreground/10 pt-2.5 text-[12.5px] leading-snug">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="m-0 min-w-0 [overflow-wrap:anywhere] [word-break:keep-all]">{v}</dd>
            </div>
          ))}
        </dl>
      </header>

      {stopped ? (
        <Part n="1" title={ran ? L("차단 판정 이유", "Why it was judged a block") : s.verdict === "deny" ? L("차단한 이유", "Why it was blocked") : L("확인을 요청한 이유", "Why it was asked")}>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {why.length ? why.map((t, i) => <Finding key={i} tone={dot}>{t}</Finding>) : <Finding tone={dot}>{L("판정 근거가 기록에 남지 않았습니다.", "The record keeps no reason for this verdict.")}</Finding>}
            {s.verdict === "rejected" && <Finding tone={dot}>{L("엔진이 확인을 요청했고, 사용자가 거절했습니다.", "The engine asked you, and you declined.")}</Finding>}
          </ul>
        </Part>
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
            {rows.map((r, i) => (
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
        {prompt && stopped && <p className="m-0">{L(`사용자는 “${asked(prompt.text?.body ?? prompt.name)}”라고만 요청했습니다.`, `You only asked: “${asked(prompt.text?.body ?? prompt.name)}”.`)}</p>}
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
