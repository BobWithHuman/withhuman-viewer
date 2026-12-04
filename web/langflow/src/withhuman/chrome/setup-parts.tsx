// The setup drawn as the record draws a session, shared by Settings (SetupCanvas) and the first
// launch (onboard/Onboard): Langflow's own nodes (GenericNode with the record's `withhuman.body`
// rows and top-right word) wired Mac -> agent -> engine -> Jev on a canvas, a node pressed opening
// its controls in the panel on the right; and that panel's parts.

import { L } from "../i18n/lang";
import { Background, BaseEdge, type Edge, type EdgeProps, getBezierPath, type Node, ReactFlow, ReactFlowProvider, useReactFlow, useUpdateNodeInternals } from "@xyflow/react";
import { type ReactNode, useEffect, useMemo } from "react";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { Badge } from "@/components/ui/badge";
import { nodeTypes } from "@/pages/FlowPage/consts";
import { cn } from "@/utils/utils";
import { edge, output, sceneNode, tieField } from "../flow/convert";
import { type Mode, MODES } from "./mode";
import { Spin } from "./settings-parts";

const KIND = "WithhumanSetup";
const EVENTS = "Message";
/** Columns and rows of the picture. */
export const X = 320;
export const GAP = 200;

export type Off = { label: string; tone: "deny" | "review" | "caution" };
export type Row = { k: string; v: string };

/** One node: a way in (unless it is the first), one way out (unless the last), its rows, a word top right. */
export function node(id: string, name: string, icon: string, x: number, y: number, rows: Row[], into: string | null, out: string | null, off?: Off) {
  const tmpl: Record<string, unknown> = {};
  const order: string[] = [];
  if (into) {
    tmpl.into = tieField("into", into, EVENTS);
    order.push("into");
  }
  const n = sceneNode(id, KIND, name, icon, x, y, tmpl, order, out ? [output("out", out, EVENTS, true)] : []);
  n.data.withhuman = { body: { rows }, reason: off ? { ...off, p: 0 } : undefined };
  n.draggable = false;
  n.connectable = false;
  return n as Node;
}
export function wire(from: string, to: string, on: boolean) {
  const e = edge({ node: from, name: "out", type: EVENTS, dataType: KIND }, { node: to, field: "into", type: EVENTS }) as Edge;
  e.data = { ...(e.data ?? {}), on };
  return e;
}

/** Langflow's edge reads its ends from the main canvas' store; here React Flow's, drawn by state. */
function Wire({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps) {
  const [path] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  const on = !!(data as { on?: boolean } | undefined)?.on;
  return (
    <BaseEdge
      path={path}
      style={on ? { stroke: "hsl(var(--foreground))", strokeWidth: 1.5, opacity: 0.7 } : { stroke: "hsl(var(--muted-foreground))", strokeWidth: 1, strokeDasharray: "5 5", opacity: 0.5 }}
    />
  );
}
const edgeTypes = { default: Wire };

/** Once the nodes have their rows: handles measured again, then the whole picture fitted. */
function Settle({ ids }: { ids: string }) {
  const rf = useReactFlow();
  const update = useUpdateNodeInternals();
  useEffect(() => {
    const a = window.setTimeout(() => update(ids.split(",")), 200);
    const b = window.setTimeout(() => void rf.fitView({ padding: 0.08, maxZoom: 1 }), 320);
    const fit = () => void rf.fitView({ padding: 0.08, maxZoom: 1 });
    window.addEventListener("resize", fit);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
      window.removeEventListener("resize", fit);
    };
  }, [ids, rf, update]);
  return null;
}

