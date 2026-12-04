// Langflow's account menu as how Calls are judged: the toggle shows the engine's mode (막기,
// 지켜보기 or 기록만; the engine is the app's own, so not itself); the menu, Langflow's own
// (HeaderMenu, its rows and its theme switch), has the ways to the 훅 and 엔진 settings.
// After setup, what is still missing shows here: a dot on the toggle and a row on top of the
// menu — 키 등록 (Jev picked, no key kept; amber) and 훅 연결 (no agent's hook set up; red).
// 둘러보기 plays the first session's tour again (tour/).

import { ChevronsUpDown, Eye, Hand, Inbox, PowerOff } from "lucide-react";
import ThemeButtons from "@/components/core/appHeaderComponent/components/ThemeButtons";
import {
  HeaderMenu,
  HeaderMenuItemButton,
  HeaderMenuItems,
} from "@/components/core/appHeaderComponent/components/HeaderMenu";
import { DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useCustomNavigate } from "@/customization/hooks/use-custom-navigate";
import { cn } from "@/utils/utils";
import { send, setDemo, useWithHuman } from "../bridge";
import { startTour } from "../tour/store";
import { PAGES } from "./app";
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
  const openEngine = () => (shell?.own ? navigate(PAGES.engine) : send({ do: "settings" }));
  // Jev picked with no key: from the 엔진 page's data while it was open, else from the shell when
  // the app sends `jev_on` / `has_key` there.
  const missingKey =
    (!!views.engine && views.engine.jev && !views.engine.has_key) || (engine.jev_on === true && engine.has_key === false);
  // No agent's hook set up: nothing reaches the engine.
  const noHook = !!shell && shell.page !== "onboard" && agents.length === 0 && !(views.hooks?.installs.length);
  const nudge = noHook ? "bg-destructive" : missingKey ? "bg-accent-amber-foreground" : null;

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
      <HeaderMenuItems position="right" classNameSize="w-[272px]">
        <div className="divide-y divide-foreground/10">
          {(missingKey || noHook) && (
            <div>
              {noHook && (
                <HeaderMenuItemButton onClick={() => navigate(PAGES.hooks)} icon="Webhook">
                  <span className="flex items-center gap-2 font-medium" data-testid="menu_nudge_hooks">
                    <i className="h-2 w-2 rounded-full bg-destructive" />
                    {L("훅 연결", "Connect hooks")}
                  </span>
                </HeaderMenuItemButton>
              )}
              {missingKey && (
                <HeaderMenuItemButton onClick={openEngine} icon="KeyRound">
                  <span className="flex items-center gap-2 font-medium" data-testid="menu_nudge_key">
                    <i className="h-2 w-2 rounded-full bg-accent-amber-foreground" />
                    {L("키 등록", "Add key")}
                  </span>
                </HeaderMenuItemButton>
              )}
            </div>
          )}

          <div>
            <HeaderMenuItemButton onClick={() => navigate(PAGES.hooks)} icon="Webhook">
              <span data-testid="menu_hooks_button">{L("훅", "Hooks")}</span>
            </HeaderMenuItemButton>
            {shell?.own && (
              <HeaderMenuItemButton onClick={() => send({ do: "engine_power", on: paused })} icon="Power">
                <span data-testid="menu_engine_power">{paused ? L("엔진 켜기", "Turn engine on") : L("엔진 끄기", "Turn engine off")}</span>
              </HeaderMenuItemButton>
            )}
            <HeaderMenuItemButton onClick={openEngine} icon="Server">
              <span data-testid="menu_settings_button" id="menu_settings_button">
                {L("엔진", "Engine")}
              </span>
            </HeaderMenuItemButton>
            <HeaderMenuItemButton onClick={startTour} icon="Compass">
              <span data-testid="menu_tour_button">{L("둘러보기", "Tour")}</span>
            </HeaderMenuItemButton>
          </div>

          <div className="flex items-center justify-between px-4 py-[6.5px] text-sm">
            <span>{L("테마", "Theme")}</span>
            <div className="relative top-[1px] float-right">
              <ThemeButtons />
            </div>
          </div>
          <div className="flex items-center justify-between px-4 py-[6.5px] text-sm">
            <span>{L("언어", "Language")}</span>
            <div className="flex rounded-md border border-border p-0.5 text-xs" data-testid="menu_lang">
              {(["ko", "en"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    send({ do: "lang", lang: code });
                    // Opened on its own: the demo's frame says it, as the app would.
                    setDemo((st) => (st.record?.shell ? { ...st, record: { ...st.record, shell: { ...st.record.shell, lang: code } } } : st));
                  }}
                  className={cn("rounded px-2 py-0.5", getLang() === code ? "bg-muted font-semibold text-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {code === "ko" ? "한국어" : "English"}
                </button>
              ))}
            </div>
          </div>
        </div>
      </HeaderMenuItems>
    </HeaderMenu>
  );
}

export default EngineMenu;
