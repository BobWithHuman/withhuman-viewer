// Settings as the record draws a session: this Mac, the agents its hooks are in, the engine they
// report to and Jev, as Langflow's own nodes (GenericNode, the record's `withhuman.body` rows and
// top-right word) on a canvas, wired as events travel: Mac -> agent (its hook) -> engine -> Jev. A
// wire that is in place is drawn, one that is not is a dashed grey line to a dimmed node. A node
// pressed opens its controls in the panel on the right, where the record shows a step's detail.
// Same messages as Settings › 훅 and › 엔진 (`{page:"hooks"|"engine", do}`); the app sends both
// views while this page is open (`{do:"page", page:"setup"}`).

import { openTrial } from "../tour/store";
import { L } from "../i18n/lang";
import type { Edge, Node } from "@xyflow/react";
import { useEffect, useMemo, useState } from "react";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs-button";
import { useCustomNavigate } from "@/customization/hooks/use-custom-navigate";
import { type EngineData, type HookAgent, type HooksData, send, useWithHuman } from "../bridge";
import { type JevSource, localJevOk } from "../onboard/data";
import { AGENT_ICON } from "./agent-icon";
import { stalled, TrustButton, TrustChip, waiting } from "./codex-trust";
import { type Mode, MODES, modeOf } from "./mode";
import { Spin } from "./settings-parts";
import { Board, GAP, Head, Line, ModeTabs, node, On, Part, PART, PartState, wire, X } from "./setup-parts";

const hooks = (m: Record<string, unknown>) => send({ page: "hooks", ...m });
const engine = (m: Record<string, unknown>) => send({ page: "engine", ...m });

type Pick = "mac" | "engine" | "jev" | `agent:${string}`;
const here = (a: HookAgent) => a.found || a.kind === "claude";
const base = (p: string) => p.split("/").filter(Boolean).pop() ?? p;