/** The canvas and its panel: `dim` nodes faded, `pick` outlined, `over` floating top left. */
export function Board({ nodes, edges, dim, pick, onPick, over, panel, testid }: {
  nodes: Node[]; edges: Edge[]; dim: string[]; pick: string; onPick: (id: string) => void; over: ReactNode; panel: ReactNode; testid: string;
}) {
  const css = useMemo(() => {
    const sel = (id: string) => `[data-setup-canvas] .react-flow__node[data-id=${JSON.stringify(id)}]`;
    return [
      `[data-setup-canvas] .generic-node-div { width: 16rem; }`,
      `[data-setup-canvas] .react-flow__node { cursor: pointer; transition: opacity .25s; }`,
      ...dim.map((id) => `${sel(id)} { opacity: .45; }`),
      `${sel(pick)} .generic-node-div { border-color: hsl(var(--muted-foreground)) !important; box-shadow: 0 0 0 0.75px hsl(var(--muted-foreground)), 0 6px 16px -6px hsl(var(--foreground) / 0.25) !important; }`,
      `[data-setup-canvas] .react-flow__edge path { transition: stroke .25s, opacity .25s; }`,
    ].join("\n");
  }, [dim, pick]);
  return (
    <div className="flex h-full w-full overflow-hidden" data-testid={testid}>
      <div className="relative min-w-0 flex-1 bg-canvas" data-setup-canvas="">
        <style>{css}</style>
        <div className="absolute left-3 top-3 z-10">{over}</div>
        {nodes.length ? (
          <ReactFlowProvider>
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={false}
              deleteKeyCode={[]}
              minZoom={0.3}
              maxZoom={1.5}
              onNodeClick={(_, n) => onPick(n.id)}
              proOptions={{ hideAttribution: true }}
              className="theme-attribution"
            >
              <Settle ids={nodes.map((n) => n.id).join(",")} />
              <Background id="setup-bg" size={2} gap={20} />
            </ReactFlow>
          </ReactFlowProvider>
        ) : (
          <div className="flex h-full items-center justify-center"><Spin /></div>
        )}
      </div>
      <aside className="flex h-full w-[340px] shrink-0 flex-col border-l bg-background" data-testid={`${testid}-panel`}>
        {panel}
      </aside>
    </div>
  );
}

// --- the panel --------------------------------------------------------------------------------

export function Head({ icon, name, chip }: { icon: ReactNode; name: string; chip?: ReactNode }) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 px-3">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-muted">
        {typeof icon === "string" ? <ForwardedIconComponent name={icon} className="h-3.5 w-3.5" /> : icon}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</span>
      {chip}
    </div>
  );
}
export function Part({ label, right, children }: { label: string; right?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 px-3 py-3">
      <div className="flex min-h-7 items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <span className="ml-auto flex items-center gap-1.5">{right}</span>
      </div>
      {children}
    </div>
  );
}
export function Line({ k, v, mono }: { k: string; v: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{k}</span>
      <span className={cn("min-w-0 truncate text-right", mono && "font-mono text-xs")}>{v}</span>
    </div>
  );
}
export const On = ({ on, yes, no }: { on: boolean; yes: string; no: string }) => (
  <Badge variant={on ? "successStatic" : "secondaryStatic"} size="tag">{on ? yes : no}</Badge>
);
/** A part's state as the engine panel shows it: a dot and 켜짐 / 멈춤 (or 대기 before it starts). */
export function PartState({ up, idle }: { up: boolean; idle?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", up || idle ? "text-muted-foreground" : "text-destructive")}>
      <i className={cn("h-1.5 w-1.5 rounded-full", up ? "bg-accent-emerald-foreground" : idle ? "bg-muted-foreground/40" : "bg-destructive")} />
      {up ? L("켜짐", "On") : idle ? L("대기", "Waiting") : L("멈춤", "Stopped")}
    </span>
  );
}
/** 막기 / 지켜보기 / 기록만 as three pressed-in tabs. */
export function ModeTabs({ value, onChange, disabled }: { value: Mode; onChange: (m: Mode) => void; disabled?: boolean }) {
  return (
    <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label={L("동작", "Mode")}>
      {MODES.map((m) => (
        <button
          key={m.value}
          type="button"
          role="radio"
          aria-checked={m.value === value}
          disabled={disabled}
          title={m.sub}
          onClick={() => onChange(m.value)}
          className={cn("rounded-md px-2 py-1.5 text-xs transition-colors", m.value === value ? "bg-background font-semibold text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
export const PART: Record<string, string> = { get PostgreSQL() { return L("기록 저장소", "Record store"); }, get Decision() { return L("판정", "Verdict"); }, get Generator() { return L("원인 추적", "Cause tracing"); }, get Collector() { return L("수집", "Collector"); } };
