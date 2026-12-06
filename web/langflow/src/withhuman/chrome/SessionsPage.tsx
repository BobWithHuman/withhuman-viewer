// The flows list page (`/all`, `/all/folder/<id>`, `/flows`) as the recorded sessions' overview,
// drawn with the parts of Langflow's own list page (src/pages/MainPage: HomePage's header, its
// tab bar, its search field and list/grid switch, ListComponent's card rows, EmptyFolder's empty
// state). No session list on the left here: the overview's own list is the sessions (the flow
// page has SessionSidebar, folded by default).
//
// No project, template, import or flow actions: the one fixed project is 기록 and its flows are the
// app's sessions (read-only). The rows come straight from `shell.sessions`.

import { openTrial } from "../tour/store";
import { AgentIcon, agentName } from "./agent-icon";
import { TryMark } from "../tour/TryMark";
import { L } from "../i18n/lang";
import { useEffect, useMemo, useState } from "react";
import { Outlet, useSearchParams } from "react-router-dom";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import LoadingComponent from "@/components/common/loadingComponent";
import ShadTooltip from "@/components/common/shadTooltipComponent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SidebarProvider } from "@/components/ui/sidebar";
import { ENABLE_NEW_SIDEBAR } from "@/customization/feature-flags";
import { useCustomNavigate } from "@/customization/hooks/use-custom-navigate";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { useIsMobile } from "@/hooks/use-mobile";
import { FlowSearchProvider } from "@/pages/FlowPage/components/flowSidebarComponent";
import { cn } from "@/utils/utils";
import { send, type Shell, type ShellSession, useWithHuman } from "../bridge";
import { ago } from "../flow/sessions";
import { flowPath, PAGES } from "./app";
import { everyIn, type Folder, folders, SortMenu, useSessionSort } from "./folders";
import { CompareView } from "../compare/CompareView";
import { comparePath, useComparePicks } from "../compare/store";
import { dayKey, dayLabel, folderOf, OverviewCharts } from "../viz/OverviewCharts";

/** The overview's routes inside the same frame as the flow page: our session list on the left. */
export function SessionsLayout() {
  const isMobile = useIsMobile();
  return (
    <div className="flow-page-positioning">
      <div className="flex h-full overflow-hidden">
        <SidebarProvider width="20rem" defaultOpen={!isMobile} segmentedSidebar={ENABLE_NEW_SIDEBAR}>
          <FlowSearchProvider>
            <main className="flex min-w-0 flex-1 overflow-hidden">
              <div className="relative mx-auto flex h-full w-full flex-col overflow-hidden">
                <Outlet />
              </div>
            </main>
          </FlowSearchProvider>
        </SidebarProvider>
      </div>
    </div>
  );
}

type Filter = "all" | "denied" | "review";
const FILTERS: { id: Filter; label: string; test: (s: ShellSession) => boolean }[] = [
  { id: "all", get label() { return L("전체", "All"); }, test: () => true },
  { id: "denied", get label() { return L("차단", "Blocked"); }, test: (s) => s.denied > 0 },
  { id: "review", get label() { return L("확인", "Asked"); }, test: (s) => s.review > 0 },
];

/** Opens the engine's settings: a page here for the app's own engine, else the app's sheet. */
export function useOpenEngine(shell?: Shell) {
  const navigate = useCustomNavigate();
  return () => (shell?.own ? navigate(PAGES.engine) : send({ do: "settings" }));
}

/** ListComponent's swatch tile, only when the engine stopped something in the session (차단 red,
 * 확인 amber); else its slot is kept empty so the titles line up, as in the session list. */
function Swatch({ s }: { s: ShellSession }) {
  if (s.denied <= 0 && s.review <= 0) return <div className="h-8 w-8 shrink-0" aria-hidden="true" />;
  const [icon, tone] = s.denied > 0 ? ["OctagonX", "bg-error-background text-error-foreground"] : ["CircleAlert", "bg-accent-amber text-accent-amber-foreground"];
  return (
    <div className={cn("flex items-center justify-center rounded-lg p-1.5", tone)}>
      <ForwardedIconComponent name={icon} aria-hidden="true" className="flex h-5 w-5 items-center justify-center" />
    </div>
  );
}

function Counts({ s }: { s: { denied: number; review: number } }) {
  return (
    <>
      {s.denied > 0 && (
        <Badge variant="errorStatic" size="tag" className="shrink-0 tabular-nums">
          {L("차단", "Blocked")} {s.denied}
        </Badge>
      )}
      {s.review > 0 && (
        <Badge variant="secondaryStatic" size="tag" className="shrink-0 bg-accent-amber tabular-nums text-accent-amber-foreground">
          {L("확인", "Asked")} {s.review}
        </Badge>
      )}
    </>
  );
}

