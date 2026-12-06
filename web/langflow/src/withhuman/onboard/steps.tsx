// The first launch's steps, as the content of Langflow's stepper modal, in the patterns of its
// knowledgeBaseUploadModal: labelled fields (`Label` over `Input` / `Select`, StepConfiguration),
// a choice as Langflow's radio option rows (`RadioGroup` in a bordered row, as the deploy dialog's
// provider phase), and the last step as StepReview's summary (`SummaryItem` rows under a header).

import { L } from "../i18n/lang";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SummaryItem } from "@/modals/knowledgeBaseUploadModal/components/SummaryItem";
import { cn } from "@/utils/utils";
import { AgentIcon } from "../chrome/agent-icon";
import { type Mode, MODES } from "../chrome/mode";
import { ENGINE, type OnboardAgent, type OnboardData, scope, send } from "./data";
import { StateIcon } from "./StatusPanel";

const MODE_ICON: Record<Mode, string> = { enforce: "ShieldBan", shadow: "Eye", record: "NotebookPen" };

/** One of Langflow's radio option rows: the item, an icon tile, the name over a muted line, a badge. */
function Option({ value, icon, name, sub, badge, testid }: { value: string; icon: ReactNode; name: string; sub?: ReactNode; badge?: ReactNode; testid?: string }) {
  const id = `onboard-${value}`;
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-background p-3" data-testid={testid}>
      <RadioGroupItem value={value} id={id} />
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">{icon}</div>
      <Label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5">
        <span className="text-sm font-medium">{name}</span>
        {sub && <span className="truncate text-xs text-muted-foreground">{sub}</span>}
      </Label>
      {badge}
    </div>
  );
}

const tile = (name: string) => <ForwardedIconComponent name={name} className="h-4 w-4" />;

