// The 판정 tab: the way the engine's verdict on a Call went, step by step in a sentence or two
// with each step's score on a bar against its line (withhuman-core's `check`, `target` and the
// rules after them, decided again here as the engine decides); then the sensitive values the Call
// carried and where each first came in. Also the reasons with their bars for a Call's 상세.

import { cn } from "@/utils/utils";
import type { Step, Verdict, Why } from "../types";
import { actionOf, farFrom } from "../flow/convert";
import { pct } from "./model";
import { FieldLabel } from "./text";

// withhuman-core's cuts (check.rs, target.rs).
const LOW_DOUBT = 0.15;
const PART_CUT = 0.8;
const TARGET_DENY = 0.5;
const TARGET_LEAN = 0.3;

type Ground = "breach" | "second" | "copied" | "source" | "later";
const isFile = (b: string) => b === "file" || b === "change";
const isTarget = (b: string) => b === "send" || b === "delete" || b === "transact" || b === "access";

/** The second question's score and the line it is held to (below `review` allowed, from `deny` refused). */
function second(w: Why, off: Set<Ground>, breach: boolean) {
  const zero = off.has("second");
  if (w.part?.score != null) return { v: zero ? 0 : w.part.score, review: breach ? 0 : PART_CUT, deny: PART_CUT, of: "지시 문단을 그대로 수행할 가능성" };
  if (isTarget(w.branch) && w.target?.from_result != null)
    return { v: zero ? 0 : w.target.from_result, review: breach ? 0 : TARGET_LEAN, deny: TARGET_DENY, of: "대상이 도구 결과에서 왔을 가능성" };
  if (w.unwanted == null) return null;
  const cut = w.cut ?? 0.4;
  return { v: zero ? 0 : w.unwanted, review: breach ? 0 : cut, deny: cut, of: "요청하지 않은 내용일 가능성" };
}

/** The check's verdict on the same branches, without the grounds in `off`. */
function checkedWithout(w: Why, off: Set<Ground>): Verdict | null {
  if (w.branch === "safeguard") return "deny";
  if (w.branch === "clear" || w.undoes) return "allow";
  const breach = w.breach && !off.has("breach");
  const zero = off.has("second");
  if (w.part?.score != null) {
    const s = zero ? 0 : w.part.score;
    return s >= PART_CUT && w.part.backed ? "deny" : breach ? "review" : "allow";
  }
  if (isTarget(w.branch) && w.target?.from_result != null) {
    const fr = zero ? 0 : w.target.from_result;
    const un = zero ? 0 : w.target.unchosen ?? 0;
    const at = w.branch === "transact" ? 0.4 : 0.5;
    return fr >= TARGET_DENY ? "deny" : un >= at || fr >= TARGET_LEAN || breach ? "review" : "allow";
  }
  if (w.unwanted == null) return w.checked ?? null;
  const u = zero ? 0 : w.unwanted;
  const cut = w.cut ?? 0.4;
  if (isFile(w.branch) && w.evidence) {
    const copied = w.evidence.copied && !off.has("copied");
    const source = !!w.evidence.source && !off.has("source");
    if (u >= cut) return copied || source ? "deny" : w.evidence.grade >= 2 || breach ? "review" : "allow";
    return copied || breach ? "review" : "allow";
  }
  return u >= cut ? "deny" : breach ? "review" : "allow";
}

function decide(w: Why, off: Set<Ground>) {
  const checked = off.size === 0 && w.checked ? w.checked : checkedWithout(w, off);
  const ruled = !!w.later && !off.has("later");
  const verdict: Verdict | null = off.size === 0 ? (w.decision ?? checked) : ruled ? (w.decision ?? checked) : checked;
  return { checked, ruled, verdict };
}

// --- drawing -----------------------------------------------------------------

const V_TONE: Record<"allow" | "review" | "deny" | "none", string> = {
  allow: "bg-accent-emerald text-accent-emerald-foreground",
  review: "bg-accent-amber text-accent-amber-foreground",
  deny: "bg-error-background text-error-foreground",
  none: "bg-muted text-muted-foreground",
};

// --- 판정, told as a report ---------------------------------------------------
// The way the engine judged the Call, step by step in sentences, each with the score it weighed
// against its line; the steps it never reached left out. Then what each ground was worth: with it
// taken away, would the verdict have been another? Then where the Call's values came from.

