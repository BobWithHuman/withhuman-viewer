// Langflow's account menu as how Calls are judged: the toggle shows the engine's mode (막기,
// 지켜보기 or 기록만; the engine is the app's own, so not itself); the menu, Langflow's own
// (HeaderMenu, its rows and its theme switch), has the ways to the 훅 and 엔진 settings.
// After setup, what is still missing shows here: a dot on the toggle and a row on top of the
// menu's rows — 키 없음 on 엔진 설정 (Jev picked, no key kept; amber) and 연결 안 됨 on 훅 (no
// agent's hook set up; red). The engine heads the menu with its switch; 테마 and 언어 below.
// 둘러보기 plays the first session's tour again (tour/).

import { ChevronsUpDown, Eye, Hand, Inbox, PowerOff } from "lucide-react";
import type { ReactNode } from "react";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { HeaderMenu, HeaderMenuItems } from "@/components/core/appHeaderComponent/components/HeaderMenu";
import { DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import useTheme from "@/customization/hooks/use-custom-theme";
import { useCustomNavigate } from "@/customization/hooks/use-custom-navigate";
import { cn } from "@/utils/utils";
import { send, setDemo, useWithHuman } from "../bridge";
import { PAGES, flowPath } from "./app";
import { MODES, modeOf } from "./mode";
import { L, getLang } from "../i18n/lang";

const MODE_ICON = { enforce: Hand, shadow: Eye, record: Inbox };

export function EngineMenu() {
  const { record, views } = useWithHuman();
  const navigate = useCustomNavigate();
  const shell = record?.shell;
  const engine = shell?.engine ?? { label: L("엔진", "Engine"), up: false, jev: false };
  const mode = modeOf(engine.mode);
  const paused = engine.paused === true;
  const ModeIcon = paused ? PowerOff : MODE_ICON[mode];
  const modeLabel = paused ? L("엔진 꺼둠", "Engine off") : MODES.find((m) => m.value === mode)!.label;
  const agents = shell?.agents ?? [];
  // 기록: the session open now, else the latest one, else the list. The tour runs on its own once,
  // after the first launch's setup, and is not offered here.
  const openRecord = () => {
    const id = record?.session.id ?? shell?.sessions?.[0]?.id;
    navigate(id ? flowPath(id) : PAGES.home);
  };
  const openEngine = () => (shell?.own ? navigate(PAGES.engine) : send({ do: "settings" }));
  // Jev picked with no key: from the 엔진 page's data while it was open, else from the shell when
  // the app sends `jev_on` / `has_key` there.
  const missingKey =
    (!!views.engine && views.engine.jev && !views.engine.has_key) || (engine.jev_on === true && engine.has_key === false);
  // No agent's hook set up: nothing reaches the engine.
  const noHook = !!shell && shell.page !== "onboard" && agents.length === 0 && !(views.hooks?.installs.length);
  const nudge = noHook ? "bg-destructive" : missingKey ? "bg-accent-amber-foreground" : null;
  const hookCount = views.hooks?.installs.length ?? agents.length;
  const { systemTheme, dark, setThemePreference } = useTheme();
  const theme = systemTheme ? "system" : dark ? "dark" : "light";

  return (
    <HeaderMenu>
      <DropdownMenuTrigger
        className="inline-flex items-center justify-center rounded-md pl-1 pr-1"
        data-testid="user_menu_button"
        id="user_menu_button"
        aria-label={modeLabel}
      >
        <div className="group relative flex h-7 items-center gap-2 rounded-md px-2 transition-colors hover:bg-muted">
          {nudge && (
            <i className={cn("absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-2 ring-background", nudge)} data-testid="engine-menu-nudge" />
          )}
          <ModeIcon className={cn("h-[15px] w-[15px]", paused ? "text-destructive" : "text-muted-foreground")} />
          <span className="text-sm text-foreground" data-testid="engine-mode">{modeLabel}</span>
          <ChevronsUpDown className="h-[14px] w-[14px] text-muted-foreground group-hover:text-primary" />
        </div>
      </DropdownMenuTrigger>
      <HeaderMenuItems position="right" classNameSize="w-[296px]">
        <div className="divide-y divide-foreground/10">
          {/* The engine: where it is, whether it runs, how it judges; on and off here. */}
          <div className="flex items-center gap-3 px-4 py-3" data-testid="menu_engine_head">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-muted">
              <ForwardedIconComponent name="ShieldCheck" className="h-4 w-4" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">{shell?.own ? L("이 기기 엔진", "This Mac's engine") : engine.label}</span>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <i className={cn("h-1.5 w-1.5 rounded-full", paused ? "bg-muted-foreground/50" : engine.up ? "bg-accent-emerald-foreground" : "bg-destructive")} />
                {paused ? L("꺼짐", "Off") : engine.up ? L("켜짐", "On") : L("멈춤", "Stopped")}
                {!paused && (
                  <>
                    <span aria-hidden="true">·</span>
                    {MODES.find((m) => m.value === mode)!.label}
                  </>
                )}
              </span>
            </div>
            {shell?.own && (
              <Switch checked={!paused} onCheckedChange={(on) => send({ do: "engine_power", on })} aria-label={L("엔진", "Engine")} data-testid="menu_engine_power" />
            )}
          </div>

          <div className="py-1">
            <Row icon="House" label={L("홈", "Home")} onClick={() => navigate(PAGES.home)} testid="menu_home_button" />
            <Row icon="Webhook" label={L("훅", "Hooks")} onClick={() => navigate(PAGES.hooks)} testid="menu_hooks_button"
              right={noHook ? <Flag tone="bg-destructive" text={L("연결 안 됨", "Not connected")} /> : hookCount ? <span>{L(`${hookCount}곳`, `${hookCount}`)}</span> : null} />
            <Row icon="Server" label={L("엔진 설정", "Engine settings")} onClick={openEngine} testid="menu_settings_button"
              right={missingKey ? <Flag tone="bg-accent-amber-foreground" text={L("키 없음", "No key")} /> : engine.jev ? <span>Jev</span> : null} />
            <Row icon="Workflow" label={L("기록", "Record")} onClick={openRecord} testid="menu_record_button" />
          </div>

          <div className="flex flex-col gap-2 px-4 py-3">
            <Pick
              label={L("테마", "Theme")}
              value={theme}
              testid="menu_theme"
              options={[
                { value: "light", icon: "Sun", label: L("밝게", "Light") },
                { value: "dark", icon: "Moon", label: L("어둡게", "Dark") },
                { value: "system", icon: "Monitor", label: L("시스템", "System") },
              ]}
              onPick={(v) => setThemePreference(v)}
            />
            <Pick
              label={L("언어", "Language")}
              value={getLang()}
              testid="menu_lang"
              options={[
                { value: "ko", label: "한국어" },
                { value: "en", label: "English" },
              ]}
              onPick={(v) => {
                const code = v as "ko" | "en";
                send({ do: "lang", lang: code });
                // Opened on its own: the demo's frame says it, as the app would.
                setDemo((st) => (st.record?.shell ? { ...st, record: { ...st.record, shell: { ...st.record.shell, lang: code } } } : st));
              }}
            />
          </div>
        </div>
      </HeaderMenuItems>
    </HeaderMenu>
  );
}

/** A menu row: its icon, its name, and what to know about it on the right. */
function Row({ icon, label, right, onClick, testid }: { icon: string; label: string; right?: ReactNode; onClick: () => void; testid: string }) {
  return (
    <DropdownMenuItem className="flex cursor-pointer items-center gap-3 px-4 py-2" onClick={onClick}>
      <ForwardedIconComponent name={icon} className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="flex-1 text-sm" data-testid={testid}>{label}</span>
      {right && <span className="flex items-center gap-1.5 text-xs text-muted-foreground">{right}</span>}
    </DropdownMenuItem>
  );
}

const Flag = ({ tone, text }: { tone: string; text: string }) => (
  <>
    <i className={cn("h-1.5 w-1.5 rounded-full", tone)} />
    <span className="text-foreground">{text}</span>
  </>
);

/** A setting picked from a few: the name, then the choices side by side, the picked one raised. */
function Pick({ label, value, options, onPick, testid }: { label: string; value: string; options: { value: string; label: string; icon?: string }[]; onPick: (v: string) => void; testid: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <div className="flex rounded-md bg-muted p-0.5 text-xs" role="radiogroup" aria-label={label} data-testid={testid}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            title={o.label}
            onClick={() => onPick(o.value)}
            className={cn(
              "flex h-6 items-center gap-1 rounded px-2",
              value === o.value ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.icon ? <ForwardedIconComponent name={o.icon} className="h-3.5 w-3.5" /> : o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default EngineMenu;
