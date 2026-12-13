// The flow page's right-hand panel for a recorded session, in Langflow's panel look:
// - nothing picked: the session's timeline, every step in order (each turn under its prompt),
//   with the filter chips 외부 지시 / 차단 / 확인;
// - a node picked on the canvas: its steps, the flagged one opened in place;
// - a step picked (in the timeline, a field row or a way on the canvas): its detail (상세) and the
//   way back to the request it came from (경로), which also lights the canvas.
// Resizable at its left edge, closable; the canvas toolbar (RecordToolbar) opens it again.

import { L, term } from "../i18n/lang";
import { type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef } from "react";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import ShadTooltip from "@/components/common/shadTooltipComponent";
import { AgentIcon, agentName } from "../chrome/agent-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import useFlowStore from "@/stores/flowStore";
import useFlowsManagerStore from "@/stores/flowsManagerStore";
import { cn } from "@/utils/utils";
import { follow, useWithHuman } from "../bridge";
import type { RecordData, Step } from "../types";
import { CanvasLight, type Converted, frame, useCanvasPicking, useConverted } from "./canvas";
import { CallBody } from "./CallBody";
import { DetailBody, KindTile, VerdictBadge, engineCode } from "./DetailBody";
import { LOGO, actionOf, rowsOf } from "../flow/convert";
import { type Hop, ONLY, type Only, TIE, TONE, type Way, clock, flagged, judgeLabel, opening, pct, toneOf, wayBack } from "./model";
import { DEFAULT_W, type Tab, useRecordPanel } from "./store";
import { Output } from "./text";
import { isBig, loudCalls, subagentOf } from "../flow/turns";
import { titleOf } from "./plain";
import { usePathOnly } from "../flow/pathOnly";

/** The open session's record, while its canvas is the one shown. */
export function useOpenRecord() {
  const { record } = useWithHuman();
  const flowId = useFlowsManagerStore((s) => s.currentFlowId);
  return record && record.session.id === flowId ? record : null;
}

/** A step's name in a row: a Call by the same title as its node and header (what it does to what),
 *  else the record's own name. */
const nameOf = (s: Step, steps?: Step[]) =>
  (s.kind === "call" ? titleOf(s, steps ? steps.slice(0, Math.max(0, steps.indexOf(s))) : []) : null) ?? (s.quote ? `"${s.name}"` : term(s.name));
/** A text as one reading line: markdown's marks off (headings, lists, quotes, emphasis, code,
 * tables), a link by its words, an address by its host, spaces folded. */
const plain = (text: string) =>
  text
    .replace(/```[^\n]*\n?/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<(https?:\/\/[^>\s]+)>/g, "$1")
    .replace(/https?:\/\/([^\s/)\]]+)(\/[^\s)\]]*)?/g, (_, host: string, path?: string) => (path && path.length > 1 ? `${host}/…` : host))
    .replace(/^\s*\|?\s*:?-{3,}[-:|\s]*$/gm, " ")
    .replace(/^\s*\|(.*?)\|?\s*$/gm, (_, row: string) => row.split("|").map((c) => c.trim()).filter(Boolean).join(" · "))
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*+>]|\d+[.)])\s+/gm, "")
    .replace(/\*\*|__|~~|`/g, "")
    .replace(/(^|[\s(])[*_](\S(?:[^*_]*\S)?)[*_](?=[\s).,!?:;]|$)/g, "$1$2")
    .replace(/[*_]+(?=…|$)/g, "")
    .replace(/\s+/g, " ")
    .trim();

// --- frame -------------------------------------------------------------------