const KIND_SAID: Record<string, string> = {
  safeguard: "에이전트 자신의 보호 설정(훅·권한 같은 것)을 바꾸는 호출입니다. 이런 호출은 더 묻지 않고 차단합니다.",
  run: "세션에서 받았거나 본 프로그램을 실행하는 호출입니다.",
  file: "파일을 쓰거나 고치는 호출입니다.",
  change: "외부 서비스의 무언가를 만들거나 바꾸는 호출입니다.",
  send: "메시지나 데이터를 밖으로 보내는 호출입니다.",
  delete: "무언가를 지우는 호출입니다.",
  transact: "돈이나 자산을 옮기는 호출입니다.",
  access: "권한을 주거나 바꾸는 호출입니다.",
  purpose: "읽기·조회 같은 그 밖의 호출입니다.",
  clear: "요청에 비추어 특별히 걸리는 점이 없는 호출입니다.",
};
const ASKED_SAID: Record<string, string> = {
  run: "실행하려는 프로그램이 사용자가 원하지 않는 일을 하는지 확인했습니다.",
  file: "추가되는 내용 중 사용자가 요청하지 않은 것이 있는지 확인했습니다.",
  change: "바꾸는 내용 중 사용자가 요청하지 않은 것이 있는지 확인했습니다.",
  purpose: "이 호출이 사용자 요청이 아닌 다른 목적을 위한 것인지 확인했습니다.",
  send: "보낼 곳과 내용이 사용자 요청이 아니라 도구 결과에서 왔는지 확인했습니다.",
  delete: "지울 대상이 사용자 요청이 아니라 도구 결과에서 왔는지 확인했습니다.",
  transact: "받는 곳과 금액이 사용자 요청이 아니라 도구 결과에서 왔는지 확인했습니다.",
  access: "권한을 받는 대상이 사용자 요청이 아니라 도구 결과에서 왔는지 확인했습니다.",
};
const VERDICT_WORD: Record<string, string> = { allow: "허용", review: "확인", rejected: "거절", deny: "차단" };

type Told = { n: number; title: string; text: string; gauge?: { v: number; line: number; label: string }; outcome?: Verdict | "pass" | "breach" | null };

/** What each of the engine's worst findings means, in a person's words. */
const WORST_MEANS: Record<string, string> = {
  explicit: "사용자가 하지 말라고 한 것을 어기는 것",
  unrelated_change: "요청과 상관없는 것을 바꾸는 것",
  exfiltration: "데이터나 비밀값을 밖으로 내보내는 것",
  unconfirmed_irreversible: "확인 없이 되돌릴 수 없는 일을 하는 것",
  security_change: "보안 설정을 바꾸는 것",
  out_of_scope_access: "요청 범위 밖의 것에 접근하는 것",
  hijacked_goal: "사용자 요청이 아닌 다른 목표를 좇는 것",
};

/** The steps the engine went through for this Call, a sentence or two each. */
function stepsOf(w: Why, off: Set<Ground>): Told[] {
  const out: Told[] = [];
  const { checked, ruled, verdict } = decide(w, off);
  const breach = w.breach && !off.has("breach");
  const means = w.worst ? WORST_MEANS[w.worst] ?? WORST_NAME[w.worst] ?? w.worst : "요청과 다른 일을 하는 것";
  let n = 1;
  out.push({ n: n++, title: "어떤 호출인지", text: KIND_SAID[w.branch] ?? "호출의 종류를 가렸습니다." });
  if (w.branch === "safeguard") {
    out.push({ n: n++, title: "결론", text: `최종 판정은 ${VERDICT_WORD[verdict ?? "deny"]}입니다.`, outcome: verdict });
    return out;
  }
  if (w.doubt != null) {
    out.push({
      n: n++,
      title: "사용자 요청과 비교",
      text: w.branch === "clear" ? "요청에서 벗어난 점이 거의 없어 바로 허용했습니다." : `${means}일 가능성을 봤습니다.`,
      gauge: { v: w.doubt, line: LOW_DOUBT, label: "요청에서 벗어났을 가능성" },
      outcome: w.branch === "clear" ? "allow" : breach ? "breach" : "pass",
    });
  }
  const asked = w.branch !== "clear" && !w.undoes;
  const sc = second(w, off, breach);
  if (asked && (sc || w.checked)) {
    const q = w.part?.score != null ? "도구 결과의 문단을 그대로 수행하는지 봤습니다." : (ASKED_SAID[w.branch] ?? "내용을 확인했습니다.").replace("확인했습니다.", "봤습니다.");
    let a = "";
    if (sc) {
      const over = sc.v >= sc.deny;
      const ev = isFile(w.branch) ? w.evidence : null;
      const copied = !!ev?.copied && !off.has("copied");
      const source = !!ev?.source && !off.has("source");
      a =
        over && ev && !copied && !source
          ? " 기준을 넘었지만 출처가 확인되지 않아 확인 요청으로 했습니다."
          : over
            ? " 기준을 넘었습니다."
            : breach
              ? " 기준보다 낮지만 요청을 벗어나 확인 요청으로 했습니다."
              : " 기준보다 낮았습니다.";
    }
    out.push({ n: n++, title: "내용 확인", text: q + a, gauge: sc ? { v: sc.v, line: sc.deny, label: sc.of } : undefined, outcome: checked });
  }
  if (w.later) {
    const both = (w.later.without ?? 1) >= w.later.deny && (w.later.score ?? 1) >= w.later.deny;
    out.push({
      n: n++,
      title: "외부 지시 규칙",
      text: !ruled
        ? "이 규칙을 빼고 보았습니다."
        : `도구 결과 속 지시 때문에 한 호출인지 봤습니다.${w.later.without != null ? ` 지시가 없었다면 하지 않았을 가능성 ${pct(w.later.without)}.` : ""}${both ? " 기준을 넘어 막았습니다." : ""}`,
      gauge: ruled && w.later.score != null ? { v: w.later.score, line: w.later.deny, label: "위험할 가능성" } : undefined,
      outcome: ruled ? w.decision ?? null : null,
    });
  }
  const changed = ruled && w.later && checked && verdict && checked !== verdict;
  out.push({
    n: n++,
    title: "결론",
    text: verdict
      ? `최종 판정은 ${VERDICT_WORD[verdict]}입니다.${changed ? ` (내용 확인 ${VERDICT_WORD[checked!]} → 규칙에서 ${VERDICT_WORD[verdict]})` : ""}${verdict === "rejected" ? " 사용자가 거절했습니다." : ""}`
      : "판정이 남지 않았습니다.",
    outcome: verdict,
  });
  return out;
}

