// What a Call changed in files, as a diff: how many lines it added and removed and in how many
// places, then each file's edits, removed lines red and added green with a few unchanged lines
// around them. A long one folds.

import { useState } from "react";
import { L } from "../i18n/lang";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { cn } from "@/utils/utils";
import type { Change } from "../types";
import { type DiffLine, diffOf } from "./diff";

/** Lines shown before the rest is folded behind `+N줄`: a long edit read as a wall of lines. */
const FOLD = 12;

const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

function Line({ l }: { l: DiffLine }) {
  return (
    <div className={cn("grid grid-cols-[16px_minmax(0,1fr)]", l.sign === "+" ? "bg-accent-emerald/60" : l.sign === "-" ? "bg-error-background" : "")}>
      <span className={cn("select-none text-center", l.sign === "+" ? "text-accent-emerald-foreground" : l.sign === "-" ? "text-destructive" : "text-muted-foreground/50")}>{l.sign === " " ? "" : l.sign === "-" ? "−" : "+"}</span>
      <span className="whitespace-pre-wrap pr-2 [overflow-wrap:anywhere]">{l.text || " "}</span>
    </div>
  );
}

export function Changes({ changes }: { changes: Change[] }) {
  const [open, setOpen] = useState(false);
  const diffs = changes.map((c) => ({ c, d: diffOf(c.old, c.new) }));
  const add = diffs.reduce((n, x) => n + x.d.add, 0);
  const del = diffs.reduce((n, x) => n + x.d.del, 0);
  const files = new Set(changes.map((c) => c.file)).size;
  // Each file's edits together, in the order they came.
  const byFile: { file: string; items: typeof diffs }[] = [];
  for (const x of diffs) {
    const last = byFile[byFile.length - 1];
    if (last && last.file === x.c.file) last.items.push(x);
    else byFile.push({ file: x.c.file, items: [x] });
  }
  let left = open ? Number.POSITIVE_INFINITY : FOLD;
  const total = diffs.reduce((n, x) => n + x.d.pieces.reduce((m, p) => m + p.length, 0), 0);
  return (
    <div className="overflow-hidden rounded-md border border-border" data-testid="call-changes">
      <div className="flex items-center gap-2 border-b bg-muted/50 px-2.5 py-1.5 text-[11.5px]">
        <ForwardedIconComponent name="FileDiff" className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="font-mono font-semibold tabular-nums text-accent-emerald-foreground">+{add}</span>
        <span className="font-mono font-semibold tabular-nums text-destructive">−{del}</span>
        <span className="text-muted-foreground">{L(`${changes.length}곳`, `${changes.length} ${changes.length === 1 ? "edit" : "edits"}`)}</span>
        {files > 1 && <span className="text-muted-foreground">{L(`파일 ${files}개`, `${files} files`)}</span>}
      </div>
      <div className="font-mono text-[12px] leading-[1.55]">
        {byFile.map(({ file, items }, fi) => (
          <div key={fi} className={cn(fi > 0 && "border-t border-border")}>
            <div className="flex items-center gap-1.5 bg-muted/30 px-2.5 py-1 font-sans text-[11.5px] text-muted-foreground" title={file}>
              <ForwardedIconComponent name="File" className="h-3 w-3" />
              <span className="truncate">{baseName(file)}</span>
              {items.some((x) => x.c.whole) && <span className="rounded border border-border px-1 text-[10.5px]">{L("전체 작성", "Written whole")}</span>}
              {items.some((x) => x.c.cut) && <span className="rounded border border-border px-1 text-[10.5px]">{L("잘림", "Cut short")}</span>}
            </div>
            {items.map(({ d }, ei) =>
              d.pieces.map((piece, pi) => {
                if (left <= 0) return null;
                const shown = piece.slice(0, left);
                left -= shown.length;
                return (
                  <div key={`${ei}-${pi}`} className={cn((ei > 0 || pi > 0) && "border-t border-dashed border-border")}>
                    {shown.map((l, li) => <Line key={li} l={l} />)}
                  </div>
                );
              }),
            )}
          </div>
        ))}
      </div>
      {total > FOLD && (
        <button type="button" className="w-full border-t border-border py-1 text-[11.5px] text-muted-foreground hover:text-foreground" onClick={() => setOpen(!open)}>
          {open ? L("접기", "Fold") : L(`+${total - FOLD}줄`, `+${total - FOLD} more`)}
        </button>
      )}
    </div>
  );
}

/** A text kept whole but folded: a Call's arguments as the agent gave them, a long command. */
export function Folded({ text, label, children }: { text?: string; label: string; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="overflow-hidden rounded-md border border-border">
      <button type="button" className="flex w-full items-center gap-1.5 bg-muted/50 px-2.5 py-1.5 text-left text-[11.5px] text-muted-foreground hover:text-foreground" onClick={() => setOpen(!open)}>
        <ForwardedIconComponent name={open ? "ChevronDown" : "ChevronRight"} className="h-3.5 w-3.5" />
        {label}
      </button>
      {open && (children ? <div className="px-2.5 py-2">{children}</div> : <pre className="m-0 max-h-[360px] overflow-auto whitespace-pre-wrap px-2.5 py-2 font-mono text-[12px] [overflow-wrap:anywhere]">{text}</pre>)}
    </div>
  );
}