/** The setup as nodes and wires. */
function picture(h: HooksData, g: EngineData) {
  const agents = h.agents.filter(here);
  const count = (kind: string) => h.installs.filter((i) => i.agent === kind).length;
  // An agent whose hooks are in but not run (Codex's, not trusted in it) sends nothing on.
  const runs = (kind: string) => count(kind) > 0 && !h.installs.some((i) => i.agent === kind && stalled(i));
  const word = (kind: string) => {
    const mine = h.installs.filter((i) => i.agent === kind);
    if (mine.some(stalled)) return { label: L("신뢰 필요", "Trust needed"), tone: "deny" as const };
    if (mine.some(waiting)) return { label: L("폴더 신뢰 대기", "Folder trust pending"), tone: "review" as const };
    return undefined;
  };
  const up = g.parts.filter((p) => p.up).length;
  const all = up === g.parts.length;
  const mode = MODES.find((m) => m.value === modeOf(g.mode))!;
  const mid = ((agents.length - 1) * GAP) / 2;
  const nodes: Node[] = [
    node("mac", h.machine.name, "Laptop", 0, mid, [{ k: "OS", v: h.machine.os }, { k: L("훅", "Hooks"), v: L(`${h.installs.length}곳`, `${h.installs.length} places`) }], null, L("훅", "Hooks")),
    ...agents.map((a, i) => {
      const n = count(a.kind);
      const where = h.installs.filter((x) => x.agent === a.kind).map((x) => (x.at === "all" ? L("모든 폴더", "All folders") : x.at === "folder" ? base(x.place) : x.place));
      return node(
        `agent:${a.kind}`, a.name, AGENT_ICON[a.kind] ?? "Bot", X, i * GAP,
        n ? [{ k: L("범위", "Scope"), v: where.join(" · ") }] : [{ k: L("범위", "Scope"), v: a.per_profile ? L("프로필", "Profile") : L("모든 폴더 · 폴더", "All folders · folders") }],
        L("훅", "Hooks"), L("이벤트", "Events"), n ? word(a.kind) : { label: L("꺼짐", "Off"), tone: "caution" },
      );
    }),
    node("engine", L("이 기기 엔진", "This Mac's engine"), "ShieldCheck", 2 * X, mid, [{ k: L("동작", "Mode"), v: mode.label }, { k: L("판정", "Verdict"), v: g.jev ? "Jev" : L("이 기기 규칙", "This device's rules") }], L("이벤트", "Events"), L("질문", "Asks"), all ? undefined : { label: `${g.parts.length - up}곳 멈춤`, tone: "deny" }),
    node("jev", "Jev", "Sparkles", 3 * X, mid, [{ k: L("모델", "Model"), v: g.model }, g.jev_url ? { k: L("주소", "Address"), v: g.jev_url.replace(/^https?:\/\//, "") } : { k: L("키", "Key"), v: g.has_key ? L("저장됨", "Saved") : L("없음", "None") }], L("질문", "Asks"), null, !g.jev ? { label: L("꺼짐", "Off"), tone: "caution" } : !g.has_key ? { label: L("키 없음", "No key"), tone: "review" } : undefined),
  ];
  const edges: Edge[] = [
    ...agents.flatMap((a) => [wire("mac", `agent:${a.kind}`, count(a.kind) > 0), wire(`agent:${a.kind}`, "engine", runs(a.kind) && all)]),
    wire("engine", "jev", g.jev && g.has_key && all),
  ];
  const dim = [...agents.filter((a) => !count(a.kind)).map((a) => `agent:${a.kind}`), ...(g.jev ? [] : ["jev"])];
  return { nodes, edges, dim };
}

// --- the panel --------------------------------------------------------------------------------

function MacPanel({ h }: { h: HooksData }) {
  const ok = !!h.health?.ok;
  return (
    <>
      <Head icon="Laptop" name={h.machine.name} chip={h.installs.some(stalled) ? <Badge variant="errorStatic" size="tag">{L("신뢰 필요", "Trust needed")}</Badge> : <On on={h.installs.length > 0} yes={L("보호됨", "Protected")} no={L("훅 없음", "No hooks")} />} />
      <Separator />
      <Part label={L("기기", "Device")}>
        <Line k="OS" v={h.machine.os} />
        <Line k={L("엔진 응답", "Engine answer")} v={h.health ? (ok ? `${h.health.ms ?? "–"}ms` : <span className="text-destructive">{h.health.error ?? L("없음", "None")}</span>) : "–"} />
      </Part>
      <Separator />
      <Part label={`${L("훅", "Hooks")} ${h.installs.length}`} right={<Button variant="outline" size="xs" disabled={!!h.busy} loading={h.busy === "all"} onClick={() => hooks({ do: "install_all" })}>{L("전부 설치", "Install all")}</Button>}>
        <div className="flex flex-col gap-1.5">
          {h.installs.map((i) => <Where key={i.file} h={h} i={i} agent />)}
        </div>
      </Part>
      <Separator />
      <Part label={L("다시 확인", "Check again")} right={<Button variant="outline" size="xs" onClick={() => hooks({ do: "check", server: h.engine })}>{L("확인", "Check")}</Button>} />
    </>
  );
}

/** Where an agent's hooks are: every folder, a folder, or its profile, as rows. */
function Where({ h, i, agent }: { h: HooksData; i: HooksData["installs"][number]; agent?: boolean }) {
  const place = i.at === "all" ? L("모든 폴더", "All folders") : i.at === "folder" ? base(i.place) : i.at === "device" ? L("기기 전체", "Whole device") : L("프로필", "Profile");
  // On the Mac's panel, every agent's together: which agent, then where.
  const icon = agent ? (AGENT_ICON[i.agent] ?? "Bot") : i.at === "all" ? "Globe" : i.at === "folder" ? "Folder" : i.at === "device" ? "Building2" : "UserRound";
  const name = agent ? `${i.agent_name} · ${place}` : place;
  const sub = (i.at === "folder" ? i.place : i.file).replace(/^\/Users\/[^/]+/, "~");
  return (
    <div className="flex items-center gap-2.5 rounded-md border border-border px-2.5 py-2" data-testid={`where-${i.agent}`}>
      <ForwardedIconComponent name={icon} className="h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-medium">{name}</span>
          <TrustChip i={i} />
        </span>
        <span className="truncate font-mono text-[11px] text-muted-foreground" title={sub}>
          {sub}
        </span>
      </div>
      {h.busy !== i.file && <TrustButton i={i} busy={h.busy} size="xs" />}
      {i.removable && (
        h.busy === i.file ? <Spin /> : (
          <Button variant="ghost" size="iconSm" className="h-6 w-6 shrink-0" aria-label={L("빼기", "Remove")} disabled={!!h.busy} onClick={() => hooks({ do: "remove", file: i.file })}>
            <ForwardedIconComponent name="X" className="h-3.5 w-3.5" />
          </Button>
        )
      )}
    </div>
  );
}

function AgentPanel({ h, a }: { h: HooksData; a: HookAgent }) {
  const mine = h.installs.filter((i) => i.agent === a.kind);
  const busy = h.busy === `agent:${a.kind}`;
  // Claude Code and the per-folder agents: every folder, and folders added one by one.
  const either = a.kind === "claude" || a.per_folder;
  const everywhere = mine.some((i) => i.at === "all");
  // 폴더 추가: the folder picker first, then this agent installed into what was picked.
  const [adding, setAdding] = useState(false);
  const [before, setBefore] = useState<string | null>(null);
  useEffect(() => {
    if (adding && h.folder && h.folder !== before) {
      setAdding(false);
      hooks({ do: "install_agent", agent: a.kind, path: h.folder });
    }
  }, [adding, h.folder, before, a.kind]);
  return (
    <>
      <Head icon={AGENT_ICON[a.kind] ?? "Bot"} name={a.name} chip={<On on={mine.length > 0} yes={`${L("설치", "Installed")} ${mine.length}`} no={L("꺼짐", "Off")} />} />
      <Separator />
      <Part
        label={`${L("적용된 곳", "Applied to")} ${mine.length}`}
        right={
          busy ? <Spin /> : either ? (
            <>
              {!everywhere && (
                <Button variant="outline" size="xs" disabled={!!h.busy} onClick={() => hooks({ do: "install_agent", agent: a.kind, every: true })}>
                  <ForwardedIconComponent name="Globe" className="h-3.5 w-3.5" />
                  {L("모든 폴더", "All folders")}
                </Button>
              )}
              <Button variant="outline" size="xs" disabled={!!h.busy} onClick={() => { setBefore(h.folder); setAdding(true); hooks({ do: "pick" }); }}>
                <ForwardedIconComponent name="FolderPlus" className="h-3.5 w-3.5" />
                {L("폴더 추가", "Add folder")}
              </Button>
            </>
          ) : !mine.length ? (
            <Button size="xs" disabled={!!h.busy} onClick={() => hooks({ do: "install_agent", agent: a.kind })}>{L("설치", "Install")}</Button>
          ) : null
        }
      >
        {mine.length ? (
          <div className="flex flex-col gap-1.5">
            {[...mine].sort((x, y) => (x.at === "all" ? -1 : 0) - (y.at === "all" ? -1 : 0)).map((i) => <Where key={i.file} h={h} i={i} />)}
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">–</span>
        )}
      </Part>
    </>
  );
}

function EnginePanel({ g }: { g: EngineData }) {
  const [mode, setMode] = useState<Mode>(modeOf(g.mode));
  const [armed, setArmed] = useState(false);
  useEffect(() => setMode(modeOf(g.mode)), [g.mode]);
  const busy = g.status.state === "busy";
  const up = g.parts.filter((p) => p.up).length;
  return (
    <>
      <Head icon="ShieldCheck" name={L("이 기기 엔진", "This Mac's engine")} chip={<Badge variant={up === g.parts.length ? "successStatic" : "errorStatic"} size="tag">{up === g.parts.length ? L("켜짐", "On") : `${up}/${g.parts.length}`}</Badge>} />
      <Separator />
      <Part
        label={L("동작", "Mode")}
        right={mode !== modeOf(g.mode) && <Button size="xs" loading={busy} onClick={() => engine({ do: "apply", jev: g.jev, key: "", model: g.model, mode })}>{L("적용", "Apply")}</Button>}
      >
        <ModeTabs value={mode} onChange={setMode} disabled={busy} />
      </Part>
      <Separator />
      <Part label={L("구성", "Parts")} right={<Button variant="outline" size="xs" onClick={() => engine({ do: "logs" })}><ForwardedIconComponent name="ScrollText" className="h-3.5 w-3.5" />{L("로그", "Logs")}</Button>}>
        {g.parts.map((p) => (
          <Line key={p.name} k={PART[p.name] ?? p.name} v={<PartState up={p.up} />} />
        ))}
      </Part>
      <Separator />
      <Part label={L("체험", "Try it")} right={<Button variant="outline" size="xs" disabled={busy} onClick={() => { openTrial(); engine({ do: "try" }); }}><ForwardedIconComponent name="FlaskConical" className="h-3.5 w-3.5" />{L("실행", "Run")}</Button>} />
      <Separator />
      <Part label={L("모두 제거", "Remove everything")} right={<Button variant="destructive" size="xs" disabled={busy} onClick={() => (armed ? engine({ do: "remove" }) : setArmed(true))}>{armed ? L("제거 확인", "Confirm remove") : L("제거", "Remove")}</Button>} />
    </>
  );
}

function JevPanel({ g }: { g: EngineData }) {
  const [jev, setJev] = useState(g.jev);
  const [key, setKey] = useState("");
  const [model, setModel] = useState(g.model);
  const [source, setSource] = useState<JevSource>(g.jev_url ? "local" : "api");
  const [url, setUrl] = useState(g.jev_url ?? "");
  useEffect(() => setJev(g.jev), [g.jev]);
  useEffect(() => setModel(g.model), [g.model]);
  useEffect(() => {
    setSource(g.jev_url ? "local" : "api");
    setUrl(g.jev_url ?? "");
  }, [g.jev_url]);
  const busy = g.status.state === "busy";
  const local = source === "local";
  const urlBad = url.trim() !== "" && !localJevOk(url);
  const changed = jev !== g.jev || key.trim() !== "" || model !== g.model || (local ? url.trim() : "") !== (g.jev_url ?? "");
  const blocked = jev && (local ? !localJevOk(url) : !(g.has_key && !g.jev_url) && !key.trim());
  const models = g.models.includes(model) ? g.models : [...g.models, model];
  // A local Jev's own models, for the address typed.
  useEffect(() => {
    if (!local || !localJevOk(url)) return;
    const t = setTimeout(() => engine({ do: "local_models", url: url.trim() }), 400);
    return () => clearTimeout(t);
  }, [local, url]);
  return (
    <>
      <Head icon="Sparkles" name="Jev" chip={<Switch checked={jev} onCheckedChange={setJev} disabled={busy} aria-label="Jev" />} />
      <Separator />
      <Part label={L("연결", "Connection")}>
        <Tabs value={source} onValueChange={(v) => setSource(v as JevSource)}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="api" disabled={busy || !jev} className="text-xs">Jev API</TabsTrigger>
            <TabsTrigger value="local" disabled={busy || !jev} className="text-xs" data-testid="settings-jev-local">{L("로컬 Jev", "Local Jev")}</TabsTrigger>
          </TabsList>
        </Tabs>
      </Part>
      <Separator />
      {local ? (
        <>
          <Part label={L("주소", "Address")}>
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://127.0.0.1:8000" disabled={busy || !jev} aria-invalid={urlBad} className={urlBad ? "border-destructive font-mono" : "font-mono"} data-testid="settings-jev-url" />
          </Part>
          <Separator />
          <Part label={L("모델", "Model")}>
            <Select value={model} onValueChange={setModel} disabled={busy || !jev}>
              <SelectTrigger aria-label={L("모델", "Model")} data-testid="settings-jev-local-model"><SelectValue /></SelectTrigger>
              <SelectContent>{models.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
            </Select>
          </Part>
          <Separator />
        </>
      ) : (
        <>
          <Part label={L("API 키", "API key")} right={g.has_key && !g.jev_url && <Badge variant="successStatic" size="tag">{L("저장됨", "Saved")}</Badge>}>
            <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={g.has_key && !g.jev_url ? "••••••••" : "jev_…"} disabled={busy || !jev} />
          </Part>
          <Separator />
          <Part label={L("모델", "Model")}>
            <Select value={model} onValueChange={setModel} disabled={busy || !jev}>
              <SelectTrigger aria-label={L("모델", "Model")}><SelectValue /></SelectTrigger>
              <SelectContent>{models.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
            </Select>
          </Part>
          <Separator />
        </>
      )}
      <Part label={L("보내는 것", "What is sent")} right={<span className="text-xs text-muted-foreground">{L("비밀값 가림", "Secrets masked")}</span>}>
        <div className="flex flex-wrap gap-1.5">
          {[L("요청 프롬프트", "Request prompt"), L("의도", "Intent"), L("호출 내용", "Call contents"), L("도구 결과 문단", "Tool result paragraphs"), L("파일 변경 줄", "Changed file lines"), L("실행할 코드", "Code to run")].map((x) => <Badge key={x} variant="secondaryStatic" size="tag">{x}</Badge>)}
        </div>
      </Part>
      {changed && (
        <div className="mt-auto border-t p-3">
          {g.status.state === "err" && g.status.text && <div className="mb-2 truncate text-xs text-destructive" title={g.status.text}>{g.status.text}</div>}
          <Button className="w-full" loading={busy} disabled={blocked} onClick={() => engine({ do: "apply", jev, key: local ? "" : key.trim(), url: local ? url.trim() : "", model, mode: g.mode })}>{L("적용 · 다시 시작", "Apply · restart")}</Button>
        </div>
      )}
    </>
  );
}

// --- the page ---------------------------------------------------------------------------------

export default function SetupCanvas({ start = "engine" }: { start?: Pick }) {
  const { views } = useWithHuman();
  const navigate = useCustomNavigate();
  const current = useWithHuman().record?.shell?.current;
  const h = views.hooks ?? null;
  const g = views.engine ?? null;
  const [pick, setPick] = useState<Pick>(start);
  // /settings/hooks and /settings/engine are this one canvas: moving between them picks anew.
  useEffect(() => setPick(start), [start]);
  useEffect(() => {
    send({ do: "page", page: "setup" });
    return () => send({ do: "page", page: "record" });
  }, []);
  const pic = useMemo(() => (h && g ? picture(h, g) : null), [h, g]);
  const agent = pick.startsWith("agent:") ? h?.agents.find((a) => `agent:${a.kind}` === pick) : undefined;
  const back = (
    // The whole pill goes back to the record, its name as much as its arrow.
    <button
      type="button"
      className="flex items-center gap-1 rounded-lg border bg-background p-1 shadow-sm transition-colors hover:bg-muted"
      aria-label={L("기록", "Record")}
      data-testid="settings-back"
      onClick={() => navigate(current ? `/flow/${current}` : "/all")}
    >
      <span className="flex h-8 w-8 items-center justify-center">
        <ForwardedIconComponent name="ArrowLeft" className="h-4 w-4" />
      </span>
      <span className="px-1.5 pr-2 text-sm font-medium">{L("설정", "Settings")}</span>
    </button>
  );
  const panel = !h || !g ? (
    <div className="flex flex-1 items-center justify-center"><Spin /></div>
  ) : pick === "mac" ? (
    <MacPanel h={h} />
  ) : agent ? (
    <AgentPanel h={h} a={agent} />
  ) : pick === "jev" ? (
    <JevPanel g={g} />
  ) : (
    <EnginePanel g={g} />
  );
  return <Board testid="setup-canvas" nodes={pic?.nodes ?? []} edges={pic?.edges ?? []} dim={pic?.dim ?? []} pick={pick} onPick={(id) => setPick(id as Pick)} over={back} panel={panel} />;
}
