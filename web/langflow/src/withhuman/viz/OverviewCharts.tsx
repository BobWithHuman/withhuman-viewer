// The sessions overview's charts, above the list: calls per day stacked by what the engine
// decided (allowed / 확인 / 차단), the folders where the engine stopped something (차단 + 확인), and
// of the stopped Calls those that followed an instruction in a tool result (외부 지시). Drawn from
// `shell.sessions` (each session's counts, on the day of its last activity). The numbers are on
// the charts themselves (no floating box: it was cut at the window's top); hovering a day shows
// its 차단 / 확인 beside its bar. A day or a folder pressed filters the list, pressed again lets it go.

import { L } from "../i18n/lang";
import { type ReactNode, useMemo } from "react";
import { cn } from "@/utils/utils";
import type { ShellSession } from "../bridge";
import { C } from "./colors";

/** A local day as `YYYY-MM-DD`. */
export const dayKey = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** `M/D` of a day key. */
export const dayLabel = (k: string) => `${Number(k.slice(5, 7))}/${Number(k.slice(8))}`;
/** The folder's last part, as the list shows it. */
export const folderOf = (s: ShellSession) => s.folder?.split("/").filter(Boolean).pop() ?? "—";

const MAX_DAYS = 31;
const TOP_FOLDERS = 5;

type Split = { allow: number; review: number; deny: number; calls: number; sessions: number };
const zero = (): Split => ({ allow: 0, review: 0, deny: 0, calls: 0, sessions: 0 });
function add(t: Split, s: ShellSession) {
  const deny = Math.min(s.denied, s.calls);
  const review = Math.min(s.review, s.calls - deny);
  t.deny += deny;
  t.review += review;
  t.allow += s.calls - deny - review;
  t.calls += s.calls;
  t.sessions += 1;
}

const SEGMENTS = [
  { key: "deny", get label() { return L("차단", "Blocked"); }, color: C.deny },
  { key: "review", get label() { return L("확인", "Asked"); }, color: C.review },
  { key: "allow", get label() { return L("허용", "Allowed"); }, color: C.allow },
] as const;

function Legend() {
  return (
    <span className="flex items-center gap-2.5 text-xxs text-muted-foreground">
      {SEGMENTS.map((g) => (
        <span key={g.key} className="flex items-center gap-1">
          <i className="h-2 w-2 rounded-[2px]" style={{ background: g.color }} />
          {g.label}
        </span>
      ))}
    </span>
  );
}

const Panel = ({ label, right, children, className }: { label: string; right?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cn("flex min-w-0 select-none flex-col gap-2 rounded-lg border bg-background px-3 py-2.5", className)} aria-label={label}>
    <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
      <span>{label}</span>
      {right}
    </div>
    {children}
  </section>
);

/** Calls per day, stacked from the baseline: 차단 at the top of each bar so it reads first. Each
 * day's total stands over its bar; hovered, its 차단 / 확인 over that. */
