// The sessions by working folder, shared by the flow page's session list (SessionSidebar) and the
// overview's list (SessionsPage): the folder tree, its order (차단 먼저 / 최근 순, remembered in
// `withhuman.sessionSort` and the same in both) and the button that picks it.

import { L } from "../i18n/lang";
import { useSyncExternalStore } from "react";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ShellSession } from "../bridge";

/** Where a session ran, as the lists say it: the folder's last two parts (`~` for home). */
export const placeOf = (s: ShellSession) => s.place || s.folder || "";

/** A working folder of the list: its sessions and the folders inside it (one level). */
export type Folder = { key: string; label: string; at: number; sessions: ShellSession[]; subs: Folder[] };

/** How the list is ordered: what the engine refused first (then asked, then the rest), or newest. */
export type SessionSort = "blocked" | "recent";
const SORT_KEY = "withhuman.sessionSort";
const readSort = (): SessionSort => {
  try {
    return localStorage.getItem(SORT_KEY) === "recent" ? "recent" : "blocked";
  } catch {
    return "blocked";
  }
};
let sortNow = readSort();
const sortSubs = new Set<() => void>();
const setSort = (v: SessionSort) => {
  try {
    localStorage.setItem(SORT_KEY, v);
  } catch {}
  sortNow = v;
  sortSubs.forEach((f) => f());
};
/** The order picked, the same in every list, and the way to change it. */
export function useSessionSort(): [SessionSort, (v: SessionSort) => void] {
  const v = useSyncExternalStore(
    (f) => {
      sortSubs.add(f);
      return () => sortSubs.delete(f);
    },
    () => sortNow,
  );
  return [v, setSort];
}

const band = (denied: number, review: number) => (denied > 0 ? 0 : review > 0 ? 1 : 2);
const folderBand = (f: Folder): number =>
  Math.min(band(f.sessions.reduce((n, s) => n + s.denied, 0), f.sessions.reduce((n, s) => n + s.review, 0)), ...f.subs.map(folderBand));

const trimDir = (p: string) => p.replace(/[\\/]+$/, "");
const inside = (child: string, parent: string) => child.length > parent.length && child.startsWith(parent) && /[\\/]/.test(child[parent.length]);

/** The sessions by working folder; a folder inside another listed one goes under its outermost. */
export function folders(list: ShellSession[], sort: SessionSort): Folder[] {
  const by = new Map<string, Folder>();
  for (const s of list) {
    const key = trimDir(s.cwd ?? "");
    const f = by.get(key) ?? { key, label: placeOf(s) || L("기타", "Other"), at: 0, sessions: [], subs: [] };
    f.sessions.push(s);
    f.at = Math.max(f.at, s.at);
    by.set(key, f);
  }
  const all = [...by.values()];
  const top: Folder[] = [];
  for (const f of all) {
    const outer = f.key ? all.filter((p) => p.key && inside(f.key, p.key)).sort((x, y) => x.key.length - y.key.length)[0] : undefined;
    if (outer) {
      f.label = f.key.slice(outer.key.length + 1);
      outer.subs.push(f);
    } else top.push(f);
  }
  const blocked = sort === "blocked";
  const bySession = (x: ShellSession, y: ShellSession) => (blocked ? band(x.denied, x.review) - band(y.denied, y.review) : 0) || y.at - x.at;
  const byFolder = (x: Folder, y: Folder) => (blocked ? folderBand(x) - folderBand(y) : 0) || y.at - x.at;
  for (const f of all) {
    f.sessions.sort(bySession);
    f.at = Math.max(f.at, ...f.subs.map((x) => x.at));
  }
  for (const f of all) f.subs.sort(byFolder);
  return top.sort(byFolder);
}

/** A folder's sessions with those of the folders inside it. */
export const everyIn = (f: Folder): ShellSession[] => [...f.sessions, ...f.subs.flatMap(everyIn)];

/** The order button: 차단 먼저 / 최근 순. */
export function SortMenu({ className }: { className?: string }) {
  const [sort, set] = useSessionSort();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="iconMd" className={className ?? "shrink-0"} aria-label={L("정렬", "Sort")} data-testid="session-sort">
          <ForwardedIconComponent name="ArrowUpDown" className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[8rem]">
        <DropdownMenuRadioGroup value={sort} onValueChange={(v) => set(v as SessionSort)}>
          <DropdownMenuRadioItem value="blocked" data-testid="session-sort-blocked">
            {L("차단 먼저", "Blocked first")}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="recent" data-testid="session-sort-recent">
            {L("최근 순", "Newest first")}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
