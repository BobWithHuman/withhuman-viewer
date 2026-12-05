// Settings › 훅, in Langflow's settings parts: this machine and the engine its hooks report to; every
// agent the setup knows, set up or taken out on its own or every found one at once; the setups
// found here, with a reset; and a setup made by hand. Same messages as web/record's HooksView:
// `send({ page: "hooks", do: ... })`, handled by the app (src/ui/dev_setup.rs).

import { L } from "../i18n/lang";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import SettingsPageHeader from "@/pages/SettingsPage/components/SettingsPageHeader";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { type HooksData, type Scope, send as sendUp, useWithHuman } from "../bridge";
import { AgentIcon } from "./agent-icon";
import { stalled, TrustButton, TrustChip } from "./codex-trust";
import { Dot, Loading, Note, Row, Section, Spin, useAppPage } from "./settings-parts";

const send = (m: Record<string, unknown>) => sendUp({ page: "hooks", ...m });

const SCOPE: Record<Scope, { label: string; icon: string }> = {
  device: { get label() { return L("기기 전체", "Whole device"); }, icon: "MonitorCog" },
  all: { get label() { return L("모든 폴더", "All folders"); }, icon: "FolderTree" },
  folder: { get label() { return L("폴더", "Folder"); }, icon: "Folder" },
  profile: { get label() { return L("프로필", "Profile"); }, icon: "UserCog" },
};
const host = (url: string | null) => (url ? url.replace(/^https?:\/\//, "").replace(/\/$/, "") : "–");
const ago = (at: number | null) => {
  if (!at) return "–";
  const s = Math.max(0, (Date.now() - at) / 1000);
  if (s < 60) return L("방금", "just now");
  if (s < 3600) return L(`${Math.floor(s / 60)}분 전`, `${Math.floor(s / 60)} min ago`);
  if (s < 86400) return L(`${Math.floor(s / 3600)}시간 전`, `${Math.floor(s / 3600)} h ago`);
  return L(`${Math.floor(s / 86400)}일 전`, `${Math.floor(s / 86400)} d ago`);
};
const baseName = (p: string) => p.split("/").filter(Boolean).pop() ?? p;

function Machine({ d }: { d: HooksData }) {
  const h = d.health;
  const trust = d.installs.some(stalled);
  const state = d.record?.stopped ? L("단말 차단", "Device blocked") : trust ? L("신뢰 필요", "Trust needed") : d.installs.length ? L("보호됨", "Protected") : L("훅 없음", "No hooks");
  const tone = d.record?.stopped || trust ? "errorStatic" : d.installs.length ? "successStatic" : "secondaryStatic";
  return (
    <Section
      title={L("이 기기", "This device")}
      action={
        <Button variant="outline" size="md" onClick={() => send({ do: "check", server: d.engine })}>
          {L("다시 확인", "Check again")}
        </Button>
      }
    >
      <Row
        icon={<ForwardedIconComponent name="Laptop" className="h-4 w-4 shrink-0 text-muted-foreground" />}
        label={d.machine.name}
        chip={
          <Badge variant={tone} size="tag">
            {state}
          </Badge>
        }
        sub={d.machine.os}
      />
      <Row
        icon={<ForwardedIconComponent name="Server" className="h-4 w-4 shrink-0 text-muted-foreground" />}
        label={d.own ? <span title={host(h?.server ?? d.engine)}>{L("이 기기 엔진", "This Mac's engine")}</span> : <span className="font-mono">{host(h?.server ?? d.engine)}</span>}
        chip={<Dot tone={!h ? "idle" : h.ok ? "ok" : "err"} />}
        sub={h ? (h.ok ? (h.ms != null ? `${h.ms}ms` : L("응답", "Answered")) : (h.error ?? L("응답 없음", "No answer"))) : undefined}
      />
    </Section>
  );
}

function Agents({ d }: { d: HooksData }) {
  const busy = d.busy;
  const count = (kind: string) => d.installs.filter((i) => i.agent === kind).length;
  const rows = [...d.agents].sort((a, b) => Number(b.found || b.kind === "claude") - Number(a.found || a.kind === "claude"));
  const needsFolder = d.agents.some((a) => a.found && a.per_folder);
  return (
    <Section
      title={L("에이전트", "Agents")}
      action={
        <>
          {d.note?.at === "agents" && <Note ok={d.note.ok} text={d.note.text} />}
          <Button size="md" disabled={!!busy} loading={busy === "all"} onClick={() => send({ do: "install_all" })}>
            {L("전부 설치", "Install all")}
          </Button>
        </>
      }
    >
      {needsFolder && (
        <Row
          icon={<ForwardedIconComponent name="Folder" className="h-4 w-4 shrink-0 text-muted-foreground" />}
          label={L("폴더", "Folder")}
          sub={<span className="font-mono">{d.folder ?? L("선택 안 됨", "None picked")}</span>}
          control={
            <Button variant="outline" size="md" disabled={!!busy} onClick={() => send({ do: "pick" })}>
              {L("선택", "Choose")}
            </Button>
          }
        />
      )}
      {rows.filter((a) => a.found || a.kind === "claude").map((a) => {
        const n = count(a.kind);
        const here = a.found || a.kind === "claude";
        const scope = a.kind === "claude" ? L("모든 폴더", "All folders") : a.per_folder ? (d.folder ? L(`폴더 · ${baseName(d.folder)}`, `Folder · ${baseName(d.folder)}`) : L("모든 폴더", "All folders")) : L("프로필", "Profile");
        return (
          <Row
            key={a.kind}
            dim={!here}
            icon={<AgentIcon kind={a.kind} />}
            label={a.name}
            chip={
              n > 0 ? (
                <Badge variant="successStatic" size="tag">
                  {L("설치", "Installed")} {n}
                </Badge>
              ) : undefined
            }
            sub={here ? scope : L("없음", "None")}
            control={
              busy === `agent:${a.kind}` ? (
                <Spin />
              ) : n > 0 ? (
                <Button variant="outline" size="md" className="text-destructive" disabled={!!busy} onClick={() => send({ do: "remove_agent", agent: a.kind })}>
                  {L("제거", "Remove")}
                </Button>
              ) : here ? (
                <Button variant="outline" size="md" disabled={!!busy} onClick={() => send({ do: "install_agent", agent: a.kind })}>
                  {L("설치", "Install")}
                </Button>
              ) : undefined
            }
          />
        );
      })}
      {rows.some((a) => !(a.found || a.kind === "claude")) && (
        <Row
          dim
          icon={<ForwardedIconComponent name="CircleOff" className="h-4 w-4 shrink-0 text-muted-foreground" />}
          label={L("이 기기에 없음", "Not on this device")}
          control={
            <span className="flex items-center gap-2">
              {rows
                .filter((a) => !(a.found || a.kind === "claude"))
                .map((a) => (
                  <span key={a.kind} title={a.name} className="opacity-60">
                    <AgentIcon kind={a.kind} />
                  </span>
                ))}
            </span>
          }
        />
      )}
    </Section>
  );
}

function Installs({ d }: { d: HooksData }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!d.busy) setArmed(false);
  }, [d.busy, d.installs.length]);
  return (
    <Section
      title={
        <>
          {L("설치", "Install")}
          <Badge variant="secondaryStatic" size="tag" className="tabular-nums">
            {d.installs.length}
          </Badge>
        </>
      }
      action={
        d.installs.length > 0 ? (
          d.busy === "reset" ? (
            <Spin />
          ) : (
            <Button variant="destructive" size="md" disabled={!!d.busy} onClick={() => (armed ? send({ do: "reset" }) : setArmed(true))}>
              {armed ? L("초기화 확인", "Confirm reset") : L("초기화", "Reset")}
            </Button>
          )
        ) : undefined
      }
    >
      {d.installs.length === 0 && <Row label={L("설치 없음", "Nothing installed")} dim />}
      {d.installs.map((i) => {
        const s = SCOPE[i.at];
        return (
          <Row
            key={i.file}
            icon={<AgentIcon kind={i.agent} />}
            label={i.agent_name}
            chip={
              <span className="flex items-center gap-1">
                <Badge variant="secondaryStatic" size="tag" className="gap-1">
                  <ForwardedIconComponent name={s.icon} className="h-3 w-3" />
                  {s.label}
                </Badge>
                <TrustChip i={i} />
              </span>
            }
            sub={
              <span className="font-mono" title={i.file}>
                {i.place} · {host(i.engine)} · {ago(i.installed_at)}
              </span>
            }
            control={
              d.busy === i.file ? (
                <Spin />
              ) : (
                <span className="flex items-center gap-1">
                  <TrustButton i={i} busy={d.busy} />
                  <Button variant="ghost" size="md" className="text-destructive" disabled={!!d.busy} onClick={() => send({ do: "remove", file: i.file })}>
                    {L("제거", "Remove")}
                  </Button>
                </span>
              )
            }
          />
        );
      })}
    </Section>
  );
}

