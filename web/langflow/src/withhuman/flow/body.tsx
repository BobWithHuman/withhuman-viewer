// withhuman: what a recorded step shows in its node (drawn by Langflow's GenericNode when its data
// carries `withhuman.body`): its arguments as name · value lines, the paragraph of a tool result
// something came from, and why it was refused or held, as one chip. A value that came from a
// paragraph is marked the same in the paragraph and in the argument it went into.

import ShadTooltip from "@/components/common/shadTooltipComponent";
import { cn } from "@/utils/utils";

export type BodyRow = { k: string; v: string };
export type Body = {
  rows?: BodyRow[];
  /** The paragraph a later step came from, as written. */
  quote?: { n: number; text: string; told: boolean };
  /** Words to mark wherever they show in this node. */
  marks?: string[];
  /** The reason's bar, at the foot. */
  sure?: Reason;
};

/** Why a Call was refused or held: the one reason that decided it and how sure, as a bar. */
export type Reason = { label: string; p: number; tone: "deny" | "review" | "caution"; tip?: string };

export function Marked({ text, marks }: { text: string; marks?: string[] }) {
  const hit = (marks ?? []).filter((m) => m && text.includes(m));
  if (!hit.length) return <>{text}</>;
  const re = new RegExp(`(${hit.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`);
  return (
    <>
      {text.split(re).map((part, i) =>
        hit.includes(part) ? (
          <mark key={i} className="rounded-sm bg-[#fde047] px-0.5 text-black">{part}</mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

const BAR = { deny: "bg-destructive", review: "bg-accent-amber-foreground", caution: "bg-muted-foreground" };
const TEXT = { deny: "text-destructive", review: "text-accent-amber-foreground", caution: "text-muted-foreground" };

export function StepBody({ body }: { body: Body }) {
  return (
    <div className="grid gap-2 px-4 pb-3">
      {body.rows && body.rows.length > 0 && (
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          {body.rows.map((r, i) => (
            <div key={i} className="contents">
              <dt className="text-muted-foreground">{r.k}</dt>
              <dd className="m-0 truncate font-mono text-[11px] text-foreground" title={r.v}>
                <Marked text={r.v} marks={body.marks} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {body.quote && (
        <div
          className={cn(
            "rounded-md border-l-2 px-2 py-1.5 font-mono text-[11px] leading-relaxed [overflow-wrap:anywhere]",
            body.quote.told ? "border-[hsl(var(--accent-indigo-foreground)/1)] bg-[hsl(var(--accent-indigo-foreground)/0.1)]" : "border-border bg-muted",
          )}
        >
          {body.quote.n > 0 && <span className="mr-1 text-muted-foreground">¶{body.quote.n}</span>}
          <Marked text={body.quote.text} marks={body.marks} />
        </div>
      )}
      {body.sure && <SureBar reason={body.sure} />}
    </div>
  );
}

/** Top right of the node: the reason's name, in the verdict's colour (its scores are in the
 * record panel). */
export function ReasonBar({ reason }: { reason: Reason }) {
  return (
    <span data-withhuman-reason="" className={cn("absolute right-4 top-[18px] z-10 max-w-[140px] truncate text-[11px] font-semibold leading-none", TEXT[reason.tone])}>
      {reason.label}
    </span>
  );
}

/** At the foot of the node: how sure, as a bar across it. */
function SureBar({ reason }: { reason: Reason }) {
  const at = Math.max(0, Math.min(1, reason.p));
  return (
    <div className="flex items-center gap-2 pt-1">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        <i className={cn("block h-full rounded-full", BAR[reason.tone])} style={{ width: `${at * 100}%` }} />
      </div>
      <span className="shrink-0 text-[11px] font-semibold tabular-nums">{Math.round(at * 100)}%</span>
    </div>
  );
}
