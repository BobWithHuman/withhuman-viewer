// The canvas of a session that arrived with nothing in it: after a moment (the app may still be
// filling it), a small empty mark in the middle. While a session is on its way, nothing: a
// loading mark only flashed for a moment between sessions.

import { L } from "../i18n/lang";
import { useEffect, useState } from "react";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import LoadingComponent from "@/components/common/loadingComponent";
import useFlowStore from "@/stores/flowStore";

const SETTLE = 2500;

export function CanvasMark() {
  const hasFlow = useFlowStore((s) => !!s.currentFlow);
  const empty = useFlowStore((s) => s.nodes.length === 0);
  const flowId = useFlowStore((s) => s.currentFlow?.id);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    setSettled(false);
    if (!hasFlow || !empty) return;
    const t = window.setTimeout(() => setSettled(true), SETTLE);
    return () => window.clearTimeout(t);
  }, [hasFlow, empty, flowId]);

  // On its way (moving between sessions): nothing, not a mark that flashes for a moment.
  if (!hasFlow || !empty || !settled) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center" data-testid="withhuman-canvas-mark">
      <div className="flex flex-col items-center gap-2 text-muted-foreground">
        <ForwardedIconComponent name="Workflow" className="h-6 w-6" aria-hidden="true" />
        <span className="text-xs">{L("단계 없음", "No steps")}</span>
      </div>
    </div>
  );
}

export default CanvasMark;

/** The app's pulsing mark on its own page (where Langflow would show its sign-in). */
export function WithhumanWait() {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-background">
      <LoadingComponent remSize={12} />
    </div>
  );
}
