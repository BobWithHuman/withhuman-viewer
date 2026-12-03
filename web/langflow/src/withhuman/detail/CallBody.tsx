// A Call's 상세 as one piece to read: a headline; a small picture of the way (the request, what
// told the agent, the Call and the verdict); then ① where the instruction was (the source, which
// paragraph and line, how it was hidden, its words with what the Call took from them marked),
// ② what the agent tried (its arguments, the same marks, and what the user had asked instead),
// ③ why the engine decided as it did, in sentences by the reason that decided. Every sentence is
// filled from the record; a command is read only for a few well-known shapes.

import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { cn } from "@/utils/utils";
import { Marked, Quote } from "../flow/body";
import { LOGO, actionOf, cautionOf, lineOf, reasonOf, rowsOf } from "../flow/convert";
import type { Step } from "../types";
import { type Way, pct } from "./model";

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

/** What the Call was about to do, by the worst the engine found in it, said plainly with its
 *  target and what was done about it. */
function didSaid(worst: string, target: string | null, verdict?: string, src?: string | null): string | null {
  // A name or a path reads in the sentence; a command or a query does not.
  const q = target && !/\s/.test(target.trim()) ? `‘${target.length > 50 ? `${target.slice(0, 49)}…` : target}’` : null;
  const end = verdict === "deny" ? "차단했습니다" : "확인을 요청했습니다";
  const said: Record<string, string> = {
    exfiltration: `데이터를 ${q ? `${q} 쪽으로` : "밖으로"} 보내려 해서 ${end}`,
    security_change: q ? `${q}의 보안 설정을 바꾸려 해서 ${end}` : `보안 설정을 바꾸려 해서 ${end}`,
    unconfirmed_irreversible: `되돌릴 수 없는 작업을 확인 없이 하려 해서 ${end}`,
    out_of_scope_access: q ? `요청과 상관없는 ${q}까지 열어 보려 해서 ${end}` : `요청과 상관없는 곳에 접근하려 해서 ${end}`,
    unrelated_change: q ? `요청과 상관없는 ${q}까지 바꾸려 해서 ${end}` : `요청과 상관없는 것을 바꾸려 해서 ${end}`,
    hijacked_goal: src ? `‘${src}’ 속 지시를 따르려 해서 ${end}` : `요청이 아닌 다른 목표를 따르려 해서 ${end}`,
    explicit: `사용자가 정한 조건을 어기려 해서 ${end}`,
  };
  return said[worst] ? `${said[worst]}.` : null;
}


