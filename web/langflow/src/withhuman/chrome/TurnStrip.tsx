// A long session's turn picker over its canvas (draft): the turn shown and its prompt's first
// line; opened, every turn with its prompt and, only where there are any, what is worth a look in
// it as the record panel's badges (차단 N, 승인 요청 N, 외부 지시 N). Picking a turn shows it
// and opens the panel on its first refused or held Call.

import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/utils/utils";
import { useOpenRecord } from "../detail/RecordPanel";
import { TONE } from "../detail/model";
import { useRecordPanel } from "../detail/store";
import { L } from "../i18n/lang";
import { type Turn, isBig, isCall, loud, turnsOf, useTurn } from "../flow/turns";
import type { RecordData } from "../types";

const firstLine = (data: RecordData, t: Turn) => {
  const s = data.steps.find((x) => x.id === t.id);
  return (s?.text?.body ?? s?.name ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
};

function Counts({ t }: { t: Turn }) {
  const chips: [number, string, string][] = [
    [t.deny, L("차단", "Blocked"), TONE.deny.chip],
    [t.ask, L("확인", "Approval"), TONE.hold.chip],
    [t.outside, L("외부 지시", "Outside instruction"), TONE.catch.chip],
  ];
  return (
    <>
      {chips.filter(([n]) => n > 0).map(([n, label, tone]) => (
        <Badge key={label} variant="secondaryStatic" size="tag" className={cn("shrink-0 tabular-nums", tone)}>{label} {n}</Badge>
      ))}
    </>
  );
}

export function TurnStrip() {
  const data = useOpenRecord();
  const turn = useTurn((s) => s.turn);
  if (!data || !isBig(data)) return null;
  const turns = turnsOf(data);
  const now = turns.find((t) => t.id === turn) ?? turns[turns.length - 1];
  const byId = new Map(data.steps.map((s) => [s.id, s]));
  const go = (t: Turn) => {
    const first = t.steps.find((sid) => { const s = byId.get(sid); return !!s && isCall(s) && loud(s); });
    if (first) useRecordPanel.getState().pickStep(first);
    else useRecordPanel.getState().back();
    useTurn.getState().pick(t.id);
  };
  return (
    <div className="pointer-events-auto absolute left-16 top-2 z-10" data-testid="withhuman-turns">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="md" className="!h-9 max-w-[460px] !gap-2 !px-2.5 !font-normal shadow-sm" data-testid="withhuman-turn-picker">
            <span className="shrink-0 text-mmd font-semibold">{L(`턴 ${now.n}`, `Turn ${now.n}`)}</span>
            <span className="min-w-0 truncate text-mmd text-muted-foreground">{firstLine(data, now)}</span>
            <ForwardedIconComponent name="ChevronDown" className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[520px]">
          {[...turns].reverse().map((t) => (
            <DropdownMenuItem key={t.id} onSelect={() => go(t)} className={cn("flex items-center gap-2 py-2", t.id === now.id && "bg-muted")} data-testid={`withhuman-turn-${t.n}`}>
              <span className="w-10 shrink-0 text-sm font-semibold tabular-nums">{L(`턴 ${t.n}`, `Turn ${t.n}`)}</span>
              <span className={cn("min-w-0 flex-1 truncate text-sm", !t.deny && !t.ask && !t.outside && "text-muted-foreground")}>{firstLine(data, t)}</span>
              <Counts t={t} />
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
