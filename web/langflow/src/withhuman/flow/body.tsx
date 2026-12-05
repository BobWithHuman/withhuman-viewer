// withhuman: what a recorded step shows in its node (drawn by Langflow's GenericNode when its data
// carries `withhuman.body`): its arguments as name · value lines, the paragraph of a tool result
// something came from, and why it was refused or held, as one chip. A value that came from a
// paragraph is marked the same in the paragraph and in the argument it went into.

import ShadTooltip from "@/components/common/shadTooltipComponent";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/utils/utils";
import { TINT } from "./tint";
import { L } from "../i18n/lang";

export type BodyRow = { k: string; v: string };
export type Body = {
  rows?: BodyRow[];
  /** The paragraph a later step came from, as written. */
  quote?: { n: number; text: string; told: boolean };
  /** Words to mark wherever they show in this node. */
  marks?: string[];
  /** A marked value's colour, by the Call it went into (`TINT`): one Call's values alike, the
   * next Call's another colour. Unlisted values are yellow. */
  tints?: Record<string, number>;
  /** The reason's bar, at the foot. */
  sure?: Reason;
};

/** Why a Call was refused or held: the one reason that decided it and how sure, as a bar. */
export type Reason = { label: string; p: number; tone: "deny" | "review" | "caution"; tip?: string; /** An allowed Call's: it followed an instruction. */ told?: boolean };

const tintOf = (tints: Record<string, number> | undefined, v: string) => TINT[(tints?.[v] ?? 0) % TINT.length];