/** 1. Jev: its key, checked, and the model once Jev answers. Required: nothing is judged without it. */
export function StepJev({ d, keyText, onKey, busy }: { d: OnboardData; keyText: string; onKey: (k: string) => void; busy: boolean }) {
  const check = () => {
    if (keyText.trim() && !busy) send({ do: "check_jev", key: keyText.trim() });
  };
  return (
    <div className="flex flex-col gap-4" data-testid="onboard-jev">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="onboard-jev-key" className="text-sm font-medium">
            {L("API 키", "API key")}
          </Label>
          <span className="font-mono text-xs text-muted-foreground">api.typesafe.ai</span>
        </div>
        <div className="flex items-center gap-2">
          <Input
            id="onboard-jev-key"
            type="password"
            value={keyText}
            onChange={(e) => onKey(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && check()}
            placeholder={d.kept_key ? L("저장된 키", "Saved key") : "jev_…"}
            disabled={busy}
            autoFocus
            className="font-mono"
            data-testid="onboard-jev-key"
          />
          <Button variant="outline" disabled={busy || !keyText.trim()} onClick={check} data-testid="onboard-jev-check">
            {d.jev.state === "busy" && <ForwardedIconComponent name="Loader2" className="h-4 w-4 animate-spin" />}
            {L("확인", "Check")}
          </Button>
        </div>
        <div className="flex min-h-[18px] items-center gap-1.5">
          {d.jev.state === "ok" && <Badge variant="successStatic" size="tag">{d.jev.text ?? L("확인됨", "Checked")}</Badge>}
          {d.jev.state === "err" && (
            <Badge variant="errorStatic" size="tag" className="max-w-full truncate font-mono">
              {d.jev.text ?? L("실패", "Failed")}
            </Badge>
          )}
          {d.kept_key && d.jev.state === "idle" && (
            <Badge variant="secondaryStatic" size="tag" className="gap-1">
              <ForwardedIconComponent name="KeyRound" className="h-3 w-3" />{L("키 저장됨", "Key saved")}
            </Badge>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label className="text-sm font-medium">{L("모델", "Model")}</Label>
        <Select value={d.model} disabled={d.jev.models.length === 0} onValueChange={(m) => send({ do: "model", model: m })}>
          <SelectTrigger className="font-mono" data-testid="onboard-jev-model">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(d.jev.models.length ? d.jev.models : [d.model]).map((m) => (
              <SelectItem key={m} value={m} className="font-mono">
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

/** Python is missing: the hooks need it. A row with 설치. */
function PythonRow() {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-accent-amber-foreground/50 bg-background p-3" data-testid="onboard-python">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">{tile("Terminal")}</div>
      <span className="flex-1 text-sm font-medium">Python</span>
      <Badge variant="secondaryStatic" size="tag">
        {L("없음", "None")}
      </Badge>
      <Button variant="outline" size="sm" onClick={() => send({ do: "python" })} data-testid="onboard-python-get">
        <ForwardedIconComponent name="Download" className="h-4 w-4" />
        {L("설치", "Install")}
      </Button>
    </div>
  );
}

/** 2. The agents, each a checkbox row with its logo; found or not; a folder picked for some. */
export function StepAgents({ d, picked, onToggle, needPython, busy }: { d: OnboardData; picked: Set<string>; onToggle: (kind: string) => void; needPython: boolean; busy: boolean }) {
  const rows = [...d.agents].sort((a, b) => Number(b.found) - Number(a.found));
  const usable = (a: OnboardAgent) => a.found;
  return (
    <div className="flex flex-col gap-1.5">
      {needPython && <PythonRow />}
      {rows.map((a) => {
        const id = `onboard-agent-${a.kind}`;
        const on = usable(a) && picked.has(a.kind);
        return (
          <div key={a.kind} className={cn("flex items-center gap-3 rounded-lg border bg-background px-3 py-2", !a.found && "opacity-50")} data-testid={id}>
            <Checkbox id={id + "-box"} checked={on} disabled={!usable(a) || busy} onCheckedChange={() => onToggle(a.kind)} />
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">
              <AgentIcon kind={a.kind} />
            </div>
            <Label htmlFor={id + "-box"} className={cn("flex min-w-0 flex-1 flex-col gap-0.5", usable(a) && "cursor-pointer")}>
              <span className="truncate text-sm font-medium">{a.name}</span>
              <span className={cn("truncate text-xs text-muted-foreground", a.folder && "font-mono")}>{!a.found ? L("없음", "None") : a.folder ?? (a.per_profile ? scope(a) : L("모든 폴더", "All folders"))}</span>
            </Label>
            {a.found && (a.kind === "claude" || a.per_folder) && (
              // Every folder, or one folder picked for it.
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => send(a.folder ? { do: "folder", agent: a.kind, path: "" } : { do: "pick", agent: a.kind })} data-testid={`onboard-folder-${a.kind}`}>
                <ForwardedIconComponent name={a.folder ? "FolderTree" : "FolderOpen"} className="h-4 w-4" />
                {a.folder ? L("모든 폴더", "All folders") : L("폴더 지정", "One folder")}
              </Button>
            )}
            {a.state !== "idle" && <StateIcon state={a.state} text={a.text} />}
          </div>
        );
      })}
    </div>
  );
}

/** 3. What the engine does with its verdicts: 막기 / 지켜보기 / 기록만. */
export function StepMode({ mode, onMode }: { mode: Mode; onMode: (m: Mode) => void }) {
  // The step's box scrolls where the window is short (Linux, with the system's menu bar): focus on
  // the checked choice scrolls it into view and cuts the first one off (#178). Open at the top.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const top = () => {
      let el = box.current?.parentElement ?? null;
      while (el && el.scrollHeight <= el.clientHeight) el = el.parentElement;
      if (el) el.scrollTop = 0;
    };
    top();
    const id = requestAnimationFrame(() => requestAnimationFrame(top));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <RadioGroup ref={box} value={mode} onValueChange={(v) => onMode(v as Mode)} className="gap-2">
      {MODES.map((m) => (
        <Option
          key={m.value}
          value={m.value}
          icon={tile(MODE_ICON[m.value])}
          name={m.label}
          sub={m.sub}
          badge={m.value === "shadow" ? <Badge variant="secondaryStatic" size="tag">{L("권장", "Recommended")}</Badge> : undefined}
          testid={`onboard-mode-${m.value}`}
        />
      ))}
    </RadioGroup>
  );
}

/** 4. The summary before 시작 (StepReview's): engine, mode, Jev's model, agents, Python. */
export function StepReady({ d, mode, agents, needPython }: { d: OnboardData; mode: Mode; agents: OnboardAgent[]; needPython: boolean }) {
  return (
    <div className="flex flex-col gap-3" data-testid="onboard-ready">
      <div className="flex items-center gap-2">
        <ForwardedIconComponent name="FileStack" className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-medium">{L("요약", "Summary")}</span>
      </div>
      <div>
        <SummaryItem icon="Server" label={L("엔진", "Engine")} value={L("이 기기", "This device")} />
        <SummaryItem icon="Network" label={L("주소", "Address")} value={ENGINE} />
        <SummaryItem icon={MODE_ICON[mode]} label={L("동작", "Mode")} value={MODES.find((m) => m.value === mode)!.label} />
        <SummaryItem icon="Sparkles" label="Jev" value={d.model} />
        <div className="flex items-center justify-between py-1.5">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <ForwardedIconComponent name="Bot" className="h-4 w-4" />
            <span>{L("에이전트", "Agents")}</span>
          </div>
          <div className="flex items-center gap-1.5">
            {agents.map((a) => (
              <AgentIcon key={a.kind} kind={a.kind} className="h-3.5 w-3.5" />
            ))}
            <span className="text-sm font-medium tabular-nums">{agents.length || L("없음", "None")}</span>
          </div>
        </div>
        <SummaryItem icon="Terminal" label="Python" value={d.python ? d.python : L("없음", "None")} />
      </div>
      {needPython && <PythonRow />}
    </div>
  );
}
