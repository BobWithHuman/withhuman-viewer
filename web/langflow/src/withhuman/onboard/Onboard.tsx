// The personal app's first launch, in Langflow's own multi-step modal (modals/stepperModal) as its
// knowledgeBaseUploadModal uses it: the header (icon tile, title, progress), the step in the
// bordered content box, the side panel (StatusPanel: Jev, the agents, the engine's parts, live),
// the footer (StepperModalFooter: back / next / the primary). Shown alone in the app's small
// first-launch window: always open, no close button, a plain backdrop instead of the dimming,
// Escape and outside presses ignored. Same data (`views.onboard`, src/ui/onboard.rs) and messages
// (`send({ page: "onboard", do })`). Steps:
//   Jev       - the key, checked, and the model (required: nothing is judged without it);
//   에이전트  - every agent with its logo, found or not, a folder for some, Python missing;
//   동작      - 막기 / 지켜보기 / 기록만;
//   준비      - the summary, 시작; then 체험 / 기록.
// Finishing marks the first session's tour as wanted (tour/store.ts).

import { L } from "../i18n/lang";
import { useEffect, useMemo, useRef, useState } from "react";
import { MODAL_HEIGHT_DEFAULT } from "@/modals/knowledgeBaseUploadModal/constants";
import { StepperModal, StepperModalFooter, useStepperState } from "@/modals/stepperModal";
import { dragProps } from "../chrome/app";
import { type Mode, modeOf } from "../chrome/mode";
import { wantTour } from "../tour/store";
import { type JevSource, localJevOk, type OnboardAgent, type OnboardData, send } from "./data";
import { demoStart } from "./demo";
import { StatusPanel } from "./StatusPanel";
import { StepAgents, StepJev, StepMode, StepReady } from "./steps";

/**
 * The modal's size: Langflow's dialog width (`max-w-lg`, 512 px) and the knowledge-base modal's
 * default height (580 px), with the stepper's side panel (300 px + its 1 px rule) beside it.
 * The app's first-launch window = 813 x 620 logical px (src/ui/mod.rs SETUP_SIZE).
 */
const WIDTH = "w-[512px]";
const HEIGHT = String(MODAL_HEIGHT_DEFAULT);

type Step = "jev" | "agents" | "mode" | "ready";
const FLOW: Step[] = ["jev", "agents", "mode", "ready"];
const HEAD: Record<Step, { title: string; icon: string }> = {
  jev: { get title() { return "Jev"; }, icon: "KeyRound" },
  agents: { get title() { return L("에이전트", "Agents"); }, icon: "Bot" },
  mode: { get title() { return L("동작", "Mode"); }, icon: "ShieldCheck" },
  ready: { get title() { return L("준비", "Ready"); }, icon: "Rocket" },
};
/** The demo's `?step=` names, old and new. */
const STEP_ALIAS: Record<string, Step> = { judge: "jev", jev: "jev", agents: "agents", mode: "mode", ready: "ready" };

/** Before the app's first data: nothing found yet. */
const EMPTY: OnboardData = {
  python: null, kept_key: false, jev: { state: "idle", text: null, models: [] }, model: "jev-1.14.0",
  parts: [], agents: [], run: { state: "idle", text: null }, server: { state: "idle", text: null, sessions: null }, done: false,
};

// Found is enough: an agent with no folder picked is set up for every folder (`--scope user`), as
// the agent step's checkboxes (steps.tsx) and the Mac's setup window (Model.swift) have it (#140).
const usable = (a: OnboardAgent) => a.found;

