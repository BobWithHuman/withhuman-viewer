// The record panel's hold on Langflow's canvas, without touching its flow store (setting nodes
// there would count as an unsaved change):
// - `CanvasLight`: one <style> element. The node holding the picked step is outlined as Langflow
//   outlines a selected node, the step's field row is marked; the way back to it stands out (its
//   edges solid, wide and deep blue on a halo, its nodes outlined) while the rest stays as drawn. Removing the element restores the canvas.
// - `useCanvasPicking`: a click on a step's field row (`data-withhuman-field`, set by Langflow's
//   NodeInputField) picks that step; a click elsewhere on a node shows that node's steps.
// - `frame`: brings nodes into view once React Flow has measured them.

import { useEffect, useMemo } from "react";
import useFlowStore from "@/stores/flowStore";
import useFlowsManagerStore from "@/stores/flowsManagerStore";
import { WAY_BLUE, WAY_MARK, fieldKey, toFlow } from "../flow/convert";
import type { RecordData, Step } from "../types";
import { TONE, type Way, flagged, refused, toneOf } from "./model";
import { useRecordPanel } from "./store";
import { useTurn } from "../flow/turns";

export type Converted = {
  /** Step id -> canvas node id. */
  nodeOf: Map<string, string>;
  /** Canvas node id -> its steps, in order. */
  stepsOf: Map<string, string[]>;
  /** Canvas node id -> its name and icon, as the node shows them. */
  nodes: Map<string, { name: string; icon: string }>;
  edges: { id: string; source: string; target: string }[];
  /** Field name -> step id. */
  byField: Map<string, string>;
};

/** The session as the canvas draws it (the same conversion the mock backend serves). */
export function useConverted(rec: RecordData | null): Converted | null {
  // A long session is drawn a turn at a time: another turn, another canvas.
  const turn = useTurn((s) => s.turn);
  return useMemo(() => {
    if (!rec) return null;
    const { flow, nodeOf } = toFlow(rec, {});
    const stepsOf = new Map<string, string[]>();
    for (const s of rec.steps) {
      const n = nodeOf.get(s.id);
      if (n) stepsOf.set(n, [...(stepsOf.get(n) ?? []), s.id]);
    }
    const nodes = new Map<string, { name: string; icon: string }>(
      flow.data.nodes.map((n: any) => [n.id, { name: n.data.node.display_name, icon: n.data.node.icon }]),
    );
    const edges = flow.data.edges.map((e: any) => ({ id: e.id, source: e.source, target: e.target }));
    const byField = new Map(rec.steps.map((s) => [fieldKey(s.id), s.id]));
    return { nodeOf, stepsOf, nodes, edges, byField };
  }, [rec, turn]);
}

/** The step a node's list opens on: its latest refused Call, else its first flagged step. */
export function nodeOpening(steps: Step[]) {
  return [...steps].reverse().find(refused)?.id ?? steps.find(flagged)?.id ?? null;
}

const P = "#react-flow-id";
const q = (v: string) => JSON.stringify(v);
// Above the canvas sheet's own node rules (a small node's doubled class), so the ring and outline show.
const nodeSel = (id: string) => `${P} .react-flow__node.react-flow__node.react-flow__node[data-id=${q(id)}]`;
const rowSel = (step: string) => `[data-withhuman-field=${q(fieldKey(step))}]`;

/** The rules for what is picked and, on 경로, the way. */
function rules(conv: Converted, byId: Map<string, Step>, node: string | null, row: string | null, way: Way | null) {
  const out: string[] = [];
  const r = row ? byId.get(row) : undefined;
  if (node) {
    // The ring hugs the node in its own verdict's colour (a stopped node's red border thickens
    // instead of showing inside a second, black one); a quiet node's ring is the foreground.
    const tone = r ? toneOf(r) : "quiet";
    const ring = tone === "quiet" ? "hsl(var(--foreground))" : `hsl(${TONE[tone].hsl})`;
    out.push(
      `${nodeSel(node)} .generic-node-div { border-color: ${ring} !important; box-shadow: 0 0 0 3px ${ring}, 0 16px 32px -12px hsl(var(--foreground) / 0.45) !important; }`,
    );
  }
  // The picked step's row is marked only in a node that holds more than one step.
  const shared = (n: string) => [...conv.nodeOf.values()].filter((v) => v === n).length > 1;
  if (r && conv.nodeOf.get(r.id) && shared(conv.nodeOf.get(r.id)!)) {
    const tone = toneOf(r);
    const bar = tone === "quiet" ? "hsl(var(--foreground))" : `hsl(${TONE[tone].hsl})`;
    out.push(`${nodeSel(conv.nodeOf.get(r.id)!)} ${rowSel(r.id)} { background-color: hsl(var(--muted)); box-shadow: inset 3px 0 0 ${bar}; }`);
  }
  // The way stands out; the rest stays as it is: its edges as below, its nodes outlined in the
  // same blue (the picked one keeps its ring).
  if (way && way.ids.length) {
    const lit = new Set(way.ids.map((id) => conv.nodeOf.get(id)).filter(Boolean) as string[]);
    // The way's nodes in turn (a step with no node of its own, an answer, is passed over), each
    // pair's edge lit.
    const chain = way.ids.map((id) => conv.nodeOf.get(id)).filter((n, i, all): n is string => !!n && n !== all[i - 1]);
    const edges = new Set<string>();
    let into: string | null = null;
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i], b = chain[i - 1];
      const e = conv.edges.find((x) => x.source === a && x.target === b);
      if (e) edges.add(e.id);
      if (e && i === 1) into = e.id;
    }
    // Solid, deep blue and wide whatever the zoom (a non-scaling stroke: about 4 screen px), on a
    // soft halo (React Flow's own wide hit path under it, made visible), raised above the other
    // edges (each edge is its own <svg>); the line into the picked node ends in an arrowhead
    // unless it already ends in a verdict's mark.
    for (const id of edges) {
      const e = `${P} .react-flow__edge.react-flow__edge.react-flow__edge[data-id=${q(id)}]`;
      out.push(
        `${e} .react-flow__edge-path { stroke: ${WAY_BLUE} !important; stroke-width: 4px !important; stroke-dasharray: none !important; animation: none !important; vector-effect: non-scaling-stroke; }`,
        `${e} .react-flow__edge-path + .react-flow__edge-interaction { stroke: ${WAY_BLUE} !important; stroke-opacity: 0.2 !important; stroke-width: 11px !important; vector-effect: non-scaling-stroke; }`,
        `${P} svg:has(> .react-flow__edge[data-id=${q(id)}]) { z-index: 1001 !important; }`,
      );
    }
    if (into) out.push(`${P} .react-flow__edge[data-id=${q(into)}] .react-flow__edge-path:not([marker-end]) { marker-end: url(#${WAY_MARK}); }`);
    for (const n of lit) if (n !== node) out.push(`${nodeSel(n)} .generic-node-div { box-shadow: 0 0 0 2px ${WAY_BLUE} !important; }`);
  }
  return out.join("\n");
}

