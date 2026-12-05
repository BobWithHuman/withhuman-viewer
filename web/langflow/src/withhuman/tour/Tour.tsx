// The first session's tour: five coach marks in Langflow's popover (its PopoverContent, with
// Radix's arrow) anchored on the real page, each lighting its target: a tool call node, the red
// line from a tool result to the Call it told (or the 경로 button), the record panel's verdict and
// gauge, the session list, the engine menu. Each mark: an icon, a short label, chips, the step
// count, back / next arrows, 다음 and 건너뛰기 (Escape skips too). It waits for a session's canvas
// with its nodes (the try session may still be coming) and for the onboarding to be gone.

import { L } from "../i18n/lang";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { type ReactNode, useEffect, useState } from "react";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import useFlowStore from "@/stores/flowStore";
import { cn } from "@/utils/utils";
import { current, TRIAL, useWithHuman } from "../bridge";
import { useRecordPanel } from "../detail/store";
import { fieldKey } from "../flow/convert";
import { router } from "../router";
import { startTour, trialOpen, useTour } from "./store";

type Side = "top" | "right" | "bottom" | "left";
type Mark = {
  id: string;
  icon: string;
  label: string;
  chips: ReactNode;
  side: Side;
  align?: "start" | "center" | "end";
  /** Makes the target show (a button pressed, the canvas framed) before it is looked for. */
  prepare?: () => void;
  /** Undoes what `prepare` put on the page. */
  leave?: () => void;
  find: () => Element | null;
};

const $ = (sel: string) => document.querySelector(sel);
const visible = (el: Element | null) => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 2 && r.height > 2 && r.right > 0 && r.left < window.innerWidth ? el : null;
};

/** Frames these nodes on the canvas (Langflow's React Flow instance), not closer than 1:1. */
const frame = (ids: string[]) =>
  useFlowStore.getState().reactFlowInstance?.fitView({ nodes: ids.map((id) => ({ id })), duration: 350, maxZoom: 1, padding: 0.5 });

/** The node holding the last refused Call, else the first tool call node. */
function refusedNodeEl() {
  const steps = current().record?.steps ?? [];
  const refused = [...steps].reverse().find((s) => s.verdict === "deny" || s.verdict === "rejected");
  const row = refused ? $(`.react-flow__node [data-withhuman-field="${fieldKey(refused.id)}"]`) : null;
  return (row?.closest(".react-flow__node") as HTMLElement | null) ?? (document.querySelector(".react-flow__node-genericNode") as HTMLElement | null);
}

/** An edge from a paragraph of a tool result into a step it told (flow/convert.ts: its source is a
 * `para_` output), into a refused Call first. */
function causeEdge() {
  const steps = current().record?.steps ?? [];
  const refused = new Set(steps.filter((s) => s.verdict === "deny" || s.verdict === "rejected").map((s) => fieldKey(s.id)));
  const told = useFlowStore
    .getState()
    .edges.filter((e) => String((e.data as any)?.sourceHandle?.name ?? "").startsWith("para_"))
    .sort((a, b) => Number(refused.has((b.data as any)?.targetHandle?.fieldName)) - Number(refused.has((a.data as any)?.targetHandle?.fieldName)));
  for (const e of told) {
    const el = document.querySelector<SVGGElement>(`.react-flow__edge[data-id="${CSS.escape(e.id)}"]`);
    if (el) return { el, id: e.id, target: e.target };
  }
  return null;
}