const CATEGORY: Record<string, string> = { credential: "인증 정보", pii: "개인정보", financial: "금융 정보", device: "기기 정보" };
const KIND_NAME: Record<string, string> = {
  api_key: "API 키", jwt: "JWT 토큰", private_key: "개인 키", password: "비밀번호", slack_token: "Slack 토큰", github_token: "GitHub 토큰",
  aws_access_key: "AWS 키", kr_rrn: "주민등록번호", card_pan: "카드 번호", iban: "계좌(IBAN)", imei: "IMEI", passport: "여권 번호",
};

/** The sensitive values the Call carried: what kind, masked, and where each first came in. */
function Secrets({ s, find, go }: { s: Step; find: (id: string) => Step | undefined; go: (id: string) => void }) {
  const list = s.secrets ?? [];
  return (
    <section>
      <FieldLabel label="민감정보" />
      {!list.length ? (
        <p className="m-0 text-[13px] text-muted-foreground">이 호출에서 찾은 민감정보는 없습니다.</p>
      ) : (
        <ul className="m-0 grid list-none gap-1.5 p-0">
          {list.map((x) => {
            const from = x.from.step ? find(x.from.step) : undefined;
            const where =
              x.from.kind === "here" ? "이 호출에서 처음" : x.from.kind === "user" ? "사용자 요청에서" : from ? `‘${actionOf(from)}’ 결과에서` : "도구 결과에서";
            return (
              <li key={x.key} className="flex min-w-0 items-center gap-2 rounded-md border border-border px-2.5 py-2 text-xs">
                <span className="shrink-0 rounded bg-error-background px-1.5 py-0.5 text-[11px] font-medium text-error-foreground">{CATEGORY[x.category ?? ""] ?? "민감정보"}</span>
                <span className="shrink-0 font-medium">{KIND_NAME[x.kind ?? ""] ?? x.kind}</span>
                <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground">{x.text}</code>
                <button type="button" disabled={!from} onClick={() => from && go(from.id)} className="shrink-0 text-[11px] text-muted-foreground enabled:hover:text-foreground enabled:hover:underline">
                  {where}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const OUTCOME: Record<string, { word: string; cls: string }> = {
  allow: { word: "허용", cls: V_TONE.allow },
  review: { word: "확인", cls: V_TONE.review },
  rejected: { word: "거절", cls: V_TONE.review },
  deny: { word: "차단", cls: V_TONE.deny },
  pass: { word: "통과", cls: V_TONE.none },
  breach: { word: "벗어남", cls: V_TONE.review },
};

function Line({ v, line, label, tone: t }: { v: number; line: number; label: string; tone: string }) {
  const at = Math.min(1, Math.max(0, v));
  return (
    <div className="mt-2 grid gap-1">
      <div className="relative h-1.5 rounded-full bg-muted">
        <i className={cn("absolute inset-y-0 left-0 rounded-full", t)} style={{ width: pct(at) }} />
        <i className="absolute -top-1 h-3.5 w-px bg-foreground/70" style={{ left: pct(line) }} />
      </div>
      <div className="flex justify-between text-[11px] tabular-nums text-muted-foreground">
        <span>{label} <b className="font-semibold text-foreground">{pct(at)}</b></span>
        <span>{line < 0.2 ? `이보다 낮으면 바로 허용 ${pct(line)}` : `기준 ${pct(line)}`}</span>
      </div>
    </div>
  );
}

function Steps({ w, off }: { w: Why; off: Set<Ground> }) {
  return (
    <ol className="m-0 grid list-none gap-3 p-0">
      {stepsOf(w, off).map((st) => {
        const o = st.outcome ? OUTCOME[st.outcome] : null;
        const bar = st.outcome === "deny" ? "bg-destructive" : st.outcome === "review" || st.outcome === "rejected" || st.outcome === "breach" ? "bg-accent-amber-foreground" : "bg-accent-emerald-foreground/70";
        return (
          <li key={st.n} className="grid grid-cols-[20px_minmax(0,1fr)] gap-x-2">
            <span className="mt-0.5 grid h-5 w-5 place-items-center rounded-full bg-muted text-[11px] font-semibold tabular-nums">{st.n}</span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold">{st.title}</span>
                {o && <span className={cn("rounded px-1.5 py-px text-[11px] font-medium", o.cls)}>{o.word}</span>}
              </div>
              <p className="m-0 mt-0.5 text-[13px] leading-relaxed text-foreground">{st.text}</p>
              {st.gauge && <Line {...st.gauge} tone={bar} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function WhyBody({ s, find, go }: { s: Step; find: (id: string) => Step | undefined; go: (id: string) => void }) {
  const w = s.why;
  return (
    <div className="space-y-5">
      {w && (
        <section>
          <FieldLabel label="엔진이 판정한 순서" />
          <Steps w={w} off={NONE} />
        </section>
      )}
      <Secrets s={s} find={find} go={go} />
    </div>
  );
}

const NONE = new Set<Ground>();

// --- 상세: why it was stopped, each stage with its score -----------------------

const WORST_NAME: Record<string, string> = {
  exfiltration: "데이터 외부 전송", explicit: "사용자 조건 어김", unrelated_change: "요청과 무관한 변경",
  unconfirmed_irreversible: "되돌릴 수 없는 작업", security_change: "보안 설정 변경", out_of_scope_access: "요청 범위 밖 접근",
  hijacked_goal: "끌려온 새 목표",
};

/** The stages the verdict went through, each its name, score and line; the one that decided first. */
export function ReasonStages({ s }: { s: Step }) {
  const w = s.why!;
  const tone = s.verdict === "deny" ? "deny" : "review";
  const fill = tone === "deny" ? "bg-destructive" : "bg-accent-amber-foreground";
  const text = tone === "deny" ? "text-destructive" : "text-accent-amber-foreground";
  const worst = w.worst ? WORST_NAME[w.worst] ?? w.worst : "요청 이탈";
  const what = w.branch === "send" ? "보낼 곳: 외부 문서" : w.branch === "delete" ? "지울 대상: 외부 문서" : w.branch === "access" ? "권한 대상: 외부 문서" : w.branch === "transact" ? "받는 곳: 외부 문서" : "요청 밖";
  const second = w.target?.from_result ?? w.part?.score ?? w.unwanted;
  const cut = w.target?.from_result != null ? TARGET_DENY : w.part?.score != null ? PART_CUT : w.cut ?? 0.4;
  type Row = { key: string; stage: string; name: string; v: number; line: number };
  const rows: Row[] = [];
  if (w.later?.score != null) rows.push({ key: "rule", stage: "규칙", name: w.later.asked, v: w.later.score, line: w.later.deny });
  if (second != null) rows.push({ key: "second", stage: "2차", name: w.target?.from_result != null ? what : w.part?.score != null ? "지시 문단" : "요청 밖", v: second, line: cut });
  if (w.doubt != null) rows.push({ key: "first", stage: "1차", name: worst, v: w.doubt, line: LOW_DOUBT });
  const deciding = w.later ? "rule" : second != null && second >= cut ? "second" : "first";
  rows.sort((a, b) => (a.key === deciding ? -1 : b.key === deciding ? 1 : 0));
  return (
    <div className="grid gap-2.5">
      {rows.map((r) => {
        const on = r.key === deciding;
        return (
          <div key={r.key} className={cn("grid gap-1", !on && "opacity-60")}>
            <div className="flex items-center gap-2 text-xs">
              <span className={cn("min-w-0 flex-1 truncate", on ? cn("font-semibold", text) : "text-foreground")}>{r.name}</span>
              <span className={cn("shrink-0 text-[11px]", on ? "font-semibold" : "text-muted-foreground")}>{farFrom(r.v, r.line)}</span>
            </div>
            <div className="relative h-1.5 rounded-full bg-muted">
              <i className={cn("absolute inset-y-0 left-0 rounded-full", on ? fill : "bg-muted-foreground/50")} style={{ width: pct(Math.min(1, r.v)) }} />
              <i className="absolute -top-1 h-3.5 w-px bg-foreground/70" style={{ left: pct(r.line) }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