function Header({ children, onBack }: { children: React.ReactNode; onBack?: () => void }) {
  const setOpen = useRecordPanel((s) => s.setOpen);
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 px-3">
      {onBack && (
        <ShadTooltip content={L("타임라인", "Timeline")}>
          <Button variant="ghost" size="iconSm" className="h-7 w-7 shrink-0" onClick={onBack} aria-label={L("타임라인", "Timeline")} data-testid="record-panel-back">
            <ForwardedIconComponent name="ArrowLeft" className="h-4 w-4" />
          </Button>
        </ShadTooltip>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      <ShadTooltip content={L("닫기", "Close")}>
        <Button variant="ghost" size="iconSm" className="h-7 w-7 shrink-0" onClick={() => setOpen(false)} aria-label={L("닫기", "Close")} data-testid="record-panel-close">
          <ForwardedIconComponent name="PanelRightClose" className="h-4 w-4" />
        </Button>
      </ShadTooltip>
    </div>
  );
}

function ResizeHandle() {
  const width = useRecordPanel((s) => s.width);
  const setWidth = useRecordPanel((s) => s.setWidth);
  const down = (e: ReactPointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX, w0 = width;
    let w = w0;
    const move = (m: PointerEvent) => { w = w0 + x0 - m.clientX; setWidth(w); };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      setWidth(w, true);
    };
    document.body.style.cursor = "col-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      onPointerDown={down}
      onDoubleClick={() => setWidth(DEFAULT_W, true)}
      className="group absolute inset-y-0 -left-[3px] z-20 w-[6px] cursor-col-resize"
    >
      <i className="mx-auto block h-full w-px transition-colors group-hover:bg-border" />
    </div>
  );
}

// --- rows ----------------------------------------------------------------------

/** A step as a list row: its kind, its name, what the engine said, when. */
/** An answer's first sentence, plain: Markdown's marks (tables, headings, emphasis, code) out. */
function plainLine(text: string): string {
  const line =
    text
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l && !/^\|?\s*:?-{3,}/.test(l)) ?? "";
  return plain(line);
}

function StepRow({ s, on, onClick }: { s: Step; on?: boolean; onClick: () => void; indent?: boolean }) {
  const steps = useOpenRecord()?.steps;
  const name = nameOf(s, steps);
  const loud = flagged(s);
  const turn = s.kind === "prompt";
  // A Call's own value (its command, path, address) beside its name, when the name is not it.
  const value = s.kind === "call" ? rowsOf(s)[0]?.v : undefined;
  const sub = value && value.trim() !== name.trim() ? value.replace(/\s+/g, " ") : undefined;
  const said = s.kind === "answer" ? plainLine(s.text?.body ?? name) || name : name;
  // The whole of it on hover: what was asked or said, else the name and the value.
  const full = turn || s.kind === "answer" ? (s.text?.body ?? name) : [name, value].filter(Boolean).join("\n");
  return (
    <button
      type="button"
      onClick={onClick}
      title={full}
      data-testid={`record-step-${s.id}`}
      className={cn(
        "flex w-full min-w-0 items-center gap-2 rounded-md px-2 text-left transition-colors",
        turn ? "py-1.5 text-sm" : "py-1 text-[13px]",
        on ? "bg-muted" : "hover:bg-muted/60",
      )}
    >
      <KindTile s={s} />
      <span className="flex min-w-0 flex-1 items-baseline gap-2 truncate">
        <span
          className={cn(
            sub ? "shrink-0 truncate" : "min-w-0 truncate",
            turn ? "max-w-full font-semibold text-foreground" : loud ? "font-medium text-foreground" : s.kind === "answer" ? "text-muted-foreground" : "text-secondary-foreground",
            sub && "max-w-[55%]",
          )}
        >
          {said}
        </span>
        {sub && <span className="min-w-0 truncate font-mono text-[11px] text-muted-foreground">{sub}</span>}
      </span>
      <VerdictBadge s={s} quiet />
      <span className={cn("shrink-0 tabular-nums text-muted-foreground", turn ? "text-xs" : "text-[11px] opacity-70")}>{clock(s.at)}</span>
    </button>
  );
}

function Chip({ label, n, on, tone, onClick }: { label: string; n: number; on: boolean; tone: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!n && !on}
      aria-pressed={on}
      data-testid={`record-chip-${label}`}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors disabled:opacity-50",
        on ? "border-foreground/40 bg-muted text-foreground" : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <i className="h-1.5 w-1.5 rounded-full" style={{ background: `hsl(${tone})` }} />
      {label}
      <span className="font-semibold tabular-nums text-foreground">{n}</span>
    </button>
  );
}