/** While the cause mark is up: its edge red, dashed and moving, its two nodes not dimmed. */
const CAUSE_STYLE = "withhuman-tour-cause";
function markCause(on: boolean) {
  document.getElementById(CAUSE_STYLE)?.remove();
  const c = on ? causeEdge() : null;
  if (!c) return;
  const source = useFlowStore.getState().edges.find((e) => e.id === c.id)?.source;
  const q = (v: string) => JSON.stringify(v);
  const style = document.createElement("style");
  style.id = CAUSE_STYLE;
  style.textContent = [
    "@keyframes withhuman-tour-flow { to { stroke-dashoffset: -20; } }",
    `.react-flow__edge[data-id=${q(c.id)}] { opacity: 1 !important; }`,
    `.react-flow__edge[data-id=${q(c.id)}] .react-flow__edge-path { stroke: hsl(var(--destructive)) !important; stroke-width: 3px !important; stroke-dasharray: 8 6; animation: withhuman-tour-flow .8s linear infinite; }`,
    ...[c.target, source].filter(Boolean).map((n) => `.react-flow__node[data-id=${q(n!)}] { opacity: 1 !important; }`),
  ].join("\n");
  document.head.appendChild(style);
  frame([c.target, source].filter(Boolean) as string[]);
}

const Chip = ({ children, tone }: { children: ReactNode; tone?: "err" }) => (
  <span
    className={cn(
      "inline-flex h-[20px] items-center gap-1 rounded px-1.5 text-[11px] font-medium",
      tone === "err" ? "bg-error-background text-error-foreground" : "bg-muted text-muted-foreground",
    )}
  >
    {children}
  </span>
);
const Ico = ({ name }: { name: string }) => <ForwardedIconComponent name={name} className="h-3 w-3" />;

const MARKS: Mark[] = [
  {
    id: "node",
    icon: "Wrench",
    get label() { return L("도구 호출 노드", "Tool call node"); },
    side: "right",
    get chips() { return (
      <>
        <Chip>
          <Ico name="MousePointerClick" />
          {L("상세", "Detail")}
        </Chip>
        <Chip tone="err">{L("차단", "Blocked")}</Chip>
      </>
    ); },
    prepare: () => {
      const id = refusedNodeEl()?.dataset.id;
      if (id) frame([id]);
    },
    find: () => visible(refusedNodeEl()),
  },
  {
    id: "cause",
    icon: "Route",
    get label() { return L("외부 지시 선", "Outside-instruction line"); },
    side: "bottom",
    get chips() { return (
      <>
        <Chip>
          <svg width="22" height="6" aria-hidden="true">
            <path d="M1 3 H21" stroke="hsl(var(--destructive))" strokeWidth="2" strokeDasharray="4 3" />
          </svg>
          {L("결과 → 호출", "Result → call")}
        </Chip>
        <Chip>
          <Ico name="Route" />
          {L("경로", "Path")}
        </Chip>
      </>
    ); },
    prepare: () => markCause(true),
    leave: () => markCause(false),
    find: () => visible(causeEdge()?.el ?? null) ?? visible($('[data-testid="record-toolbar-path"]')),
  },
  {
    id: "panel",
    icon: "Gauge",
    get label() { return L("판정 · 점수", "Verdict · score"); },
    side: "left",
    get chips() { return (
      <>
        <Chip tone="err">{L("차단", "Blocked")}</Chip>
        <Chip>
          <Ico name="Gauge" />
          {L("게이지", "Gauge")}
        </Chip>
        <Chip>
          <Ico name="Route" />
          {L("경로", "Path")}
        </Chip>
      </>
    ); },
    prepare: () => {
      if (!$('[data-testid="record-panel"]')) ($('[data-testid="record-toolbar-panel"]') as HTMLButtonElement | null)?.click();
      // 상세: the verdict, the deciding rule and the score on its gauge.
      const panel = useRecordPanel.getState();
      if (panel.view === "step") panel.setTab("detail");
    },
    find: () => visible($('[data-testid="record-panel"]')) ?? visible($('[data-testid="record-toolbar-panel"]')),
  },
  {
    id: "sessions",
    icon: "PanelLeft",
    get label() { return L("세션 목록", "Session list"); },
    side: "right",
    // The list closed (as a session opens it): opened, so the mark has it to point at.
    prepare: () => {
      if (visible($('[data-sidebar="sidebar"]')) || visible($('[data-testid="shad-sidebar"]'))) return;
      // The canvas's own button for it (top left), Langflow's components toggle.
      ($('button[data-testid="components"]') as HTMLButtonElement | null)?.click();
    },
    get chips() { return (
      <>
        <Chip>
          <kbd className="font-mono">/</kbd>
          {L("검색", "Search")}
        </Chip>
        <Chip tone="err">{L("차단", "Blocked")} N</Chip>
      </>
    ); },
    find: () => visible($('[data-sidebar="sidebar"]')) ?? visible($('[data-testid="shad-sidebar"]')),
  },
  {
    id: "engine",
    icon: "Server",
    get label() { return L("엔진 · 훅", "Engine · hooks"); },
    side: "bottom",
    align: "end",
    get chips() { return (
      <>
        <Chip>
          <Ico name="Webhook" />{L("훅", "Hooks")}
        </Chip>
        <Chip>
          <Ico name="Compass" />
          {L("둘러보기", "Tour")}
        </Chip>
      </>
    ); },
    find: () => visible($("#user_menu_button")),
  },
];