const Live = () => <i aria-label={L("실행 중", "Running")} className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent-emerald-foreground" />;

/** One session as ListComponent's row (list view) or card (grid view). */
function SessionCard({ s, grid, open }: { s: ShellSession; grid: boolean; open: (id: string) => void }) {
  const folder = s.folder?.split("/").filter(Boolean).pop();
  const picked = useComparePicks((p) => p.ids.includes(s.id));
  const toggle = useComparePicks((p) => p.toggle);
  return (
    <Card
      className={cn(
        "group relative flex cursor-pointer rounded-lg bg-background shadow-none hover:bg-muted",
        grid ? "flex-col gap-3 border px-4 py-3" : "flex-row justify-between border-none px-4 py-3",
      )}
      data-testid="list-card"
    >
      <button
        type="button"
        className="absolute inset-0 z-0 rounded-lg focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-2"
        onClick={() => open(s.id)}
        aria-label={s.title}
        data-testid={`session-card-${s.id}`}
      />
      <div className="pointer-events-none relative z-10 flex min-w-0 items-center gap-3">
        {/* withhuman: picked for 비교 (two at a time). */}
        <span
          className={cn("pointer-events-auto flex h-5 w-5 shrink-0 items-center justify-center transition-opacity", !picked && "opacity-0 group-hover:opacity-100")}
          onClick={(e) => e.stopPropagation()}
        >
          <Checkbox checked={picked} onCheckedChange={() => toggle(s.id)} aria-label={L("비교 선택", "Pick to compare")} data-testid={`compare-pick-${s.id}`} />
        </span>
        <Swatch s={s} />
        <div className="flex min-w-0 flex-col justify-start">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="truncate text-sm font-semibold">{s.title}</span>
            {s.live && <Live />}
          </div>
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {s.agent && (
              <span className="flex shrink-0 items-center gap-1" data-testid={`session-agent-${s.id}`}>
                <AgentIcon kind={s.agent} className="h-3.5 w-3.5" />
                {agentName(s.agent)}
              </span>
            )}
            {s.agent && <span aria-hidden="true">·</span>}
            {folder && <span className="truncate">{folder}</span>}
            {folder && <span aria-hidden="true">·</span>}
            <span className="shrink-0">{ago(s.at)}</span>
          </div>
        </div>
      </div>
      <div className={cn("pointer-events-none relative z-10 flex items-center gap-1.5", grid ? "pl-[3.25rem]" : "ml-5 shrink-0")}>
        <Counts s={s} />
        <span className="ml-1 flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
          <ForwardedIconComponent name="Wrench" className="h-3.5 w-3.5" aria-hidden="true" />
          {s.calls}
        </span>
      </div>
    </Card>
  );
}

const OPEN_KEY = "withhuman.pageFolders";
const readOpen = (): Record<string, boolean> => {
  try {
    return JSON.parse(localStorage.getItem(OPEN_KEY) ?? "{}");
  } catch {
    return {};
  }
};

/** A working folder of the list: its header (name, sessions, 차단 / 확인) folds its sessions and
 * the folders inside it; open unless the person closed it, and always while searching. */
