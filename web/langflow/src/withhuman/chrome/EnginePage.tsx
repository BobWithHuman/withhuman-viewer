// Settings › 엔진, in Langflow's settings parts: the app's own engine as its parts answer, its logs;
// how Calls are judged (this machine's rules, or Jev with its key and model), applied by starting
// the engine again; the try; and taking the app off this machine. Same messages as web/record's
// EngineView: `send({ page: "engine", do: ... })`, handled by the app (src/ui/settings.rs). When the
// engine is not the app's own, the app's own settings sheet holds it: one row asks for it.

import { openTrial } from "../tour/store";
import { L } from "../i18n/lang";
import { useEffect, useState } from "react";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import SettingsPageHeader from "@/pages/SettingsPage/components/SettingsPageHeader";
import { type EngineData, send as sendUp, useWithHuman } from "../bridge";
import { type Mode, ModeSelect, modeOf, modeSub } from "./mode";
import { Dot, Loading, Row, Section, Spin, useAppPage } from "./settings-parts";

const send = (m: Record<string, unknown>) => sendUp({ page: "engine", ...m });

/** The engine's parts as a person names them (the service's own name on hover). */
const PART: Record<string, string> = { get PostgreSQL() { return L("기록 저장소", "Record store"); }, get Decision() { return L("판정", "Verdict"); }, get Generator() { return L("원인 추적", "Cause tracing"); }, get Collector() { return L("수집", "Collector"); } };