export function Onboard({ data }: { data: OnboardData | null | undefined }) {
  const d = data ?? EMPTY;
  const [key, setKey] = useState("");
  const [source, setSource] = useState<JevSource>(d.jev_url ? "local" : "api");
  const [url, setUrl] = useState(d.jev_url ?? "");
  // What the last 확인 asked: Jev's answer counts for it only.
  const [checked, setChecked] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [started, setStarted] = useState((d.run.state !== "idle" && d.run.state !== "err") || d.done);
  const [mode, setMode] = useState<Mode>(modeOf(d.mode));

  // The app's first data: the agents ready to hook (found, and a folder when one is needed) are picked.
  const seeded = useRef(false);
  useEffect(() => {
    if (!data || seeded.current || !data.agents.length) return;
    seeded.current = true;
    setPicked(new Set(data.agents.filter(usable).map((a) => a.kind)));
    if (data.mode) setMode(modeOf(data.mode));
    if (data.jev_url) {
      setSource("local");
      setUrl(data.jev_url);
    }
  }, [data]);
  // A folder just picked for an agent picks that agent.
  const folders = useRef(new Map<string, string | null>());
  useEffect(() => {
    for (const a of d.agents) {
      const was = folders.current.get(a.kind);
      if (a.folder && a.folder !== was && was !== undefined) setPicked((p) => new Set(p).add(a.kind));
      folders.current.set(a.kind, a.folder);
    }
  }, [d.agents]);
  useEffect(() => {
    if (d.run.state === "err") setStarted(false);
  }, [d.run.state]);

  const busy = d.run.state === "busy" || d.agents.some((a) => a.state === "busy") || d.jev.state === "busy";
  const chosen = d.agents.filter((a) => usable(a) && picked.has(a.kind));
  const going = d.agents.filter((a) => chosen.includes(a) || a.state !== "idle");
  const jevReady =
    source === "local"
      ? d.jev.state === "ok" && checked === `local ${url.trim()}`
      : (d.jev.state === "ok" && checked === "api") || (d.kept_key && key.trim() === "");
  const check = () => {
    if (busy) return;
    if (source === "local") {
      if (!localJevOk(url)) return;
      setChecked(`local ${url.trim()}`);
      send({ do: "check_jev", url: url.trim() });
    } else if (key.trim()) {
      setChecked("api");
      send({ do: "check_jev", key: key.trim() });
    }
  };
  const needPython = !d.python && chosen.length > 0;

  const steps = useMemo(
    () => FLOW.map((id) => ({ id, canNext: id === "jev" ? jevReady && !busy : id === "agents" ? chosen.length > 0 : true })),
    [jevReady, busy, chosen.length],
  );
  const asked = demoStart.step ? STEP_ALIAS[demoStart.step] : undefined;
  const stepper = useStepperState({ steps, initialStep: asked ? FLOW.indexOf(asked) + 1 : 1 });
  const step = stepper.currentStepId as Step;

  const start = () => {
    setStarted(true);
    const local = source === "local";
    send({ do: "start", jev: true, key: local ? "" : key.trim(), url: local ? url.trim() : "", model: d.model, mode, agents: chosen.map((a) => a.kind) });
  };
  const open = (tryIt: boolean) => {
    wantTour();
    send({ do: "open", try: tryIt });
  };
  const toggle = (kind: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(kind)) n.delete(kind);
      else n.add(kind);
      return n;
    });

  // The window has no title bar: a press on bare header space moves it, as the app's other pages.
  useEffect(() => {
    const down = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      const header = t.closest('[role="dialog"]')?.firstElementChild;
      if (header?.contains(t)) dragProps.onMouseDown(e as unknown as React.MouseEvent);
    };
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, []);

  let content: React.ReactNode;
  if (step === "jev")
    content = <StepJev d={d} source={source} onSource={setSource} keyText={key} onKey={setKey} url={url} onUrl={setUrl} onCheck={check} busy={busy} fresh={jevReady} />;
  else if (step === "agents") content = <StepAgents d={d} picked={picked} onToggle={toggle} needPython={needPython} busy={busy || started} />;
  else if (step === "mode") content = <StepMode mode={mode} onMode={setMode} />;
  else content = <StepReady d={d} mode={mode} agents={going} needPython={needPython} jevUrl={source === "local" ? url.trim() : null} />;

  // Something that failed once everything stopped: 시작 can be pressed again.
  const failed = !busy && (d.agents.some((a) => a.state === "err") || d.run.state === "err");
  const locked = step === "ready" && ((started && !failed) || d.done);
  const common = {
    currentStep: stepper.currentStep,
    totalSteps: stepper.totalSteps,
    onBack: locked ? undefined : stepper.back,
    onNext: stepper.next,
    nextDisabled: !stepper.canGoNext,
    nextLabel: L("다음", "Next"),
    backLabel: L("이전", "Back"),
  };
  let footer: React.ReactNode;
  if (step === "ready" && d.done)
    footer = <StepperModalFooter {...common} submitLabel={L("기록 열기", "Open the record")} onSubmit={() => open(false)} helpLabel={L("체험 실행", "Try it")} onHelp={() => open(true)} submitTestId="onboard-open" />;
  else if (step === "ready")
    footer = <StepperModalFooter {...common} submitLabel={failed ? L("다시 시작", "Start again") : L("시작", "Start")} onSubmit={start} submitDisabled={busy || needPython || chosen.length === 0} isSubmitting={started && !failed} submitTestId="onboard-run" />;
  else footer = <StepperModalFooter {...common} />;

  const head = step === "ready" && d.done ? { title: L("준비 완료", "All set"), icon: "CircleCheck" } : HEAD[step];

  return (
    <StepperModal
      open
      onOpenChange={() => {}}
      hideCloseButton
      overlayClassName="bg-background backdrop-blur-none"
      // No entrance animation: in the app's WebKit frame it can stay on its first frame (opacity 0).
      // At most the page's height: on Linux the system's menu bar takes its height out of the
      // 620 px window, and a 580 px modal centred in what is left loses its top and bottom (#165).
      // The step's box and the side panel scroll instead.
      className="max-h-[100vh] bg-background !animate-none !opacity-100 !outline-none !ring-0"
      contentClassName="bg-muted"
      currentStep={stepper.currentStep}
      totalSteps={stepper.totalSteps}
      title={head.title}
      icon={head.icon}
      width={WIDTH}
      height={HEIGHT}
      sidePanel={<StatusPanel d={d} agents={going} needPython={needPython} started={started} />}
      sidePanelOpen
      footer={footer}
    >
      <div data-testid="onboard" data-step={step}>
        {content}
      </div>
    </StepperModal>
  );
}

/** The onboarding while the app is on its first launch. */
export function FirstLaunch({ page, data, hasRecord }: { page: string | undefined; data: OnboardData | null | undefined; hasRecord: boolean }) {
  const show = page === "onboard" || (!hasRecord && !!data);
  if (!show) return null;
  return <Onboard data={data} />;
}