function FolderSection({ f, grid, open, shown, toggle, all, depth = 0 }: { f: Folder; grid: boolean; open: (id: string) => void; shown: Record<string, boolean>; toggle: (key: string, now: boolean) => void; all: boolean; depth?: number }) {
  const every = everyIn(f);
  const sum = { denied: every.reduce((n, s) => n + s.denied, 0), review: every.reduce((n, s) => n + s.review, 0) };
  const isOpen = all || (shown[f.key] ?? true);
  return (
    <section className={cn(depth === 0 ? "mt-4" : "mt-2 border-l pl-3")} aria-label={f.label} data-testid={`page-folder-${f.label}`}>
      <button
        type="button"
        onClick={() => toggle(f.key, !isOpen)}
        aria-expanded={isOpen}
        className="flex w-full items-center gap-1.5 rounded-md px-1 py-1 text-left text-xs hover:bg-muted"
      >
        <ForwardedIconComponent name="ChevronRight" className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")} aria-hidden="true" />
        <ForwardedIconComponent name={isOpen ? "FolderOpen" : "Folder"} className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 truncate font-medium text-foreground">{f.label}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {L("세션", "Sessions")} {every.length}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          <Counts s={sum} />
        </span>
      </button>
      {isOpen && (
        <>
          {f.subs.map((x) => (
            <FolderSection key={x.key} f={x} grid={grid} open={open} shown={shown} toggle={toggle} all={all} depth={depth + 1} />
          ))}
          {f.sessions.length > 0 && (
            <div className={cn("pt-1", grid ? "grid grid-cols-1 gap-1 md:grid-cols-2 lg:grid-cols-3" : "flex flex-col gap-1")}>
              {f.sessions.map((s) => (
                <SessionCard key={s.id} s={s} grid={grid} open={open} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** EmptyFolder's empty state (Langflow's list page) with WithHuman's ways out. The app's own
 *  engine down without being turned off is started at once (켜는 중 meanwhile); with no
 *  session yet, the tour begins on 체험 (tour/TryMark). */
function Empty({ shell }: { shell?: Shell }) {
  const navigate = useCustomNavigate();
  const openEngine = useOpenEngine(shell);
  const up = !!shell?.engine.up;
  const down = !up && !!shell?.own && shell.engine.reason === "off" && shell.engine.paused !== true;
  const [starting, setStarting] = useState(false);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!down || asked) return;
    setAsked(true);
    setStarting(true);
    send({ do: "start" });
    const t = window.setTimeout(() => setStarting(false), 30_000);
    return () => window.clearTimeout(t);
  }, [down, asked]);
  const [tryButton, setTryButton] = useState<HTMLButtonElement | null>(null);
  const waking = starting && !up;
  return (
    <div className="m-0 flex w-full justify-center">
      <div className="absolute top-1/2 flex w-full -translate-y-1/2 flex-col items-center justify-center gap-2">
        {up ? (
          <ForwardedIconComponent name="Workflow" className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
        ) : waking ? (
          <ForwardedIconComponent name="Loader2" className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
        ) : (
          <i className="h-2.5 w-2.5 rounded-full bg-destructive" aria-hidden="true" />
        )}
        <h3 className="pb-5 pt-3 font-chivo text-2xl font-semibold" data-testid="mainpage_title">
          {up ? L("세션 없음", "No sessions") : waking ? L("엔진 켜는 중", "Starting the engine") : shell?.engine.label ?? L("엔진", "Engine")}
        </h3>
        {!waking && (
          <div className="flex items-center gap-2">
            {up && shell?.own && (
              <Button ref={setTryButton} variant="default" onClick={() => { openTrial(); send({ do: "try" }); }} data-testid="empty-try">
                <ForwardedIconComponent name="Play" aria-hidden="true" className="h-4 w-4" />
                <span className="whitespace-nowrap font-semibold">{L("체험", "Try it")}</span>
              </Button>
            )}
            {!up && <WayOut shell={shell} openEngine={openEngine} />}
            <Button variant="outline" onClick={() => navigate(PAGES.hooks)} data-testid="empty-hooks">
              <ForwardedIconComponent name="Webhook" aria-hidden="true" className="h-4 w-4" />
              <span className="whitespace-nowrap font-semibold">{L("훅", "Hooks")}</span>
            </Button>
          </div>
        )}
      </div>
      {/* Not under the first launch's setup, which the page draws over this list. */}
      {up && shell?.own && shell.page !== "onboard" && <TryMark target={tryButton} />}
    </div>
  );
}

/** The engine down while sessions are listed: its label and the way to its settings. */
function EngineDown({ shell }: { shell: Shell }) {
  const openEngine = useOpenEngine(shell);
  return (
    <div className="mb-4 flex items-center gap-2 rounded-lg border border-destructive/40 bg-error-background px-3 py-2 text-sm text-error-foreground">
      <i className="h-2 w-2 shrink-0 rounded-full bg-destructive" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate font-medium">{shell.engine.label}</span>
      <WayOut shell={shell} openEngine={openEngine} small />
    </div>
  );
}

/** The sessions overview: HomePage's header, tabs as the verdict filter, search, list/grid. */
export function SessionsOverview() {
  const shell = useWithHuman().record?.shell;
  const navigate = useCustomNavigate();
  const open = (id: string) => navigate(flowPath(id));
  const [filter, setFilter] = useState<Filter>("all");
  const [day, setDay] = useState<string | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [params] = useSearchParams();
  const picks = useComparePicks((p) => p.ids);
  const clearPicks = useComparePicks((p) => p.clear);
  const [view, setView] = useState<"list" | "grid">(() => {
    try {
      return localStorage.getItem("view") === "grid" ? "grid" : "list";
    } catch {
      return "list";
    }
  });
  const pickView = (v: "list" | "grid") => {
    setView(v);
    try {
      localStorage.setItem("view", v);
    } catch {}
  };
  useDocumentTitle(L("기록", "Record"));

  const sessions = useMemo(() => [...(shell?.sessions ?? [])].sort((a, b) => b.at - a.at), [shell?.sessions]);
  const k = search.trim().toLowerCase();
  const searched = useMemo(
    () => sessions.filter((s) => !k || s.title.toLowerCase().includes(k) || !!s.folder?.toLowerCase().includes(k)),
    [sessions, k],
  );
  // The charts' picks: a day, a folder.
  const found = useMemo(
    () => searched.filter((s) => (!day || dayKey(s.at) === day) && (!folder || folderOf(s) === folder)),
    [searched, day, folder],
  );
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, found.filter(f.test).length])) as Record<Filter, number>, [found]);
  const list = useMemo(() => found.filter(FILTERS.find((f) => f.id === filter)!.test), [found, filter]);
  const [sort] = useSessionSort();
  const tree = useMemo(() => folders(list, sort), [list, sort]);
  const [shown, setShown] = useState(readOpen);
  const toggle = (key: string, now: boolean) =>
    setShown((m) => {
      const next = { ...m, [key]: now };
      try {
        localStorage.setItem(OPEN_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  const none = sessions.length === 0;
  const resetAll = () => {
    setDay(null);
    setFolder(null);
    setFilter("all");
  };
  const chips = [
    ...(filter !== "all" ? [{ id: "verdict", label: FILTERS.find((f) => f.id === filter)!.label, off: () => setFilter("all") }] : []),
    ...(day ? [{ id: "day", label: dayLabel(day), off: () => setDay(null) }] : []),
    ...(folder ? [{ id: "folder", label: folder, off: () => setFolder(null) }] : []),
  ];

  const pair = params.get("compare")?.split(",").filter(Boolean);
  if (pair && pair.length === 2) return <CompareView a={pair[0]} b={pair[1]} />;

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto" data-testid="cards-wrapper">
      <div className="flex h-full w-full flex-col 3xl:container">
        <div className="flex flex-1 flex-col justify-start p-4">
          <div className="flex h-full flex-col justify-start">
            {!shell ? (
              <div className="flex flex-1 items-center justify-center">
                <LoadingComponent remSize={8} />
              </div>
            ) : none ? (
              <Empty shell={shell} />
            ) : (
              <>
                {shell && !shell.engine.up && <EngineDown shell={shell} />}
                <OverviewCharts
                  sessions={searched}
                  day={day}
                  folder={folder}
                  pickDay={setDay}
                  pickFolder={setFolder}
                />
                <div className="flex pb-4" role="tablist" aria-label={L("판정", "Verdict")}>
                  {FILTERS.map((f) => (
                    <Button
                      key={f.id}
                      unstyled
                      role="tab"
                      aria-selected={filter === f.id}
                      data-testid={`filter-${f.id}`}
                      onClick={() => setFilter(f.id)}
                      className={`border-b ${
                        filter === f.id
                          ? "border-b-2 border-foreground text-foreground"
                          : "border-border text-muted-foreground hover:text-foreground"
                      } text-nowrap px-2 pb-2 pt-1 text-mmd`}
                    >
                      <div className={cn("flex items-center gap-1.5", filter === f.id && "-mb-px")}>
                        {f.label}
                        <span className="tabular-nums text-muted-foreground">{counts[f.id]}</span>
                      </div>
                    </Button>
                  ))}
                  <div className="w-full border-b dark:border-border" />
                </div>
                <div className="flex justify-between">
                  <div className="flex w-full xl:w-5/12">
                    <Input
                      icon="Search"
                      data-testid="search-store-input"
                      type="text"
                      placeholder={L("검색", "Search")}
                      aria-label={L("세션 검색", "Search sessions")}
                      className="mr-2 !text-mmd"
                      inputClassName="!text-mmd"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                    <SortMenu className="mr-2 h-9 w-9 shrink-0" />
                    <div className="relative mr-2 flex h-fit rounded-lg border border-muted bg-muted">
                      <div
                        className={`absolute top-[2px] h-[32px] w-8 transform rounded-md bg-background shadow-md transition-transform duration-300 ${
                          view === "list" ? "left-[2px] translate-x-0" : "left-[6px] translate-x-full"
                        }`}
                      />
                      {(["list", "grid"] as const).map((v) => (
                        <ShadTooltip key={v} content={v === "list" ? L("목록", "List") : L("카드", "Cards")} side="bottom">
                          <Button
                            unstyled
                            size="icon"
                            className={`group relative z-10 m-[2px] flex-1 rounded-lg p-2 ${
                              view === v ? "text-foreground" : "text-muted-foreground hover:bg-muted"
                            }`}
                            onClick={() => pickView(v)}
                            aria-label={v === "list" ? L("목록", "List") : L("카드", "Cards")}
                            aria-pressed={view === v}
                          >
                            <ForwardedIconComponent
                              name={v === "list" ? "Menu" : "LayoutGrid"}
                              aria-hidden="true"
                              className="h-4 w-4 group-hover:text-foreground"
                            />
                          </Button>
                        </ShadTooltip>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                    {picks.length > 0 && (
                      <span className="flex items-center gap-1.5" data-testid="compare-bar">
                        <Badge variant="secondaryStatic" size="tag" className="cursor-pointer gap-1 tabular-nums" onClick={clearPicks}>
                          {L("선택", "Picked")} {picks.length}
                          <ForwardedIconComponent name="X" className="h-3 w-3" aria-hidden="true" />
                        </Badge>
                        <Button
                          variant="default"
                          size="sm"
                          className="h-7 gap-1.5"
                          disabled={picks.length < 2}
                          onClick={() => {
                            navigate(comparePath(picks[0], picks[1]));
                            clearPicks();
                          }}
                          data-testid="compare-open"
                        >
                          <ForwardedIconComponent name="Columns2" className="h-3.5 w-3.5" aria-hidden="true" />
                          {L("비교", "Compare")}
                        </Button>
                      </span>
                    )}
                    <span>{L("세션", "Sessions")} {list.length}</span>
                    <span>{L("호출", "Calls")} {list.reduce((n, s) => n + s.calls, 0)}</span>
                  </div>
                </div>
                {chips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-3" data-testid="filter-chips">
                    {chips.map((c) => (
                      <Badge
                        key={c.id}
                        variant="secondaryStatic"
                        size="tag"
                        className="cursor-pointer gap-1"
                        onClick={c.off}
                        data-testid={`chip-${c.id}`}
                      >
                        {c.label}
                        <ForwardedIconComponent name="X" className="h-3 w-3" aria-hidden="true" />
                      </Badge>
                    ))}
                    {chips.length > 1 && (
                      <Badge variant="outline" size="tag" className="cursor-pointer gap-1" onClick={resetAll} data-testid="chip-clear">
                        <ForwardedIconComponent name="RotateCcw" className="h-3 w-3" aria-hidden="true" />
                        {L("전체", "All")}
                      </Badge>
                    )}
                  </div>
                )}
                {tree.length === 0 ? (
                  <div className="pt-24 text-center text-sm text-secondary-foreground">{L("결과 없음", "No results")}</div>
                ) : (
                  tree.map((f) => <FolderSection key={f.key} f={f} grid={view === "grid"} open={open} shown={shown} toggle={toggle} all={!!k} />)
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default SessionsOverview;

/** The way out of an engine that does not answer, by why: no engine chosen -> the first launch;
 * the app's own off -> started here (then 설정 beside it); another out of reach -> its settings. */
function WayOut({ shell, openEngine, small }: { shell?: Shell; openEngine: () => void; small?: boolean }) {
  const [starting, setStarting] = useState(false);
  const reason = shell?.engine.reason;
  const size = small ? ({ variant: "outline", size: "sm", className: "h-7" } as const) : ({ variant: "default" } as const);
  if (reason === "unset")
    return (
      <Button {...size} onClick={() => send({ do: "setup" })} data-testid="engine-setup">
        <ForwardedIconComponent name="Server" aria-hidden="true" className="h-4 w-4" />
        <span className="whitespace-nowrap font-semibold">{L("엔진 설정", "Engine settings")}</span>
      </Button>
    );
  return (
    <>
      {reason === "off" && (
        <Button
          {...size}
          loading={starting}
          onClick={() => {
            setStarting(true);
            send({ do: "start" });
            window.setTimeout(() => setStarting(false), 8000);
          }}
          data-testid="engine-start"
        >
          <ForwardedIconComponent name="Play" aria-hidden="true" className="h-4 w-4" />
          <span className="whitespace-nowrap font-semibold">{L("엔진 시작", "Start engine")}</span>
        </Button>
      )}
      <Button {...(reason === "off" ? { variant: "outline" as const, ...(small ? { size: "sm" as const, className: "h-7" } : {}) } : size)} onClick={openEngine} data-testid="empty-engine">
        <ForwardedIconComponent name="Settings" aria-hidden="true" className="h-4 w-4" />
        <span className="whitespace-nowrap font-semibold">{L("설정", "Settings")}</span>
      </Button>
    </>
  );
}
