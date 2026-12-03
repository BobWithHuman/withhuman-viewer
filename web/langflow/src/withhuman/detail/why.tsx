// The reasons with their bars for a stopped Call's 상세: each stage the verdict went through,
// its score against its line (withhuman-core's cuts), the one that decided first.

import { cn } from "@/utils/utils";
import type { Step } from "../types";
import { farFrom } from "../flow/convert";
import { pct } from "./model";

// withhuman-core's cuts (check.rs, target.rs).
const LOW_DOUBT = 0.15;
const PART_CUT = 0.8;
const TARGET_DENY = 0.5;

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