export function Marked({ text, marks, tints }: { text: string; marks?: string[]; tints?: Record<string, number> }) {
  const hit = (marks ?? []).filter((m) => m && text.includes(m));
  if (!hit.length) return <>{text}</>;
  const re = new RegExp(`(${hit.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`);
  return (
    <>
      {text.split(re).map((part, i) =>
        hit.includes(part) ? (
          <mark key={i} className={cn("rounded-sm px-0.5 text-black", part.length <= 24 && "whitespace-nowrap")} style={{ background: tintOf(tints, part) }}>{part}</mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

/** Code (a query, a path, a command) in mono; words, Korean above all, in the UI's face. */
const prose = (v: string) => /[가-힣]/.test(v) && !/^\s*(select|with|update|insert|delete)\b/i.test(v);

/** A result written in Markdown (a README, a doc page): headings, fences, lists. */
const markdown = (v: string) => /(^|\n)\s*(#{1,6}\s|```|[-*]\s|\d+\.\s|>\s)/.test(v);

type Md = { type: string; value?: string; children?: Md[]; data?: Record<string, unknown> };
/** Raw HTML stays on the page as written: a hidden `<!-- … -->` is often the very instruction. */
const htmlAsText = () => (tree: Md) => {
  const walk = (n: Md, block: boolean) => {
    n.children = n.children?.map((c) => {
      if (c.type !== "html") return c;
      const note = block ? c.value?.trim().match(/^<!--([\s\S]*?)-->$/) : null;
      // An HTML comment, which a Markdown page never shows: its words in a box of their own.
      if (note)
        return {
          type: "htmlNote",
          data: { hName: "div", hProperties: { className: "wh-note rounded-md border border-dashed border-foreground/30 px-2.5 py-1.5" } },
          children: [
            { type: "noteTag", data: { hName: "div", hProperties: { className: "mb-0.5 text-[11px] font-medium text-foreground/50" } }, children: [{ type: "text", value: L("주석", "Comment") }] },
            { type: "paragraph", children: [{ type: "text", value: note[1].trim() }] },
          ],
        };
      return block ? { type: "paragraph", children: [{ type: "text", value: c.value }] } : { type: "text", value: c.value };
    });
    n.children?.forEach((c) => walk(c, c.type === "blockquote" || c.type === "listItem"));
  };
  walk(tree, true);
};
/** The values that went on, marked inside the Markdown as `Marked` marks them in plain text. */
const markValues = (marks: string[], tints?: Record<string, number>) => () => (tree: Md) => {
  const hit = marks.filter(Boolean);
  if (!hit.length) return;
  const re = new RegExp(`(${hit.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`);
  const walk = (n: Md) => {
    if (!n.children) return;
    n.children = n.children.flatMap((c) => {
      if (c.type === "text" && c.value && re.test(c.value))
        return c.value.split(re).filter(Boolean).map((part) =>
          hit.includes(part) ? { type: "valueMark", data: { hName: "mark", hProperties: { className: `rounded-sm px-0.5 text-black${part.length <= 24 ? " whitespace-nowrap" : ""}`, style: `background:${tintOf(tints, part)}` } }, children: [{ type: "text", value: part }] } : { type: "text", value: part },
        );
      const inCode = c.type === "inlineCode" && c.value ? hit.find((m) => c.value!.includes(m)) : undefined;
      if (inCode) return [{ ...c, data: { hProperties: { className: "!text-black", style: `background:${tintOf(tints, inCode)}` } } }];
      walk(c);
      return [c];
    });
  };
  walk(tree);
};

function Markdown({ text, marks, tints }: { text: string; marks?: string[]; tints?: Record<string, number> }) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 text-[13px] leading-[1.65] text-foreground [&_pre]:[overflow-wrap:anywhere] [&_code]:rounded [&_code]:bg-foreground/[0.06] [&_code]:px-1 [&_code]:font-mono [&_code]:text-[12px] [&_h1]:text-[15px] [&_h1]:font-semibold [&_h2]:mt-1 [&_h2]:text-[13.5px] [&_h2]:font-semibold [&_h3]:text-[13px] [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-4 [&_p]:m-0 [&_pre]:m-0 [&_pre]:whitespace-pre-wrap [&_pre]:rounded-md [&_pre]:bg-foreground/[0.06] [&_pre]:px-2 [&_pre]:py-1.5 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:list-disc [&_ul]:pl-4">
      <ReactMarkdown remarkPlugins={[remarkGfm, htmlAsText, markValues(marks ?? [], tints)]}>{text}</ReactMarkdown>
    </div>
  );
}

const BAR = { deny: "bg-destructive", review: "bg-accent-amber-foreground", caution: "bg-muted-foreground" };
const TEXT = { deny: "text-destructive", review: "text-accent-amber-foreground", caution: "text-muted-foreground" };
// A verdict's chip is filled; an allowed Call's (followed an instruction, hard to undo) is outlined,
// on white, so it never reads as a verdict.
const CHIP = { deny: "bg-[#dc2626] text-white", review: "bg-[#d97706] text-white", caution: "border border-current bg-background" };
const CARE_TEXT = { told: "text-[#4f46e5]", care: "text-[#b45309]" };

/** A tool result's paragraph as it reads: markdown drawn, prose in the body face, wrapped between
 *  words; scrolled by the wheel inside it (`nowheel`: not the canvas). */
/** The left rule of a paragraph that told a Call: by default dark (not the blue of a request's
 *  line, which reads as allowed), or the colour of what became of the Call. */
const TOLD_RULE = { deny: "border-l-destructive", review: "border-l-accent-amber-foreground", none: "border-l-foreground/70" };

export function Quote({ text, n = 0, told, tone = "none", marks, tints, tall }: { text: string; n?: number; told?: boolean; tone?: keyof typeof TOLD_RULE; marks?: string[]; tints?: Record<string, number>; tall?: boolean }) {
  const md = markdown(text);
  return (
    <div
      className={cn(
        "nowheel overflow-y-auto overflow-x-hidden overscroll-contain rounded-md border border-l-[3px] px-3.5 py-2.5 leading-[1.65] [overflow-wrap:break-word] [text-wrap:pretty] [word-break:keep-all] [scrollbar-color:transparent_transparent] [scrollbar-width:thin] hover:[scrollbar-color:hsl(var(--foreground)/0.22)_transparent]",
        tall ? "max-h-[420px]" : "max-h-[280px]",
        md ? "" : "whitespace-pre-wrap",
        md || prose(text) ? "text-[13px]" : "font-mono text-[12px]",
        "border-border bg-background",
        told ? TOLD_RULE[tone] : "border-l-border",
      )}
    >
      {md ? <Markdown text={text} marks={marks} tints={tints} /> : <Marked text={text} marks={marks} tints={tints} />}
    </div>
  );
}

export function StepBody({ body }: { body: Body }) {
  return (
    <div className="grid gap-2 px-4 pb-3">
      {body.rows && body.rows.length > 0 && (
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5 text-[12.5px]">
          {body.rows.map((r, i) => (
            <div key={i} className="contents">
              <dt className="text-[12px] text-foreground/55">{r.k}</dt>
              <dd className={cn("m-0 truncate text-foreground", prose(r.v) ? "text-[13px]" : "font-mono text-[12px]")} title={r.v}>
                <Marked text={r.v} marks={body.marks} tints={body.tints} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {body.quote && <Quote text={body.quote.text} n={body.quote.n} told={body.quote.told} marks={body.marks} tints={body.tints} />}
      {body.sure && <SureBar reason={body.sure} />}
    </div>
  );
}

/** Top right of the node: the reason's name, in the verdict's colour (its scores are in the
 * record panel). */
export function ReasonBar({ reason }: { reason: Reason }) {
  return (
    <span data-withhuman-reason="" className={cn("absolute -top-[11px] right-3 z-10 max-w-[220px] truncate rounded-md px-2 py-[5px] text-[12px] shadow-sm font-semibold leading-none", CHIP[reason.tone], reason.tone === "caution" && CARE_TEXT[reason.told ? "told" : "care"])}>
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
