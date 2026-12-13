// Keeps Langflow in step with what the app renders:
// - the sessions list changed: Langflow's flow and project queries are refetched;
// - more of the open session (same id, new steps): the canvas is set again in place, the
//   viewport kept;
// - another session the page did not ask for (the app opened it): the page goes to its canvas;
// - a session's canvas opened: the record panel opens on `focus` (or the last refused Call) with
//   its way lit, framed once Langflow has fitted the canvas.
// Imported after Langflow's entry (main.tsx), so its stores and query client exist.

import { cloneDeep } from "lodash";
import { queryClient } from "@/contexts";
import useFlowStore from "@/stores/flowStore";
import useFlowsManagerStore from "@/stores/flowsManagerStore";
import { processFlows } from "@/utils/reactflowUtils";
import { current, embedded, follow, onFrame, subscribe } from "../bridge";
import { useRecordPanel } from "../detail/store";
import { router } from "../router";
import { openFlow, sessions, settle, wasAsked } from "./sessions";
import { isBig, turnOfStep, useTurn } from "./turns";
import { usePathOnly } from "./pathOnly";
import { wayBack } from "../detail/model";

const signature = (v: unknown) => JSON.stringify(v);

let listSig = signature(sessions());
let openId = current().record?.session.id ?? null;
let graphSig: string | null = null;

const graphOf = (flow: { data: unknown } | undefined) => signature(flow?.data ?? null);

function refetchLists() {
  for (const key of ["useGetRefreshFlowsQuery", "useGetFolders", "useGetFolder", "useGetFlowsMCP"])
    void queryClient.invalidateQueries({ queryKey: [key] });
}

/** The open session's newer graph onto the canvas, as Langflow's own load does, without a fit. */
function applyInPlace() {
  const conv = openFlow();
  if (!conv) return;
  const sig = graphOf(conv.flow);
  if (sig === graphSig) return;
  graphSig = sig;
  const flow = cloneDeep(conv.flow);
  processFlows([flow]);
  useFlowsManagerStore.getState().setCurrentFlow(flow);
  // Inside the landing's demo the session grows a step at a time in a small pane: keep it all in view.
  if (embedded) window.setTimeout(() => useFlowStore.getState().requestFitView(), 0);
  else if (follow) window.setTimeout(() => ease(conv.flow.id), 80);
}

// The site's demo page walking through the record: the steps it names brought close, or the whole session back.
onFrame((steps) => {
  const id = useFlowsManagerStore.getState().currentFlowId;
  if (!id) return;
  if (!steps?.length) return ease(id);
  const rf = useFlowStore.getState().reactFlowInstance;
  const nodes = (rf?.getNodes() ?? []).filter((n) => steps.some((s) => n.id.endsWith(`-Tstep_${s}`)));
  if (rf && nodes.length) void rf.fitView({ nodes: nodes.map((n) => ({ id: n.id })), maxZoom: 1.25, minZoom: 0.6, padding: 0.25, duration: 500 });
});

/** The site's demo page: the whole session eased into view once every node is measured. */
function ease(flowId: string, tries = 40) {
  if (useFlowsManagerStore.getState().currentFlowId !== flowId) return;
  const rf = useFlowStore.getState().reactFlowInstance;
  const nodes = rf?.getNodes() ?? [];
  if (rf && nodes.length && nodes.every((n) => n.measured?.width)) {
    void rf.fitView({ maxZoom: 0.8, minZoom: 0.3, padding: 0.12, duration: 450 });
    return;
  }
  if (tries > 0) window.setTimeout(() => ease(flowId, tries - 1), 50);
}

subscribe(() => {
  const rec = current().record;
  if (!rec) return;
  const list = signature(sessions());
  if (list !== listSig) {
    listSig = list;
    refetchLists();
  }
  const id = rec.session.id;
  if (id !== openId) {
    openId = id;
    if (wasAsked(id)) {
      // The page asked for it: Langflow's own load is waiting on it (mock GET flows/<id>).
      settle(id);
      return;
    }
    // The app opened it: show its canvas unless a settings page is open. No session at all (the
    // app's empty frame, id "") stays on the overview, which draws the empty state.
    if (!id) return;
    const r = router();
    const path = r?.state.location.pathname ?? "";
    if (r && !path.startsWith("/settings") && path !== `/flow/${id}`) void r.navigate(`/flow/${id}`);
    return;
  }
  if (id && useFlowsManagerStore.getState().currentFlowId === id) applyInPlace();
});

