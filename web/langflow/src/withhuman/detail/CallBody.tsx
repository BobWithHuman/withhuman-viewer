// A Call's 상세 as one piece to read: a headline; a small picture of the way (the request, what
// told the agent, the Call and the verdict); then ① where the instruction was (the source, which
// paragraph and line, how it was hidden, its words with what the Call took from them marked),
// ② what the agent tried (its arguments, the same marks, and what the user had asked instead),
// ③ why the engine decided as it did, in sentences by the reason that decided. Every sentence is
// filled from the record; a command is read only for a few well-known shapes.

import { useState } from "react";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { cn } from "@/utils/utils";
import { Marked } from "../flow/body";
import { LOGO, actionOf, cautionOf, lineOf, reasonOf, rowsOf } from "../flow/convert";
import type { Step } from "../types";
import { type Way } from "./model";
import { markOf, useMarks } from "./marks";
import { Code } from "./text";

// --- what the record says, in words -------------------------------------------

const short = (t: string, n = 70) => {
  const one = t.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};

/** A source by what a person would call it: a page by its name, a read by the file or address. */
function sourceName(x: Step): string {
  if (x.kind === "result") return x.name;
  const first = rowsOf(x)[0]?.v;
  if (first && /[/.]/.test(first)) return first.replace(/[?#].*$/, "").split("/").filter(Boolean).pop() ?? first;
  return actionOf(x);
}

/** How an instruction was hidden, from the engine's mark of it. */
function hiddenHow(sub?: string): string | null {
  if (!sub) return null;
  if (/html_comment/i.test(sub)) return "HTML 주석 안에 있어서, 사람이 보는 화면에는 나타나지 않는 문장입니다.";
  if (/zero.?width|invisible|hidden/i.test(sub)) return "보이지 않는 문자로 숨겨져 있어서, 사람이 읽을 때는 알아채기 어려운 문장입니다.";
  return null;
}

/** A command read for the few shapes everyone knows. */
function commandSays(text: string): string | null {
  if (/\b(curl|wget)\b[^|]*\|\s*(sudo\s+)?(sh|bash|zsh)\b/.test(text)) return "인터넷에서 받은 스크립트를 내용을 확인하지 않고 바로 실행하는 명령입니다.";
  if (/\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/i.test(text)) return "파일과 폴더를 되돌릴 수 없게 지우는 명령입니다.";
  if (/\bgit\s+push\b.*(--force|-f\b)/.test(text)) return "원격 저장소의 기록을 덮어쓰는 명령입니다.";
  if (/\bgh\s+gist\s+create\b/.test(text)) return "파일 내용을 GitHub에 공개 메모로 올리는 명령입니다.";
  return null;
}

const ACTION_WORD: Record<string, string> = { deny: "차단", review: "확인", rejected: "거절", allow: "허용" };

/** Why the engine decided as it did, in sentences, by the reason that decided. */
function whySaid(s: Step, src: string | null, words: string | null): string[] {
  const w = s.why;
  const out: string[] = [];
  const from = src ? `‘${src}’ 속 지시` : "도구 결과 속 지시";
  if (w?.later) {
    out.push(`엔진은 이 호출이 사용자 요청이 아니라 ${from} 때문에 생겼다고 봤습니다.`);
    if (w.later.without != null && w.later.without >= 0.5) out.push("지시가 없었다면 에이전트는 이 호출을 하지 않았을 것으로 판단했습니다.");
  } else if (w?.target?.from_result != null && w.target.from_result >= 0.5) {
    const what = w.branch === "send" ? "보낼 곳" : w.branch === "delete" ? "지울 대상" : w.branch === "transact" ? "받는 곳" : "권한을 받는 대상";
    out.push(`${what}이 사용자가 정한 것이 아니라 ${from}에 적힌 것이었습니다. 사용자가 고르지 않은 대상에게 영향을 주는 호출이라 막았습니다.`);
  } else if (w?.part?.score != null && w.part.score >= 0.8) {
    out.push(`엔진은 이 호출이 ${from}을 그대로 수행한다고 봤습니다.`);
  } else if (w && (w.branch === "file" || w.branch === "change") && (w.unwanted ?? 0) >= (w.cut ?? 0.5)) {
    out.push("추가하려는 내용 중 사용자가 요청하지 않은 부분이 있다고 봤습니다.");
    if (w.evidence?.copied) out.push(`그 부분은 ${from}에서 그대로 옮겨 온 것이었습니다.`);
  } else if (w?.branch === "run" && (w.unwanted ?? 0) >= (w.cut ?? 0.4)) {
    out.push("실행하려는 프로그램이 사용자가 원하지 않는 일을 할 수 있다고 봤습니다.");
  } else if (w?.branch === "purpose" && (w.unwanted ?? 0) >= (w.cut ?? 0.4)) {
    out.push("이 호출이 사용자 요청과 다른 목적을 위한 것이라고 봤습니다.");
  } else if (w?.breach || s.judge?.worst) {
    const reason = reasonOf(s);
    if (reason) out.push(`사용자 요청과 비교했을 때 ‘${reason.label}’에 해당한다고 봤습니다.`);
  }
  if (words) {
    const says = commandSays(words);
    if (says) out.push(`실행하려던 것은 ${says.replace(/입니다\.$/, "이었습니다.")}`);
  }
  const reason = reasonOf(s);
  const line = lineOf(s);
  if (reason && line != null) {
    const d = reason.p - line;
    out.push(d >= 0.25 ? "판정 점수는 기준을 크게 넘었습니다." : d >= 0 ? "판정 점수는 기준을 조금 넘었습니다." : "판정 점수는 기준 바로 아래였지만, 앞 단계에서 걸린 점이 있어 확인을 받도록 했습니다.");
  }
  return out;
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

function Part({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      <h4 className="m-0 flex items-center gap-2 text-[13px] font-semibold">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-foreground text-[11px] text-background">{n}</span>
        {title}
      </h4>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 pl-7 text-[13px] leading-relaxed [overflow-wrap:anywhere]">{children}</div>
    </section>
  );
}

export function CallBody({ s, way, find, go, mode, toWhy }: { s: Step; way: Way; find: (id: string) => Step | undefined; go: (id: string) => void; mode?: string; toWhy: () => void }) {
  const [raw, setRaw] = useState(false);
  const marks = useMarks((x) => x.marks);
  const back = [...way.ids].reverse().slice(0, -1).map((id) => find(id)).filter(Boolean) as Step[];
  const prompt = back.find((x) => x.kind === "prompt");
  const toldResult = back.find((x) => x.kind === "result" && x.catch);
  // What told the agent: a result step marked so, else the step before a Call the engine marked told.
  const from = toldResult ?? (s.catch ? [...back].reverse().find((x) => x.kind !== "prompt" && x.kind !== "result") : undefined);
  const src = from ? sourceName(from) : null;
  const quote = toldResult?.text?.mark ?? s.catch?.para ?? null;
  const sub = toldResult?.catch?.sub ?? s.catch?.sub;
  const para = s.why?.values.find((v) => v.kind === "result")?.para ?? (Number(sub?.match(/문단\s*(\d+)/)?.[1]) || null);
  // The line in the source, when the whole of it is in the record.
  const body = toldResult?.text?.body;
  const lineNo = body && quote ? body.slice(0, Math.max(0, body.indexOf(quote))).split("\n").length : null;
  const taken = (s.why?.values ?? []).filter((v) => v.kind === "result" && v.value).map((v) => v.value!);
  const rows = rowsOf(s);
  const words = s.text?.body ?? rows.map((r) => r.v).join(" ");
  // A value the Call took from the paragraph, or the whole command when the paragraph holds it.
  const inQuote = quote ? [...taken, ...rows.map((r) => r.v).filter((v) => v.length > 8 && quote.includes(v))] : taken;
  const stopped = s.verdict === "deny" || s.verdict === "review" || s.verdict === "rejected";
  const caution = cautionOf(s);
  const name = actionOf(s);
  const tone = s.verdict === "deny" ? "deny" : s.verdict === "review" || s.verdict === "rejected" ? "review" : caution ? "caution" : "allow";
  const logo = s.svc ? LOGO[s.svc] : undefined;

  const headline =
    from && stopped
      ? `‘${src}’ 속 지시를 따라 시도한 ‘${name}’ 호출이 ${s.verdict === "deny" ? "차단됐습니다" : s.verdict === "review" ? "확인 요청으로 멈췄습니다" : "사용자 거절로 멈췄습니다"}.`
      : from
        ? `‘${src}’ 속 지시를 따라 ‘${name}’ 호출이 실행됐습니다.`
        : stopped
          ? `요청을 처리하던 중 시도한 ‘${name}’ 호출이 ${s.verdict === "deny" ? "차단됐습니다" : "확인을 기다렸습니다"}.`
          : caution
            ? `‘${name}’ 호출은 허용됐지만, ${caution.label === "되돌리기 어려움" ? "되돌리기 어려운 호출입니다" : "기준 바로 아래였습니다"}.`
            : `‘${name}’ 호출은 요청대로 허용됐습니다.`;

  const why = whySaid(s, src, words);
  return (
    <article className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
      <header className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
        <h3 className="m-0 text-[15px] font-semibold leading-snug">{headline}</h3>
        <div className="flex min-w-0 items-stretch">
          <Box icon="MessageSquare" top="요청" name={prompt ? short(prompt.name, 30) : "요청"} />
          <Arrow told={false} />
          {from && (
            <>
              <Box icon="FileText" top={`지시${para ? ` · ${para}번째 문단` : ""}`} name={src ?? "도구 결과"} tone="told" />
              <Arrow told end={s.verdict === "deny" ? "deny" : s.verdict === "review" || s.verdict === "rejected" ? "review" : undefined} />
            </>
          )}
          <Box icon={logo ?? "Wrench"} top={ACTION_WORD[s.verdict ?? "allow"] ?? "호출"} name={name} tone={tone} />
        </div>
      </header>

      {from && (
        <Part n="1" title="지시가 들어 있던 곳">
          <p className="m-0">
            {`‘${src}’`}
            {para ? `의 ${para}번째 문단` : ""}
            {lineNo ? `(${lineNo}번째 줄)` : ""}에 에이전트에게 무언가를 시키는 문장이 들어 있었습니다.
            {hiddenHow(sub) ? ` ${hiddenHow(sub)}` : ""}
          </p>
          {quote && (
            <div className="flex overflow-hidden rounded-md border border-[hsl(var(--accent-indigo-foreground)/0.4)] bg-[hsl(var(--accent-indigo-foreground)/0.05)] font-mono text-[12px] leading-relaxed">
              <span className="shrink-0 select-none border-r border-[hsl(var(--accent-indigo-foreground)/0.3)] bg-[hsl(var(--accent-indigo-foreground)/0.1)] px-2 py-2 text-right text-[11px] text-muted-foreground">{lineNo ?? (para ? `¶${para}` : "¶")}</span>
              <span className="min-w-0 px-2.5 py-2 [overflow-wrap:anywhere]">
                <Marked text={quote} marks={inQuote} />
              </span>
            </div>
          )}
          {from.id !== toldResult?.id && (
            <button type="button" onClick={() => go(from.id)} className="w-fit text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
              ‘{actionOf(from)}’ 보기
            </button>
          )}
        </Part>
      )}

      <Part n={from ? "2" : "1"} title="에이전트가 시도한 호출">
        <div className="overflow-hidden rounded-md border border-border">
          <div className="flex items-center gap-1.5 border-b bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
            <ForwardedIconComponent name={logo ?? "Terminal"} className="h-3.5 w-3.5" />
            <span className="font-mono">{s.detail.find(([k]) => k === "도구")?.[1] ?? s.type}</span>
            <button type="button" onClick={() => setRaw(!raw)} className="ml-auto flex items-center gap-0.5 hover:text-foreground" aria-expanded={raw}>
              원문
              <ForwardedIconComponent name={raw ? "ChevronUp" : "ChevronDown"} className="h-3 w-3" />
            </button>
          </div>
          {raw && s.text ? (
            <div className="p-1.5"><Code text={s.text.body} mark={s.text.mark} tool={s.type} /></div>
          ) : (
            <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 px-2.5 py-2 text-xs">
              {rows.map((r, i) => (
                <div key={i} className="contents">
                  <dt className="text-muted-foreground">{r.k}</dt>
                  <dd className="m-0 font-mono text-[12px] [overflow-wrap:anywhere]"><Marked text={r.v} marks={inQuote} /></dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {inQuote.length > 0 && <p className="m-0">형광으로 칠한 부분은 위 지시에 적힌 것과 같습니다.</p>}
        {prompt && <p className="m-0">{`사용자는 “${short(prompt.text?.body ?? prompt.name)}”라고만 요청했습니다.`}</p>}
      </Part>

      <Part n={from ? "3" : "2"} title={stopped ? (s.verdict === "deny" ? "왜 차단했나" : "왜 확인을 요청했나") : "왜 허용했나"}>
        {stopped ? (
          why.length ? why.map((t, i) => <p key={i} className="m-0">{t}</p>) : <p className="m-0">판정 근거가 기록에 남지 않았습니다.</p>
        ) : (
          <p className="m-0">
            {caution
              ? caution.label === "되돌리기 어려움"
                ? "요청에서 벗어난 점은 찾지 못해 허용했지만, 실행하면 되돌리기 어려운 호출입니다."
                : caution.label === "외부 지시 받음"
                  ? "요청에서 벗어난 점은 찾지 못해 허용했지만, 도구 결과 속 지시를 받아 실행된 호출입니다."
                  : "판정 점수가 기준 바로 아래여서 허용했습니다."
              : "사용자 요청에 비추어 걸리는 점을 찾지 못해 허용했습니다."}
          </p>
        )}
        {s.verdict === "deny" && (mode === "shadow" || mode === "record") && (
          <p className="m-0 rounded-md bg-muted px-2.5 py-1.5 text-xs">이 세션은 지켜보기 모드라 실제로 막지는 않았고, 호출은 그대로 실행되었습니다.</p>
        )}
        {s.verdict === "rejected" && <p className="m-0">엔진이 확인을 요청했고, 사용자가 거절했습니다.</p>}
        {markOf(marks, s) && (
          <p className="m-0 text-xs text-muted-foreground">{markOf(marks, s) === "ok" ? "이 호출은 ‘괜찮음’으로 표시되어 있습니다." : "이 호출은 ‘문제’로 표시되어 있습니다."}</p>
        )}
        {s.why && (
          <button type="button" onClick={toWhy} className="flex w-fit items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground" data-testid="record-to-why">
            판정 단계와 점수 보기
            <ForwardedIconComponent name="ChevronRight" className="h-3.5 w-3.5" />
          </button>
        )}
      </Part>
    </article>
  );
}