/** The picked node and row and, on 경로, the way, drawn on the canvas while mounted. */
export function CanvasLight({ conv, data, node, row, way }: { conv: Converted; data: RecordData; node: string | null; row: string | null; way: Way | null }) {
  const byId = useMemo(() => new Map(data.steps.map((s) => [s.id, s])), [data]);
  const css = useMemo(() => rules(conv, byId, node, row, way), [conv, byId, node, row, way]);
  useEffect(() => {
    const el = document.createElement("style");
    el.dataset.withhuman = "record-panel";
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
  useEffect(() => {
    const el = document.head.querySelector<HTMLStyleElement>('style[data-withhuman="record-panel"]');
    if (el) el.textContent = css;
  }, [css]);
  return null;
}

/** What a session's canvas always has, panel open or not: React Flow gives the nodes of a locked
 * flow no pointer events (an inline style: nothing selectable or draggable), so they are given
 * them back; rows
 * and nodes show they can be pressed. */
const BASE = [
  `${P} .react-flow__node-genericNode { pointer-events: all !important; cursor: pointer; }`,
  `${P} [data-withhuman-field^="step_"] { cursor: pointer; transition: background-color 120ms ease; }`,
  `${P} [data-withhuman-field^="step_"]:hover { background-color: hsl(var(--muted) / 0.6); }`,
].join("\n");

/** Clicks on the canvas pick: a step's row picks the step, the rest of a node shows its steps. A
 * press that moved (a pan) picks nothing. */
export function useCanvasPicking(conv: Converted | null, data: RecordData | null, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const el = document.createElement("style");
    el.dataset.withhuman = "record-canvas";
    el.textContent = BASE;
    document.head.appendChild(el);
    return () => el.remove();
  }, [on]);
  useEffect(() => {
    if (!on || !conv || !data) return;
    const byId = new Map(data.steps.map((s) => [s.id, s]));
    let down: { x: number; y: number } | null = null;
    const press = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const click = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t?.closest(P)) return;
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      const nodeEl = t.closest<HTMLElement>(".react-flow__node");
      const node = nodeEl?.dataset.id;
      if (!node || !conv.stepsOf.has(node)) return;
      const field = t.closest<HTMLElement>("[data-withhuman-field]")?.dataset.withhumanField;
      const step = field ? conv.byField.get(field) : undefined;
      const panel = useRecordPanel.getState();
      if (step) {
        if (panel.view === "node" && panel.node === node) panel.openInner(step, "canvas");
        else panel.pickStep(step, "canvas");
        return;
      }
      const steps = (conv.stepsOf.get(node) ?? []).map((id) => byId.get(id)!).filter(Boolean);
      // A node of one step (every node but a Call with its result) opens that step itself.
      const own = steps.filter((s) => s.kind !== "result");
      if (own.length === 1) return panel.pickStep(own[0].id, "canvas");
      panel.pickNode(node, nodeOpening(steps));
    };
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("click", click);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("click", click);
    };
  }, [conv, data, on]);
}

/** Brings nodes into view, once React Flow has handed Langflow its instance and measured them. */
export function frame(nodes: string[], flowId: string, tries = 40) {
  if (!nodes.length || useFlowsManagerStore.getState().currentFlowId !== flowId) return;
  const rf = useFlowStore.getState().reactFlowInstance;
  if (rf && nodes.every((n) => rf.getNode(n)?.measured?.width)) {
    void rf.fitView({
      nodes: nodes.map((id) => ({ id })),
      // Not below a zoom the rows read at: a long way is centred, its ends past the edges.
      maxZoom: 1,
      minZoom: 0.85,
      padding: nodes.length > 1 ? 0.12 : 0.35,
      duration: 400,
    });
    return;
  }
  if (tries > 0) window.setTimeout(() => frame(nodes, flowId, tries - 1), 50);
}