const PAD = 6;

/** A session's canvas with its nodes, and no onboarding over it. */
const ready = () =>
  (router()?.state.location.pathname ?? "").startsWith("/flow/") &&
  !!document.querySelector(".react-flow__node") &&
  !document.querySelector('[data-testid="onboard"]');

export function Tour() {
  const { waiting, active, step, begin, go, end } = useTour();
  const [rect, setRect] = useState<DOMRect | null>(null);
  // The target at rest: while the canvas pans or frames it, the spot and its popover wait, so
  // they never trail behind a moving target.
  const [still, setStill] = useState(false);

  // The first launch's setup just ended (the app says when): the tour again, once for it,
  // whatever an earlier install of the app left of the tour in this web view's storage.
  const ended = useWithHuman().record?.shell?.setup_ended ?? 0;
  useEffect(() => {
    if (!ended) return;
    let seen = 0;
    try {
      seen = Number(window.localStorage.getItem("withhuman.tour.setup") ?? 0);
    } catch {
      // No storage: played once per setup all the same.
    }
    if (ended <= seen) return;
    try {
      window.localStorage.setItem("withhuman.tour.setup", String(ended));
    } catch {
      // As above.
    }
    startTour();
  }, [ended]);

  // Wanted: wait for the canvas (and a moment for Langflow's fit and the panel's framing).
  useEffect(() => {
    if (!waiting || active) return;
    let seen = 0;
    const t = window.setInterval(() => {
      seen = ready() ? seen + 1 : 0;
      if (seen >= 3) begin();
    }, 400);
    // Asked from the menu while not on a session's canvas (or on a trial session's that is gone
    // from the lists): the open session's, else the latest one listed.
    const r = router();
    const rec = current().record;
    const listed = rec?.shell?.sessions ?? [];
    const open = rec?.shell?.current || rec?.session.id;
    const id = open && listed.some((x) => x.id === open) ? open : [...listed].sort((a, b) => b.at - a.at)[0]?.id;
    const path = r?.state.location.pathname ?? "";
    const onListed = path.startsWith("/flow/") && listed.some((x) => path === `/flow/${x.id}`);
    if (r && id && !onListed) void r.navigate(`/flow/${id}`);
    return () => window.clearInterval(t);
  }, [waiting, active, begin]);

  // The tour over, a trial session left the lists: off its canvas too.
  useEffect(() => {
    if (waiting || active || trialOpen()) return;
    const r = router();
    const path = r?.state.location.pathname ?? "";
    if (!r || !path.startsWith(`/flow/${TRIAL}`)) return;
    const latest = [...(current().record?.shell?.sessions ?? [])].sort((a, b) => b.at - a.at)[0]?.id;
    void r.navigate(latest ? `/flow/${latest}` : "/all");
  }, [waiting, active]);

  // Follow the mark's target (it moves with pans, the panel's width, the window).
  const mark = MARKS[step];
  useEffect(() => {
    if (!active) return;
    mark.prepare?.();
    let raf = 0;
    let last = "";
    let missing = 0;
    let moved = performance.now();
    setStill(false);
    const tick = () => {
      const el = mark.find();
      const r = el?.getBoundingClientRect() ?? null;
      const sig = r ? `${r.x | 0},${r.y | 0},${r.width | 0},${r.height | 0}` : "";
      const now = performance.now();
      if (sig !== last) {
        last = sig;
        moved = now;
        setRect(r);
        setStill(false);
      } else if (now - moved > 120) {
        setStill(true);
      }
      // A target that never shows (no sidebar, no panel): its mark is passed over.
      if (!r && ++missing > 90) {
        if (step < MARKS.length - 1) go(step + 1);
        else end();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    // After the prepare's click has rendered.
    const t = window.setTimeout(() => (raf = requestAnimationFrame(tick)), 160);
    return () => {
      window.clearTimeout(t);
      cancelAnimationFrame(raf);
      mark.leave?.();
    };
  }, [active, step]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") end();
      else if (e.key === "ArrowRight") step < MARKS.length - 1 ? go(step + 1) : end();
      else if (e.key === "ArrowLeft" && step > 0) go(step - 1);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [active, step, go, end]);

  if (!active || !rect) return null;
  if (!still) return <div className="pointer-events-none fixed inset-0 z-[58] bg-black/[0.38]" data-testid="tour-dim" />;
  const box = { left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 };
  const anchor = { current: { getBoundingClientRect: () => new DOMRect(box.left, box.top, box.width, box.height) } };
  const last = step === MARKS.length - 1;

  return (
    <>
      <div
        className="pointer-events-none fixed z-[58] rounded-lg"
        style={{ ...box, boxShadow: "0 0 0 2px hsl(var(--ring)), 0 0 0 9999px rgb(0 0 0 / 0.38)" }}
        data-testid="tour-spot"
      />
      <Popover open modal={false}>
        <PopoverAnchor virtualRef={anchor as never} />
        <PopoverContent
          side={mark.side}
          align={mark.align ?? "center"}
          sideOffset={10}
          collisionPadding={12}
          className="z-[59] w-[264px] p-0"
          onOpenAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={() => end()}
          data-testid={`tour-${mark.id}`}
        >
          <div className="flex items-center gap-2.5 px-3 pb-2 pt-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted">
              <ForwardedIconComponent name={mark.icon} className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{mark.label}</span>
            <span className="text-xs tabular-nums text-muted-foreground">
              {step + 1}/{MARKS.length}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 px-3 pb-3 pl-[50px]">{mark.chips}</div>
          <div className="flex items-center gap-1 border-t px-2 py-2">
            <Button variant="ghost" size="xs" className="h-7 text-muted-foreground" onClick={end} data-testid="tour-skip">
              {L("건너뛰기", "Skip")}
            </Button>
            <div className="ml-auto flex items-center gap-1">
              <Button variant="ghost" size="iconMd" className="h-7 w-7" disabled={step === 0} onClick={() => go(step - 1)} aria-label={L("이전", "Back")} data-testid="tour-prev">
                <ForwardedIconComponent name="ChevronLeft" className="h-4 w-4" />
              </Button>
              <Button size="xs" className="h-7" onClick={() => (last ? end() : go(step + 1))} data-testid="tour-next">
                {last ? L("완료", "Done") : L("다음", "Next")}
                {!last && <ForwardedIconComponent name="ChevronRight" className="h-3.5 w-3.5" />}
              </Button>
            </div>
          </div>
          <PopoverPrimitive.Arrow width={14} height={7} className="fill-popover [filter:drop-shadow(0_1px_0_hsl(var(--border)))]" />
        </PopoverContent>
      </Popover>
    </>
  );
}