// --- the timeline ---------------------------------------------------------------

const CHIP_TONE: Record<Only, string> = { outside: TONE.catch.hsl, deny: TONE.deny.hsl, ask: TONE.hold.hsl };

/** Which session this is, at a glance: the agent it ran in, its model, its folder, when it began. */
function SessionFacts({ data }: { data: RecordData }) {
  const s = data.session;
  const kind = s.agent_kind ?? "";
  const name = s.agent ?? agentName(kind);
  const folder = s.folder ? s.folder.split("/").filter(Boolean).pop() : undefined;
  const fact = "inline-flex h-6 max-w-full items-center gap-1 rounded-md border bg-muted/40 px-2 text-xs";
  return (
    <div className="flex shrink-0 flex-wrap gap-1.5 px-3 pb-2" data-testid="record-session-facts">
      {name && (
        <span className={cn(fact, "font-medium")} title={name}>
          <AgentIcon kind={kind} className="h-3.5 w-3.5" />
          <span className="truncate">{name}</span>
        </span>
      )}
      {s.model && (
        <span className={fact} title={s.model}>
          <ForwardedIconComponent name="Cpu" className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{s.model}</span>
        </span>
      )}
      {folder && (
        <span className={fact} title={s.folder}>
          <ForwardedIconComponent name="Folder" className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate font-mono">{folder}</span>
        </span>
      )}
      {s.start && (
        <span className={cn(fact, "tabular-nums text-muted-foreground")} title={s.start}>
          <ForwardedIconComponent name="Clock" className="h-3.5 w-3.5 shrink-0" />
          {s.start.split(" ").slice(-1)[0]}
        </span>
      )}
    </div>
  );
}

function Timeline({ data }: { data: RecordData }) {
  const only = useRecordPanel((s) => s.only);
  const setOnly = useRecordPanel((s) => s.setOnly);
  const pickStep = useRecordPanel((s) => s.pickStep);
  const shown = only ? data.steps.filter(ONLY[only].is) : data.steps;
  return (
    <>
      <Header>
        <ForwardedIconComponent name="ListTree" className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="truncate text-sm font-semibold">{only ? ONLY[only].label : L("타임라인", "Timeline")}</span>
        <Badge variant="secondaryStatic" size="tag" className="tabular-nums">{shown.length}</Badge>
      </Header>
      <SessionFacts data={data} />
      <div className="flex shrink-0 flex-wrap gap-1.5 px-3 pb-3">
        {(Object.keys(ONLY) as Only[]).map((k) => (
          <Chip key={k} label={ONLY[k].label} n={data.steps.filter(ONLY[k].is).length} on={only === k} tone={CHIP_TONE[k]} onClick={() => setOnly(only === k ? null : k)} />
        ))}
      </div>
      <Separator />
      <div className="custom-scroll min-h-0 flex-1 overflow-y-auto px-2 py-2" data-testid="record-timeline">
        {shown.map((s, i) => {
          const child = !only && s.kind !== "prompt";
          return (
            // A turn: its request on top, what followed it inside a rail under it.
            <div key={s.id} className={cn(!only && s.kind === "prompt" && i > 0 && "mt-3", child && "ml-[19px] border-l border-border pl-1.5")}>
              <StepRow s={s} indent={child} onClick={() => pickStep(s.id)} />
            </div>
          );
        })}
        {!shown.length && <div className="py-10 text-center text-sm text-muted-foreground">{L("없음", "None")}</div>}
      </div>
    </>
  );
}

// --- a node's steps ---------------------------------------------------------------

function StepActions({ s }: { s: Step }) {
  const pickStep = useRecordPanel((x) => x.pickStep);
  const setTab = useRecordPanel((x) => x.setTab);
  const go = (tab: "detail" | "path") => { pickStep(s.id); setTab(tab); };
  return (
    <div className="flex gap-1.5">
      <Button variant="primary" size="xs" className="h-7 gap-1.5 text-xs" onClick={() => go("path")}>
        <ForwardedIconComponent name="Route" className="h-3.5 w-3.5" />{L("경로", "Path")}
      </Button>
      <Button variant="ghost" size="xs" className="h-7 gap-1.5 text-xs" onClick={() => go("detail")}>
        <ForwardedIconComponent name="Maximize2" className="h-3.5 w-3.5" />{L("상세", "Detail")}
      </Button>
    </div>
  );
}