function Pick({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: [string, string][]; label: string }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-[260px]" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([v, l]) => (
          <SelectItem key={v} value={v}>
            {l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A setup made by hand: any agent, any engine, any scope it takes. */
function NewSetup({ d }: { d: HooksData }) {
  const [kind, setKind] = useState("claude");
  const agent = d.agents.find((a) => a.kind === kind);
  const scopes: Scope[] = !agent || kind === "claude" ? ["device", "all", "folder"] : agent.per_folder ? ["all", "folder"] : ["profile"];
  const [scope, setScope] = useState<Scope>("all");
  const [server, setServer] = useState(d.engine);
  const [key, setKey] = useState("");
  useEffect(() => {
    if (!scopes.includes(scope)) setScope(scopes[0]);
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setServer((s) => s || d.engine), [d.engine]);
  const h = d.health && host(d.health.server) === host(server) ? d.health : null;
  const ready = !d.busy && server.trim() !== "" && scopes.includes(scope) && (scope !== "folder" || !!d.folder);
  return (
    <Section
      title={L("직접 설치", "Install by hand")}
      action={
        <>
          {d.note?.at === "setup" && <Note ok={d.note.ok} text={d.note.text} />}
          <Button size="md" disabled={!ready} loading={d.busy === "install"} onClick={() => send({ do: "install", agent: kind, scope, server: server.trim(), key: key.trim() })}>
            {L("설치", "Install")}
          </Button>
        </>
      }
    >
      <Row
        label={L("에이전트", "Agents")}
        control={<Pick value={kind} onChange={setKind} label={L("에이전트", "Agents")} options={d.agents.filter((a) => a.found || a.kind === "claude").map((a) => [a.kind, a.name])} />}
      />
      <Row label={L("범위", "Scope")} control={<Pick value={scope} onChange={(v) => setScope(v as Scope)} label={L("범위", "Scope")} options={scopes.map((s) => [s, SCOPE[s].label])} />} />
      {scope === "folder" && (
        <Row
          label={L("폴더", "Folder")}
          sub={<span className="font-mono">{d.folder ?? L("선택 안 됨", "None picked")}</span>}
          control={
            <Button variant="outline" size="md" disabled={!!d.busy} onClick={() => send({ do: "pick" })}>
              {L("선택", "Choose")}
            </Button>
          }
        />
      )}
      <Row
        label={L("엔진 주소", "Engine address")}
        chip={h ? <Badge variant={h.ok ? "successStatic" : "errorStatic"} size="tag">{h.ok ? `${h.ms}ms` : L("응답 없음", "No answer")}</Badge> : undefined}
        control={
          <Input
            value={server}
            onChange={(e) => setServer(e.target.value)}
            placeholder="https://engine.example"
            className="w-[260px] font-mono"
            onBlur={() => server.trim() && send({ do: "check", server: server.trim() })}
          />
        }
      />
      {scope !== "device" && (
        <Row
          label={L("WithHuman 키", "WithHuman key")}
          control={<Input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={L("whk_… (선택)", "whk_… (optional)")} className="w-[260px]" />}
        />
      )}
    </Section>
  );
}

export default function HooksPage() {
  useAppPage("hooks");
  const d = useWithHuman().views.hooks ?? null;
  return (
    <div className="flex w-full flex-col gap-6">
      <SettingsPageHeader title={L("훅", "Hooks")} description="" />
      {d ? (
        <div className="flex w-full flex-col gap-6 pb-8">
          <Machine d={d} />
          <Agents d={d} />
          <Installs d={d} />
          <NewSetup d={d} />
        </div>
      ) : (
        <Loading />
      )}
    </div>
  );
}