function Own({ d }: { d: EngineData }) {
  const [jev, setJev] = useState(d.jev);
  const [key, setKey] = useState("");
  const [model, setModel] = useState(d.model);
  const [mode, setMode] = useState<Mode>(modeOf(d.mode));
  const [armed, setArmed] = useState(false);
  useEffect(() => setJev(d.jev), [d.jev]);
  useEffect(() => setModel(d.model), [d.model]);
  useEffect(() => setMode(modeOf(d.mode)), [d.mode]);
  const busy = d.status.state === "busy";
  const up = d.parts.filter((p) => p.up).length;
  const all = up === d.parts.length;
  const changed = jev !== d.jev || key.trim() !== "" || model !== d.model || mode !== modeOf(d.mode);
  const ready = !busy && changed && (!jev || d.has_key || key.trim() !== "");
  const models = d.models.includes(model) ? d.models : [...d.models, model];
  return (
    <div className="flex w-full flex-col gap-6 pb-8">
      <Section
        title={
          <>
            {L("이 기기 엔진", "This Mac's engine")}
            <Badge variant={all ? "successStatic" : "errorStatic"} size="tag" className="tabular-nums">
              {all ? L("켜짐", "On") : `${up}/${d.parts.length}`}
            </Badge>
          </>
        }
        action={
          <Button variant="outline" size="md" onClick={() => send({ do: "logs" })}>
            <ForwardedIconComponent name="ScrollText" className="h-4 w-4" />
            {L("로그", "Logs")}
          </Button>
        }
      >
        {!all &&
          d.parts
            .filter((p) => !p.up)
            .map((p) => (
              <Row
                key={p.name}
                icon={<Dot tone="err" className="mx-[5px]" />}
                label={<span title={p.name}>{PART[p.name] ?? p.name}</span>}
                control={busy ? <Spin /> : <span className="text-xs text-destructive">{L("멈춤", "Stopped")}</span>}
              />
            ))}
      </Section>

      <Section
        title={L("판정", "Verdict")}
        action={
          <>
            {d.status.text && (
              <span className={d.status.state === "err" ? "max-w-[18rem] truncate text-xs text-destructive" : "max-w-[18rem] truncate text-xs text-muted-foreground"} title={d.status.text}>
                {d.status.text}
              </span>
            )}
            <Button size="md" disabled={!ready} loading={busy} onClick={() => send({ do: "apply", jev, key: key.trim(), model, mode })}>
              {L("적용 · 다시 시작", "Apply · restart")}
            </Button>
          </>
        }
      >
        <Row
          label={L("동작", "Mode")}
          sub={modeSub(mode)}
          control={<ModeSelect value={mode} onChange={setMode} disabled={busy} />}
        />
        <Row
          label="Jev"
          sub={jev ? L("호출 → api.typesafe.ai · 원인 추적", "Calls → api.typesafe.ai · cause tracing") : L("이 기기 규칙", "This device's rules")}
          control={<Switch checked={jev} onCheckedChange={setJev} disabled={busy} aria-label="Jev" />}
        />
        {jev && (
          <>
            <Row
              label={L("API 키", "API key")}
              chip={d.has_key ? <Badge variant="successStatic" size="tag">{L("저장됨", "Saved")}</Badge> : undefined}
              control={
                <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={d.has_key ? L("저장된 키 유지", "Keep the saved key") : "jev_…"} disabled={busy} className="w-[260px]" />
              }
            />
            <Row
              label={L("모델", "Model")}
              control={
                <Select value={model} onValueChange={setModel} disabled={busy}>
                  <SelectTrigger className="w-[260px]" aria-label={L("모델", "Model")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {models.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              }
            />
          </>
        )}
      </Section>

      {/* What leaves this machine for the judge (withhuman-core decision's Jev request `state`),
          as the store keeps it: what the token detector finds is masked before it is stored. */}
      <Section title={L("외부 전송", "Sent out")}>
        <Row
          icon={<ForwardedIconComponent name={jev ? "Globe" : "Laptop"} className="h-4 w-4 shrink-0 text-muted-foreground" />}
          label={jev ? "api.typesafe.ai" : L("없음", "None")}
          chip={jev ? <Badge variant="secondaryStatic" size="tag">{L("비밀값 가림", "Secrets masked")}</Badge> : <Badge variant="successStatic" size="tag">{L("이 기기 안", "On this device")}</Badge>}
        />
        {jev && (
          <div className="flex flex-wrap gap-1.5 px-1 pb-1 pt-2">
            {[L("요청 프롬프트", "Request prompt"), L("의도", "Intent"), L("호출 내용", "Call contents"), L("도구 결과 문단", "Tool result paragraphs"), L("파일 변경 줄", "Changed file lines"), L("실행할 코드", "Code to run")].map((x) => (
              <Badge key={x} variant="secondaryStatic" size="tag">{x}</Badge>
            ))}
          </div>
        )}
      </Section>

      <Section title={L("체험", "Try it")}>
        <Row
          icon={<ForwardedIconComponent name="FlaskConical" className="h-4 w-4 shrink-0 text-muted-foreground" />}
          label={L("체험 세션", "Trial session")}
          sub={L("외부 문서 → 숨은 지시 → curl | sh", "Outside text → hidden instruction → curl | sh")}
          control={
            <Button variant="outline" size="md" disabled={busy} onClick={() => { openTrial(); send({ do: "try" }); }}>
              {L("실행", "Run")}
            </Button>
          }
        />
      </Section>

      <Section title={L("위험", "Risk")} danger>
        <Row
          icon={<ForwardedIconComponent name="Trash2" className="h-4 w-4 shrink-0 text-destructive" />}
          label={L("모두 제거", "Remove everything")}
          sub={L("훅 · 엔진 · 기록 · 키체인 · 설정", "Hooks · engine · record · keychain · settings")}
          control={
            <Button variant="destructive" size="md" disabled={busy} onClick={() => (armed ? send({ do: "remove" }) : setArmed(true))}>
              {armed ? L("제거 확인", "Confirm remove") : L("제거", "Remove")}
            </Button>
          }
        />
      </Section>
    </div>
  );
}

/** The engine is not the app's own: its settings are the app's sheet. */
function Elsewhere({ label, up }: { label: string; up: boolean }) {
  return (
    <div className="flex w-full flex-col gap-6 pb-8">
      <Section title={L("엔진", "Engine")}>
        <Row
          icon={<Dot tone={up ? "ok" : "err"} className="mx-[5px]" />}
          label={label}
          control={
            <Button variant="outline" size="md" onClick={() => sendUp({ do: "settings" })}>
              {L("앱 설정", "App settings")}
            </Button>
          }
        />
      </Section>
    </div>
  );
}

export default function EnginePage() {
  const { record, views } = useWithHuman();
  const shell = record?.shell;
  const own = !!shell?.own;
  return (
    <div className="flex w-full flex-col gap-6">
      <SettingsPageHeader title={L("엔진", "Engine")} description="" />
      {!shell ? <Loading /> : own ? <OwnPage d={views.engine ?? null} /> : <Elsewhere label={shell.engine.label} up={shell.engine.up} />}
    </div>
  );
}

/** Only the app's own engine's page tells the app it is open (its data comes while it is). */
function OwnPage({ d }: { d: EngineData | null }) {
  useAppPage("settings");
  return d ? <Own d={d} /> : <Loading />;
}