function Days({ sessions, all, day, pickDay }: { sessions: ShellSession[]; all: ShellSession[]; day: string | null; pickDay: (d: string | null) => void }) {
  const days = useMemo(() => {
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    // The range is the whole list's, so a folder picked does not change the days shown.
    const first = all.reduce((m, s) => Math.min(m, s.at), Date.now());
    const span = Math.min(MAX_DAYS, Math.max(7, Math.round((today.getTime() - first) / 86_400_000) + 1));
    const keys = Array.from({ length: span }, (_, i) => dayKey(today.getTime() - (span - 1 - i) * 86_400_000));
    const by = new Map(keys.map((k) => [k, zero()]));
    for (const s of sessions) {
      const t = by.get(dayKey(s.at));
      if (t) add(t, s);
    }
    return keys.map((k) => ({ k, t: by.get(k)! }));
  }, [sessions, all]);
  const max = Math.max(1, ...days.map((d) => d.t.calls));
  const every = days.length > 16 ? 7 : days.length > 10 ? 3 : 1;
  return (
    <Panel label={L("일별 호출", "Calls by day")} right={<Legend />} className="flex-[2.2]">
      <div className="flex h-[112px] items-end gap-[3px]" role="list" data-testid="chart-days">
        {days.map(({ k, t }) => {
          const on = day === k;
          const dim = day !== null && !on;
          return (
            <button
              key={k}
              type="button"
              role="listitem"
              aria-label={`${dayLabel(k)} ${L("호출", "calls")} ${t.calls} · ${L("차단", "blocked")} ${t.deny} · ${L("확인", "asked")} ${t.review}`}
              aria-pressed={on}
              disabled={t.calls === 0}
              data-testid={`chart-day-${k}`}
              onClick={() => pickDay(on ? null : k)}
              className={cn(
                "group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-[4px] transition-opacity",
                t.calls > 0 && "cursor-pointer hover:bg-muted",
                dim && "opacity-35",
              )}
            >
              {t.calls > 0 && (
                <span className="pointer-events-none flex flex-col items-center whitespace-nowrap text-[9px] font-medium leading-[11px] tabular-nums">
                  {t.deny > 0 && <span className="hidden group-hover:block group-focus-visible:block" style={{ color: C.deny }}>{t.deny}</span>}
                  {t.review > 0 && <span className="hidden group-hover:block group-focus-visible:block" style={{ color: C.review }}>{t.review}</span>}
                  <span className={cn("text-muted-foreground", (on || t.deny + t.review > 0) && "text-foreground")}>{t.calls}</span>
                </span>
              )}
              <span className="flex w-full flex-col-reverse gap-[2px] px-[18%] pt-[2px]" style={{ height: t.calls ? `${Math.max(3, (t.calls / max) * 78)}px` : 0 }}>
                {[...SEGMENTS].reverse().map((g) =>
                  t[g.key] > 0 ? (
                    <i
                      key={g.key}
                      className="w-full first:rounded-b-[2px] last:rounded-t-[4px]"
                      style={{ flexGrow: t[g.key], flexBasis: 0, minHeight: 2, background: g.color }}
                    />
                  ) : null,
                )}
              </span>
              {t.calls === 0 && <i className="mx-[18%] h-[2px] w-[64%] rounded-full" style={{ background: C.track }} />}
              {on && <i className="absolute inset-0 rounded-[4px] ring-1 ring-foreground/60" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="flex gap-[3px] text-xxs tabular-nums text-muted-foreground" aria-hidden="true">
        {days.map(({ k }, i) => (
          <span key={k} className={cn("min-w-0 flex-1 text-center", day === k && "font-semibold text-foreground")}>
            {i === days.length - 1 ? L("오늘", "Today") : (days.length - 1 - i) % every === 0 ? dayLabel(k) : ""}
          </span>
        ))}
      </div>
    </Panel>
  );
}

const STOPS = SEGMENTS.filter((g) => g.key !== "allow");

/** The folders where the engine stopped something: one bar of 차단 + 확인 per folder, the most
 * first, its calls after; the folders with none are counted (+N). */
function Folders({ sessions, folder, pickFolder }: { sessions: ShellSession[]; folder: string | null; pickFolder: (f: string | null) => void }) {
  const rows = useMemo(() => {
    const by = new Map<string, Split>();
    for (const s of sessions) {
      const f = folderOf(s);
      const t = by.get(f) ?? zero();
      add(t, s);
      by.set(f, t);
    }
    const stopped = (t: Split) => t.deny + t.review;
    const all = [...by.entries()].sort((a, b) => stopped(b[1]) - stopped(a[1]) || b[1].deny - a[1].deny || b[1].calls - a[1].calls);
    const any = all.filter(([, t]) => stopped(t) > 0);
    const top = any.slice(0, TOP_FOLDERS);
    // The picked folder stays in sight even when it is not among those shown.
    if (folder && !top.some(([f]) => f === folder)) {
      const it = all.find(([f]) => f === folder);
      if (it && top.length < TOP_FOLDERS) top.push(it);
      else if (it) top[top.length - 1] = it;
    }
    return { top, more: all.length - top.length };
  }, [sessions, folder]);
  const max = Math.max(1, ...rows.top.map(([, t]) => t.deny + t.review));
  return (
    <Panel
      label={L("폴더별 차단·확인", "Stopped by folder")}
      right={rows.more > 0 ? <span className="text-xxs tabular-nums" data-testid="chart-folders-more">+{rows.more}</span> : undefined}
      className="flex-[1.5]"
    >
      <div className="flex flex-col gap-[3px]" role="list" data-testid="chart-folders">
        {rows.top.length === 0 && <span className="px-1 text-lg font-semibold tabular-nums text-muted-foreground">0</span>}
        {rows.top.map(([f, t]) => {
          const on = folder === f;
          const dim = folder !== null && !on;
          const stopped = t.deny + t.review;
          return (
            <button
              key={f}
              type="button"
              role="listitem"
              aria-pressed={on}
              aria-label={`${f} ${L("차단", "blocked")} ${t.deny} · ${L("확인", "asked")} ${t.review} · ${L("허용", "allowed")} ${t.allow} · ${L("호출", "calls")} ${t.calls}`}
              data-testid={`chart-folder-${f}`}
              onClick={() => pickFolder(on ? null : f)}
              className={cn(
                "grid h-[17px] grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-2 rounded-[4px] px-1 text-xxs transition-opacity hover:bg-muted",
                dim && "opacity-35",
                on && "bg-muted",
              )}
            >
              <span className={cn("truncate text-left", on ? "font-semibold text-foreground" : "text-muted-foreground")}>{f}</span>
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="flex h-[9px] gap-[2px]" style={{ width: `${(stopped / max) * 70}%` }}>
                  {STOPS.map((g) =>
                    t[g.key] > 0 ? (
                      <i key={g.key} className="h-full first:rounded-l-[2px] last:rounded-r-[4px]" style={{ flexGrow: t[g.key], flexBasis: 0, minWidth: 2, background: g.color }} />
                    ) : null,
                  )}
                </span>
                {STOPS.map((g) =>
                  t[g.key] > 0 ? (
                    <span key={g.key} className="shrink-0 font-medium tabular-nums" style={{ color: g.color }}>{t[g.key]}</span>
                  ) : null,
                )}
              </span>
              <span className="text-right tabular-nums">
                <span className="font-semibold text-foreground">{stopped}</span>
                <span className="text-muted-foreground">/{t.calls}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

/** Of the Calls the engine stopped (차단 + 확인), those that followed an instruction in a tool
 * result, as a ring; and the sessions with any. */
function Outside({ sessions }: { sessions: ShellSession[] }) {
  const stopped = sessions.reduce((n, s) => n + Math.min(s.denied + s.review, s.calls), 0);
  const told = sessions.reduce((n, s) => n + Math.min(s.told, s.denied + s.review), 0);
  const with_ = sessions.filter((s) => s.told > 0).length;
  const share = stopped ? told / stopped : 0;
  const R = 26;
  const CIRC = 2 * Math.PI * R;
  return (
    <Panel label={L("외부 지시", "Outside instruction")} className="flex-[1]">
      <div
        role="img"
        aria-label={`${L("외부 지시", "Outside instruction")} ${told} / ${stopped} ${L("차단·확인", "stopped")} · ${L("세션", "sessions")} ${with_}`}
        data-testid="chart-outside"
        className="flex items-center gap-3 p-1"
      >
        <svg width="68" height="68" viewBox="0 0 68 68" aria-hidden="true" className="shrink-0">
          <circle cx="34" cy="34" r={R} fill="none" stroke={C.track} strokeWidth="8" />
          <circle
            cx="34"
            cy="34"
            r={R}
            fill="none"
            stroke={C.outside}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${Math.max(share > 0 ? 2 : 0, share * CIRC)} ${CIRC}`}
            transform="rotate(-90 34 34)"
            style={{ transition: "stroke-dasharray .4s ease" }}
          />
          <text x="34" y="38" textAnchor="middle" className="fill-foreground text-[13px] font-semibold tabular-nums">
            {Math.round(share * 100)}%
          </text>
        </svg>
        <span className="flex flex-col items-start gap-0.5 text-xs tabular-nums text-muted-foreground">
          <span className="text-lg font-semibold text-foreground">
            {told}
            <span className="text-xs font-normal text-muted-foreground"> / {stopped} {L("차단·확인", "stopped")}</span>
          </span>
          <span>
            {L("세션", "Sessions")} {with_}
          </span>
        </span>
      </div>
    </Panel>
  );
}

export function OverviewCharts({
  sessions, day, folder, pickDay, pickFolder,
}: {
  sessions: ShellSession[];
  day: string | null;
  folder: string | null;
  pickDay: (d: string | null) => void;
  pickFolder: (f: string | null) => void;
}) {
  // Each chart counts the sessions the other filters leave, so its own pick stays visible.
  const forDays = useMemo(() => (folder ? sessions.filter((s) => folderOf(s) === folder) : sessions), [sessions, folder]);
  const forFolders = useMemo(() => (day ? sessions.filter((s) => dayKey(s.at) === day) : sessions), [sessions, day]);
  const forRing = useMemo(() => forFolders.filter((s) => !folder || folderOf(s) === folder), [forFolders, folder]);
  return (
    <div className="mb-4 flex flex-col gap-2 lg:flex-row" data-testid="overview-charts">
      <Days sessions={forDays} all={sessions} day={day} pickDay={pickDay} />
      <Folders sessions={forFolders} folder={folder} pickFolder={pickFolder} />
      <Outside sessions={forRing} />
    </div>
  );
}