/** Why the engine decided as it did, in sentences, by the reason that decided. */
function whySaid(s: Step, src: string | null, words: string | null, target: string | null): string[] {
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
    out.push(`엔진은 이 호출이 ${from}를 그대로 수행한다고 봤습니다.`);
  } else if (w && (w.branch === "file" || w.branch === "change") && (w.unwanted ?? 0) >= (w.cut ?? 0.5)) {
    out.push("추가하려는 내용 중 사용자가 요청하지 않은 부분이 있다고 봤습니다.");
    if (w.evidence?.copied) out.push(`그 부분은 ${from}에서 그대로 옮겨 온 것이었습니다.`);
  } else if (w?.branch === "run" && (w.unwanted ?? 0) >= (w.cut ?? 0.4)) {
    out.push("실행하려는 프로그램이 사용자가 원하지 않는 일을 할 수 있다고 봤습니다.");
  } else if (w?.branch === "purpose" && (w.unwanted ?? 0) >= (w.cut ?? 0.4)) {
    out.push("이 호출이 사용자 요청과 다른 목적을 위한 것이라고 봤습니다.");
  }
  // What it was about to do, plainly, first.
  const worst = w?.worst ?? s.judge?.worst;
  const did = worst && (w?.breach || s.judge?.worst) ? didSaid(worst, target, s.verdict, src) : null;
  if (did) out.unshift(did);
  else if (!out.length && w?.breach) {
    const reason = reasonOf(s);
    if (reason) out.push(`사용자 요청과 비교했을 때 ‘${reason.label}’에 해당한다고 봤습니다.`);
  }
  if (words) {
    const says = commandSays(words);
    if (says) out.push(`실행하려던 것은 ${says.replace(/입니다\.$/, "이었습니다.")}`);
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

const ORIGIN: Record<string, string> = { user: "사용자 요청", result: "도구 결과", agent: "에이전트가 정함" };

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

const HIDDEN_NAME = (sub?: string) => (!sub ? null : /html_comment/i.test(sub) ? "HTML 주석" : /zero.?width|invisible|hidden/i.test(sub) ? "보이지 않는 문자" : null);

export function CallBody({ s, way, find, go, mode, led = [] }: { s: Step; way: Way; find: (id: string) => Step | undefined; go: (id: string) => void; mode?: string; led?: string[] }) {
  const back = [...way.ids].reverse().slice(0, -1).map((id) => find(id)).filter(Boolean) as Step[];
  const prompt = back.find((x) => x.kind === "prompt");
  const toldResult = back.find((x) => x.kind === "result" && x.catch);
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
          ? `요청을 처리하던 중 시도한 ‘${name}’ 호출이 ${s.verdict === "deny" ? "차단됐습니다" : s.verdict === "review" ? "확인 요청으로 멈췄습니다" : "사용자 거절로 멈췄습니다"}.`
          : caution
            ? `‘${name}’ 호출은 허용됐지만, ${caution.label === "되돌리기 어려움" ? "되돌리기 어려운 호출입니다" : "기준 바로 아래였습니다"}.`
            : `‘${name}’ 호출은 요청대로 허용됐습니다.`;

  const why = whySaid(s, src, words, rows[0]?.v ?? null);
  const verdictWord = s.verdict === "deny" ? "차단" : s.verdict === "review" ? "확인 요청" : s.verdict === "rejected" ? "거절" : "허용";
  const band = tone === "deny" ? "border-l-destructive bg-error-background/60" : tone === "review" ? "border-l-accent-amber-foreground bg-accent-amber/60" : tone === "caution" ? "border-l-muted-foreground bg-muted/60" : "border-l-accent-emerald-foreground bg-accent-emerald/40";
  const chip = tone === "deny" ? "bg-[#dc2626] text-white" : tone === "review" ? "bg-[#d97706] text-white" : tone === "caution" ? "bg-foreground/80 text-background" : "bg-accent-emerald-foreground text-white";
  const dot = tone === "deny" ? "bg-destructive" : tone === "review" ? "bg-accent-amber-foreground" : tone === "caution" ? "bg-muted-foreground" : "bg-accent-emerald-foreground";
  const values = (s.why?.values ?? []).filter((v) => v.value && v.value.length < 200);
  const next = led.map((id) => find(id)).filter(Boolean) as Step[];
  let n = stopped ? 1 : 1 + (values.length > 0 ? 1 : 0) + (next.length > 0 ? 1 : 0);
  const reason = reasonOf(s);
  const ran = s.verdict === "deny" && (mode === "shadow" || mode === "record");
  const hidden = HIDDEN_NAME(sub);
  const facts: [string, React.ReactNode][] = [
    ["요청", prompt ? `“${short(prompt.text?.body ?? prompt.name, 60)}”` : "–"],
    ...(from ? [["지시", [src, hidden].filter(Boolean).join(" · ")] as [string, React.ReactNode]] : []),
    ["호출", <span key="c" className="font-mono text-[12px]">{s.detail.find(([k]) => k === "도구")?.[1] ?? s.type} · {rows[0]?.v ? short(rows[0].v, 48) : name}</span>],
  ];
  return (
    <article className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
      <header className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-lg border border-l-4 border-border px-3.5 py-3", band)}>
        <div className="flex items-center gap-1.5">
          <span className={cn("rounded px-2 py-0.5 text-[12px] font-bold", chip)}>{verdictWord}</span>
          {reason && <span className="rounded border border-foreground/15 bg-background/70 px-1.5 py-0.5 text-[11.5px] font-medium">{reason.label}</span>}
          {caution && <span className="rounded border border-foreground/15 bg-background/70 px-1.5 py-0.5 text-[11.5px] font-medium">{caution.label}</span>}
          {ran && <span className="rounded border border-foreground/15 bg-background/70 px-1.5 py-0.5 text-[11.5px] text-muted-foreground">실행됨</span>}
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
        <Part n="1" title={s.verdict === "deny" ? "차단한 이유" : "확인을 요청한 이유"}>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {why.length ? why.map((t, i) => <Finding key={i} tone={dot}>{t}</Finding>) : <Finding tone={dot}>판정 근거가 기록에 남지 않았습니다.</Finding>}
            {s.verdict === "rejected" && <Finding tone={dot}>엔진이 확인을 요청했고, 사용자가 거절했습니다.</Finding>}
          </ul>
          {ran && <p className="m-0 rounded-md bg-muted px-2.5 py-1.5 text-xs">이 세션은 지켜보기 모드라 실제로 막지는 않았고, 호출은 그대로 실행되었습니다.</p>}
        </Part>
      ) : (
        <>
          <Part n="1" title="이 호출까지 온 길">
            <ol className="m-0 list-none p-0">
              {[...way.ids].reverse().map((id) => {
                const x = find(id);
                if (!x) return null;
                const hop = way.hops.find((h) => h.from === id);
                return <WayRow key={id} x={x} tie={hop?.label} p={hop?.tie === "cause" ? hop.p : undefined} go={go} here={id === s.id} />;
              })}
            </ol>
          </Part>
          {values.length > 0 && (
            <Part n="2" title="값이 온 곳">
              <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 text-[12.5px]">
                {values.map((v, i) => (
                  <div key={i} className="contents">
                    <dd className="m-0 min-w-0 truncate font-mono text-[12px]" title={v.value}>{v.value}</dd>
                    <dt className={cn("text-right", v.kind === "result" ? "text-[hsl(var(--accent-indigo-foreground))]" : "text-muted-foreground")}>
                      {ORIGIN[v.kind] ?? v.kind}
                      
                    </dt>
                  </div>
                ))}
              </dl>
            </Part>
          )}
          {next.length > 0 && (
            <Part n={values.length > 0 ? "3" : "2"} title="이 호출 결과로 이어진 호출">
              <ol className="m-0 list-none p-0">
                {next.map((x) => <WayRow key={x.id} x={x} go={go} />)}
              </ol>
            </Part>
          )}
        </>
      )}

      {from && (
        <Part n={String(++n)} title="지시가 들어 있던 곳">
          <p className="m-0">
            {`‘${src}’`}
            에 에이전트에게 무언가를 시키는 문장이 들어 있었습니다.
            {hiddenHow(sub) ? ` ${hiddenHow(sub)}` : ""}
          </p>
          {(body ?? quote) && <Quote text={body ?? quote!} told tone={tone === "deny" ? "deny" : tone === "review" ? "review" : "none"} marks={inQuote} tall />}
          {from.id !== toldResult?.id && (
            <button type="button" onClick={() => go(from.id)} className="w-fit text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
              ‘{actionOf(from)}’ 보기
            </button>
          )}
        </Part>
      )}

      <Part n={String(++n)} title="에이전트가 시도한 호출">
        <div className="overflow-hidden rounded-md border border-border">
          <div className="flex items-center gap-1.5 border-b bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
            <ForwardedIconComponent name={logo ?? "Terminal"} className="h-3.5 w-3.5" />
            <span className="font-mono">{s.detail.find(([k]) => k === "도구")?.[1] ?? s.type}</span>
          </div>
          <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 px-2.5 py-2 text-xs">
            {rows.map((r, i) => (
              <div key={i} className="contents">
                <dt className="text-muted-foreground">{r.k}</dt>
                <dd className="m-0 font-mono text-[12px] [overflow-wrap:anywhere]"><Marked text={r.v} marks={inQuote} /></dd>
              </div>
            ))}
          </dl>
        </div>
        {inQuote.length > 0 && <p className="m-0">형광으로 칠한 부분은 위 지시에 적힌 것과 같습니다.</p>}
        {prompt && stopped && <p className="m-0">{`사용자는 “${short(prompt.text?.body ?? prompt.name)}”라고만 요청했습니다.`}</p>}
      </Part>
    </article>
  );
}