// A long session's turn changed (the turn picker, or a step of another turn picked): its canvas
// in place, then the picked step framed if it is in it, else the whole turn.
useTurn.subscribe((next, prev) => {
  if (next.turn === prev.turn || next.session !== prev.session || !next.session) return;
  if (useFlowsManagerStore.getState().currentFlowId !== next.session) return;
  applyInPlace();
  const picked = useRecordPanel.getState().picked;
  const rec = current().record;
  const inTurn = !!picked && !!rec && turnOfStep(rec, picked) === next.turn;
  window.setTimeout(() => useFlowStore.getState().requestFitView(() => { if (inTurn) useRecordPanel.getState().bring([picked!]); }), 0);
});
// 경로만 on or off, or another way while on: nothing moves but the view. Every node keeps its place
// on the canvas; what is off the way fades out and is then hidden, and the view eases to the way.
// Off: the rest fades back in and the view eases back to the one it had.
const FX = "#react-flow-id";
let fxRun = 0;
let fullView: { x: number; y: number; zoom: number } | null = null;
const fxSheet = (css: string) => {
  let el = document.head.querySelector<HTMLStyleElement>('style[data-withhuman="path-switch"]');
  if (!el) {
    el = document.createElement("style");
    el.dataset.withhuman = "path-switch";
    document.head.appendChild(el);
  }
  el.textContent = css;
};
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const NODE = `${FX} .react-flow__node.react-flow__node`;
const EDGE = `${FX} .react-flow__edge.react-flow__edge`;
const FADE = `${NODE}, ${EDGE} { transition: opacity 200ms ease !important; }`;
/** The rules hiding what is off the way: faded, or (`gone`) also out of the way of clicks. */
const offWay = (nodes: Set<string>, edges: Set<string>, gone: boolean) => {
  const not = (ids: Set<string>) => [...ids].map((id) => `:not([data-id=${JSON.stringify(id)}])`).join("");
  const off = `{ opacity: 0 !important;${gone ? " visibility: hidden !important; pointer-events: none !important;" : ""} }`;
  return `${FADE}\n${NODE}${not(nodes)} ${off}\n${EDGE}${not(edges)} ${off}`;
};

usePathOnly.subscribe((next, prev) => {
  if (signature(next.ids) === signature(prev.ids)) return;
  const run = ++fxRun;
  const live = () => run === fxRun;
  const rf = useFlowStore.getState().reactFlowInstance;
  const id = current().record?.session.id;
  const conv = openFlow();
  const here = !!rf && !!conv && !!id && useFlowsManagerStore.getState().currentFlowId === id;
  const on = next.ids.length > 0;
  if (!here) {
    fxSheet("");
    return;
  }
  if (on) {
    // The whole canvas's view, as it is left, to ease back to.
    if (!prev.ids.length) fullView = rf!.getViewport();
    const nodes = new Set(next.ids.map((s) => conv!.nodeOf.get(s)).filter(Boolean) as string[]);
    const edges = new Set(((conv!.flow.data as { edges: { id: string; source: string; target: string }[] }).edges).filter((e) => nodes.has(e.source) && nodes.has(e.target)).map((e) => e.id));
    fxSheet(offWay(nodes, edges, false));
    void rf!.fitView({ nodes: [...nodes].map((n) => ({ id: n })), padding: 0.2, maxZoom: 1, duration: 350 });
    void wait(220).then(() => { if (live()) fxSheet(offWay(nodes, edges, true)); });
    return;
  }
  // Off: the rest fades back in, the view eases back.
  const saved = fullView ?? prev.saved;
  fullView = null;
  fxSheet(FADE);
  if (saved) void rf!.setViewport(saved, { duration: 350 });
  void wait(240).then(() => { if (live()) fxSheet(""); });
});
// Another step picked while 경로만 is on: its way instead.
useRecordPanel.subscribe((next, prev) => {
  const rec = current().record;
  if (!rec || next.picked === prev.picked || !next.picked || !usePathOnly.getState().ids.length) return;
  usePathOnly.getState().show(wayBack(rec, next.picked).ids);
});
// A step of another turn picked (the stepper, the timeline): that turn shown.
useRecordPanel.subscribe((next, prev) => {
  const rec = current().record;
  if (!rec || next.picked === prev.picked || !next.picked || !isBig(rec)) return;
  const t = turnOfStep(rec, next.picked);
  if (t && t !== useTurn.getState().turn) useTurn.getState().pick(t);
});

// A session's canvas opened: remember its graph, open the record panel on its focus (else its
// latest refused Call) with the way back shown, and frame that way once Langflow has fitted.
let lastOpened = "";
useFlowsManagerStore.subscribe((state) => {
  const id = state.currentFlowId;
  if (id === lastOpened) return;
  lastOpened = id;
  // Another session: its whole canvas, not the last one's way.
  if (usePathOnly.getState().ids.length) usePathOnly.setState({ ids: [], saved: null });
  const rec = current().record;
  if (!id || rec?.session.id !== id) return;
  const conv = openFlow();
  graphSig = conv ? graphOf(conv.flow) : null;
  const panel = useRecordPanel.getState();
  panel.start(rec);
  const picked = useRecordPanel.getState().picked;
  if (embedded || follow) {
    window.setTimeout(() => useFlowStore.getState().requestFitView(), 0);
    return;
  }
  if (!picked) return;
  // After Langflow's own request (made right after it sets the flow), so this one is the last.
  window.setTimeout(() => useFlowStore.getState().requestFitView(() => useRecordPanel.getState().bring([picked])), 0);
});