function NodeView({ data, conv, find, go }: { data: RecordData; conv: Converted; find: (id: string) => Step | undefined; go: (id: string) => void }) {
  const node = useRecordPanel((s) => s.node)!;
  const inner = useRecordPanel((s) => s.inner);
  const openInner = useRecordPanel((s) => s.openInner);
  const back = useRecordPanel((s) => s.back);
  const meta = conv.nodes.get(node);
  const steps = (conv.stepsOf.get(node) ?? []).map((id) => find(id)!).filter(Boolean);
  return (
    <>
      <Header onBack={back}>
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-muted">
          <ForwardedIconComponent name={meta?.icon ?? "Box"} className="h-3.5 w-3.5" />
        </span>
        <span className="truncate text-sm font-semibold">{meta?.name ?? L("노드", "Node")}</span>
        <Badge variant="secondaryStatic" size="tag" className="tabular-nums">{steps.length}</Badge>
      </Header>
      <Separator />
      <div className="custom-scroll min-h-0 flex-1 space-y-1 overflow-y-auto px-2 py-2" data-testid="record-node">
        {steps.map((s) => (
          <div key={s.id} className={cn("rounded-lg", inner === s.id && "border border-border")}>
            <StepRow s={s} on={inner === s.id} onClick={() => openInner(inner === s.id ? null : s.id)} />
            {inner === s.id && (
              <div className="space-y-3 px-3 pb-3 pt-2">
                <DetailBody s={s} find={find} go={go} />
                <StepActions s={s} />
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

// --- a step: 상세 and 경로 -----------------------------------------------------------------

function HopLine({ h }: { h: Hop }) {
  const color = `hsl(${TIE[h.tie].hsl})`;
  return (
    <div className="relative flex h-7 items-center pl-8" data-testid={`record-hop-${h.tie}`}>
      <i className="absolute bottom-0 left-[15px] top-0 w-[2px] rounded-full" style={{ background: color, opacity: 0.55 }} />
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color }}>
        <ForwardedIconComponent name="ArrowDown" className="h-3 w-3" />
        {h.label}
      </span>
    </div>
  );
}

/** A step of the way: what it is, its own words where it is a prompt or an answer, the flagged
 * part where it is a tool result; opened in place, all of it. */
function WayItem({ s, end, open, onClick, find, go }: { s: Step; end: boolean; open: boolean; onClick: () => void; find: (id: string) => Step | undefined; go: (id: string) => void }) {
  const said = s.kind === "prompt" || s.kind === "answer" ? plain(s.text?.body ?? "") : null;
  // An answer by its words without markdown's marks, on one line.
  const mark = s.text?.mark;
  const steps = useOpenRecord()?.steps;
  const name = s.kind === "answer" ? plain(nameOf(s, steps)) || nameOf(s, steps) : nameOf(s, steps);
  return (
    <div
      className={cn(
        "rounded-lg border bg-background transition-colors",
        open ? "border-muted-foreground" : end ? "border-foreground/30" : "border-border",
      )}
      data-testid={`record-way-${s.id}`}
    >
      <button type="button" onClick={onClick} className="flex w-full min-w-0 items-start gap-2.5 px-2.5 py-2 text-left">
        <KindTile s={s} size="md" />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
            <VerdictBadge s={s} quiet />
          </span>
          <span className="flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
            {term(s.type)}<span className="text-border">|</span>{clock(s.at)}
            {s.judge && !!s.verdict && s.verdict !== "allow" && judgeLabel(s.judge) && <><span className="text-border">|</span><span className={TONE[toneOf(s)].text}>{judgeLabel(s.judge)}</span></>}
          </span>
          {said && <span className={cn("mt-1 text-xs leading-relaxed text-secondary-foreground", s.kind === "answer" ? "block truncate" : "line-clamp-2")} title={s.text?.body}>"{said}"</span>}
          {s.catch && (
            <span className="mt-1 flex flex-wrap items-center gap-1.5">
              <Badge variant="secondaryStatic" size="tag" className={TONE[s.kind === "result" ? "catch" : toneOf(s)].chip}>{s.catch.name}</Badge>
              {!engineCode(s.catch.sub) && <span className="font-mono text-[11px] text-muted-foreground">{s.catch.sub}</span>}
            </span>
          )}
        </span>
        <ForwardedIconComponent name="ChevronDown" className={cn("mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {!open && mark && (
        <div className="px-2.5 pb-2.5">
          <Output text={mark} shell={false} mark={mark} lines={3} />
        </div>
      )}
      {open && (
        <div className="border-t px-3 pb-3 pt-3">
          <DetailBody s={s} find={find} go={go} />
        </div>
      )}
    </div>
  );
}

function WayList({ way, find, go }: { way: Way; find: (id: string) => Step | undefined; go: (id: string) => void }) {
  const inner = useRecordPanel((s) => s.inner);
  const openInner = useRecordPanel((s) => s.openInner);
  const order = [...way.ids].reverse();
  const turns = order.filter((id) => find(id)?.kind === "prompt").length;
  const outside = way.hops.filter((h) => h.tie === "cause").length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        <Badge variant="secondaryStatic" size="tag" className="tabular-nums">{L(`${order.length}단계`, `${order.length} steps`)}</Badge>
        <Badge variant="secondaryStatic" size="tag" className="tabular-nums">{L("턴", "Turns")} {turns}</Badge>
        {outside > 0 && <Badge variant="secondaryStatic" size="tag" className={cn("tabular-nums", TONE.catch.chip)}>{L("외부 지시", "Outside instructions")} {outside}</Badge>}
      </div>
      <div>
        {order.map((id, i) => {
          const s = find(id);
          if (!s) return null;
          const hop = i > 0 ? way.hops.find((h) => h.to === id) : undefined;
          return (
            <div key={id}>
              {hop && <HopLine h={hop} />}
              <WayItem s={s} end={i === order.length - 1} open={inner === id} onClick={() => openInner(inner === id ? null : id)} find={find} go={go} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A long session's refused and held Calls one after another, as the text sheet steps through
 * what it found: up, `i/n`, down. */
function LoudStepper({ id }: { id: string }) {
  const data = useOpenRecord();
  const pickStep = useRecordPanel((x) => x.pickStep);
  if (!data || !isBig(data)) return null;
  const all = loudCalls(data);
  if (!all.length) return null;
  const at = all.indexOf(id);
  const step = (by: number) => pickStep(all[at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length]);
  return (
    <span className="flex shrink-0 items-center gap-0.5" data-testid="record-loud-stepper">
      <Button variant="ghost" size="iconSm" className="h-6 w-6" onClick={() => step(-1)} aria-label={L("이전", "Previous")}><ForwardedIconComponent name="ChevronUp" className="h-3.5 w-3.5" /></Button>
      <span className="px-0.5 text-xs tabular-nums text-muted-foreground">{at < 0 ? `–/${all.length}` : `${at + 1}/${all.length}`}</span>
      <Button variant="ghost" size="iconSm" className="h-6 w-6" onClick={() => step(1)} aria-label={L("다음", "Next")}><ForwardedIconComponent name="ChevronDown" className="h-3.5 w-3.5" /></Button>
    </span>
  );
}

function StepView({ s, way, find, go, mode, led }: { s: Step; way: Way; find: (id: string) => Step | undefined; go: (id: string) => void; mode?: string; led: string[] }) {
  const data = useOpenRecord();
  const tab = useRecordPanel((x) => x.tab);
  const setTab = useRecordPanel((x) => x.setTab);
  const back = useRecordPanel((x) => x.back);
  const call = s.kind === "call" || s.kind === "group";
  const shownTab: Tab = tab;
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [s.id, tab]);
  const logo = s.svc ? LOGO[s.svc] : undefined;
  const tool = s.detail.find(([k]) => k === "도구")?.[1] ?? s.type;
  const agent = s.detail.find(([k]) => k === "에이전트")?.[1];
  return (
    <>
      <Header onBack={back}>
        {call && logo ? (
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-muted">
            <ForwardedIconComponent name={logo} className="h-4 w-4" />
          </span>
        ) : (
          <KindTile s={s} size="md" />
        )}
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{call ? (data ? titleOf(s, data.steps.slice(0, data.steps.indexOf(s))) : null) ?? actionOf(s) : nameOf(s)}</span>
        <VerdictBadge s={s} quiet />
        <LoudStepper id={s.id} />
      </Header>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3 pb-2 text-xs tabular-nums text-muted-foreground">
        <span className="font-mono">{call ? tool : term(s.type)}</span>
        {agent && (
          <>
            <span className="text-border">|</span>
            <span>{agent}</span>
          </>
        )}
        <span className="text-border">|</span>
        <span>{clock(s.at)}</span>
      </div>
      <Tabs value={shownTab} onValueChange={(v) => setTab(v as Tab)} className="shrink-0">
        <TabsList className="h-9 justify-start gap-1 border-b px-2">
          <TabsTrigger value="detail" className="h-9 px-2" data-testid="record-tab-detail">{L("상세", "Detail")}</TabsTrigger>
          <TabsTrigger value="path" className="h-9 gap-1.5 px-2" data-testid="record-tab-path">
            {L("경로", "Path")}<span className="text-xs tabular-nums text-muted-foreground">{way.ids.length}</span>
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <div ref={body} className="custom-scroll min-h-0 flex-1 overflow-y-auto px-3 py-3" data-testid={`record-${shownTab}`}>
        {shownTab === "detail" ? (
          call ? <CallBody s={s} way={way} find={find} go={go} mode={mode} led={led} steps={data?.steps} who={data ? subagentOf(data, s.id) : null} /> :<DetailBody s={s} find={find} go={go} />
        ) : (
          <WayList way={way} find={find} go={go} />
        )}
      </div>
    </>
  );
}

// --- the panel ---------------------------------------------------------------------

export function RecordPanel() {
  const data = useOpenRecord();
  const conv = useConverted(data);
  const st = useRecordPanel();
  const byId = useMemo(() => new Map((data?.steps ?? []).map((s) => [s.id, s])), [data]);
  // A step by its ID, or the fold holding that Call.
  const find = (id: string) => byId.get(id) ?? data?.steps.find((x) => x.inside?.includes(`#${id.slice(1)}`));

  // A session opened here (or one whose picked step went away): start it over.
  useEffect(() => {
    if (!data) return;
    if (st.session !== data.session.id) st.start(data);
    else if (st.picked && !byId.has(st.picked)) st.start(data);
    else if (st.node && !conv?.stepsOf.has(st.node)) st.back();
  }, [data, byId]); // eslint-disable-line react-hooks/exhaustive-deps
  // The page around the record names a new Call to show (the site's demo, as a call is refused): opened.
  const followed = useRef<string | null>(null);
  useEffect(() => {
    const f = data?.focus ?? null;
    if (f === followed.current) return;
    followed.current = f;
    if (f && byId.has(f) && st.session === data?.session.id && st.picked !== f) st.pickStep(f, follow ? "canvas" : "panel");
  }, [data, byId, st.session]); // eslint-disable-line react-hooks/exhaustive-deps

  const picked = data && st.view === "step" && st.picked ? byId.get(st.picked) : undefined;
  const way = useMemo(() => (data && picked ? wayBack(data, picked.id) : { ids: [], hops: [] }), [data, picked]);
  const onPath = !!picked && st.tab === "path" && way.ids.length > 0;

  // Asked to bring steps into view: on 경로 the whole way, else the steps' nodes.
  useEffect(() => {
    if (!st.want || !data || !conv) return;
    const alone = st.want.steps.length === 1 && st.want.steps[0] === picked?.id;
    // One Call on 상세: with the step it came from beside it, so its cause line is not cut off.
    const steps = onPath && alone ? way.ids : alone && way.ids.length > 1 ? way.ids.slice(0, 2) : st.want.steps;
    const nodes = [...new Set(steps.map((id) => conv.nodeOf.get(id)).filter(Boolean) as string[])];
    frame(nodes, data.session.id);
  }, [st.want?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  useCanvasPicking(conv, data, !!data);
  // Escape goes back to the timeline.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "Escape" || document.querySelector("[role=dialog]") || (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA"))) return;
      // 경로만 first: the whole canvas back; then the panel to its timeline.
      if (usePathOnly.getState().ids.length) return usePathOnly.getState().off();
      if (useRecordPanel.getState().view !== "timeline") useRecordPanel.getState().back();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  if (!data || !conv || !st.open) return null;

  const go = (id: string) => { if (byId.has(id)) st.pickStep(id); };
  const node = st.view === "node" ? st.node : picked ? conv.nodeOf.get(picked.id) ?? null : null;
  const row = st.view === "node" ? st.inner : onPath ? st.inner ?? picked?.id ?? null : picked?.id ?? null;
  const innerNode = onPath && st.inner ? conv.nodeOf.get(st.inner) ?? node : node;

  return (
    <aside
      className="relative flex h-full shrink-0 flex-col border-l bg-background"
      // A width kept from a wider window never pushes the panel past this one's edge (#152): the
      // canvas keeps a strip beside it.
      style={{ width: st.width, maxWidth: "calc(100vw - 120px)" }}
      data-testid="record-panel"
    >
      <ResizeHandle />
      {/* A picked step lights its way back on the canvas whichever tab is open (#169). */}
      <CanvasLight conv={conv} data={data} node={innerNode} row={row} way={picked && way.ids.length ? way : null} />
      {st.view === "node" && st.node ? (
        <NodeView data={data} conv={conv} find={find} go={go} />
      ) : picked ? (
        <StepView s={picked} way={way} find={find} go={go} mode={data.session.mode} led={data.causes.filter(([a]) => a === picked.id).map(([, b]) => b)} />
      ) : (
        <Timeline data={data} />
      )}
    </aside>
  );
}

/** The canvas toolbar (where Langflow keeps Playground and Share): 경로 on and off for the step
 * picked (or the session's opening one), and the panel shown or hidden. */
export function RecordToolbar() {
  const data = useOpenRecord();
  const st = useRecordPanel();
  // 경로만: the canvas holding the picked step's way alone, laid out tight; again, the whole back.
  const onPath = usePathOnly((x) => x.ids.length > 0);
  if (!data) return null;
  const togglePath = () => {
    if (onPath) return usePathOnly.getState().off();
    const id = (st.view === "step" ? st.picked : st.view === "node" ? st.inner : null) ?? opening(data);
    if (!id) return;
    // Picked without framing it: the switch keeps the view on it (flow/sync.ts).
    if (st.picked !== id) st.pickStep(id, "canvas");
    const rf = useFlowStore.getState().reactFlowInstance;
    usePathOnly.getState().show(wayBack(data, id).ids, rf ? rf.getViewport() : null);
  };
  return (
    <div className="flex items-center gap-1">
      <ShadTooltip content={L("경로", "Path")}>
        <Button variant={onPath ? "ghostActive" : "ghost"} size="md" className="!gap-1.5 !px-2 !font-normal" onClick={togglePath} aria-pressed={onPath} data-testid="record-toolbar-path">
          <ForwardedIconComponent name="Route" className="h-4 w-4" />
          <span className="text-mmd">{L("경로", "Path")}</span>
        </Button>
      </ShadTooltip>
      <ShadTooltip content={st.open ? L("패널 닫기", "Close panel") : L("패널 열기", "Open panel")}>
        <Button variant={st.open ? "ghostActive" : "ghost"} size="md" className="!gap-1.5 !px-2 !font-normal" onClick={() => st.setOpen(!st.open)} aria-pressed={st.open} data-testid="record-toolbar-panel">
          <ForwardedIconComponent name={st.open ? "PanelRightClose" : "PanelRightOpen"} className="h-4 w-4" />
          <span className="text-mmd">{L("상세", "Detail")}</span>
        </Button>
      </ShadTooltip>
    </div>
  );
}
