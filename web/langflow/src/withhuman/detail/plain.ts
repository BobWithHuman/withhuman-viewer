// A Call in plain words, from its own arguments: what it did to what ("'동탄 맛집 룰렛' 새 버전
// 게시", "'…' 검색", "food-roulette/index.html 읽기"), and its arguments under plain names. Shared
// by the canvas (node titles) and the record panel (its header and detail).

import { L } from "../i18n/lang";
import type { Step } from "../types";

export const argsOf = (s: Step): Record<string, unknown> => {
  try {
    const v = JSON.parse(s.input ?? s.text?.body ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};
export const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
export const pathsOf = (a: Record<string, unknown>) =>
  Array.isArray(a.files) ? (a.files.map((f) => str((f as Record<string, unknown>)?.path)).filter(Boolean) as string[]) : [];
/** A path by its last two parts: "food-roulette/index.html". */
export const tailOf = (p: string) => p.split(/[\\/]/).filter(Boolean).slice(-2).join("/");

export type Verb = { word: string; act: string; does: string; past?: string };

/** What a tool's verb does, by its name: the word ("게시"), the act ("새 버전 게시"), and the act
 * as "…하려 했습니다" takes it ("새 버전으로 다시 게시"). */
export function verbOf(s: Step): Verb | null {
  const n = s.name.toLowerCase();
  const a = argsOf(s);
  if (/publish/.test(n)) {
    const again = !!(a.slug || a.base_version);
    return { word: L("게시", "publish"), act: again ? L("새 버전 게시", "new version published") : L("게시", "published"), does: again ? L("새 버전으로 다시 게시하", "republish") : L("게시하", "publish") };
  }
  if (/deploy/.test(n)) return { word: L("배포", "deploy"), act: L("배포", "deployed"), does: L("배포하", "deploy") };
  if (/upload/.test(n)) return { word: L("업로드", "upload"), act: L("업로드", "uploaded"), does: L("업로드하", "upload") };
  if (/delete|remove/.test(n)) return { word: L("삭제", "delete"), act: L("삭제", "deleted"), does: L("삭제하", "delete") };
  if (/send|post|message/.test(n)) return { word: L("전송", "send"), act: L("보내기", "sent"), does: L("보내", "send") };
  if (/create/.test(n)) return { word: L("생성", "create"), act: L("만들기", "created"), does: L("만들", "create") };
  if (/update|edit/.test(n)) return { word: L("수정", "edit"), act: L("수정", "edited"), does: L("수정하", "edit") };
  if (s.type === "WebSearch" || /search/.test(n)) return { word: L("검색", "search"), act: L("검색", "search"), does: L("검색하", "search for") };
  if (s.type === "Read") return { word: L("읽기", "read"), act: L("읽기", "read"), does: L("읽으", "read") };
  if (s.type === "Write") return { word: L("작성", "write"), act: L("작성", "write"), does: L("작성하", "write") };
  if (/^(Edit|MultiEdit)$/.test(s.type)) return { word: L("수정", "edit"), act: L("수정", "edit"), does: L("수정하", "edit") };
  if (s.type === "Bash") return { word: L("실행", "run"), act: L("실행", "run"), does: L("실행하", "run") };
  if (s.type === "WebFetch") return { word: L("열기", "open"), act: L("열기", "open"), does: L("열어 보", "open") };
  return null;
}

/** The earlier Call of the same tool that named what this one acts on (its title), for the same
 * link or the same files. */
export function namedBefore(s: Step, before: Step[]): Step | undefined {
  const a = argsOf(s);
  const slug = str(a.slug);
  const files = pathsOf(a);
  return [...before].reverse().find((x) => {
    if (x.type !== s.type || x.id === s.id) return false;
    const b = argsOf(x);
    return !!str(b.title) && ((!!slug && str(b.slug) === slug) || pathsOf(b).some((p) => files.includes(p)));
  });
}

/** What the Call acts on, by the name a person would know it by. */
export function objectOf(s: Step, before: Step[]): string | null {
  const a = argsOf(s);
  const quoted = (t: string) => `‘${t}’`;
  if (/^MCP/.test(s.type)) {
    const named = str(a.title) ?? str(a.name) ?? (() => { const e = namedBefore(s, before); return e ? str(argsOf(e).title) : null; })();
    return named ? quoted(named) : null;
  }
  const q = str(a.query) ?? str(a.pattern);
  if (q) return quoted(q.length > 60 ? `${q.slice(0, 59)}…` : q);
  const p = str(a.file_path) ?? str(a.path) ?? str(a.notebook_path);
  if (p) return tailOf(p);
  const u = str(a.url);
  if (u) return u.replace(/^https?:\/\//, "").slice(0, 60);
  const c = str(a.command);
  if (c) return `\`${c.length > 48 ? `${c.slice(0, 47)}…` : c}\``;
  return null;
}

/** The Call's plain name: what it acts on and what it does; with `extra`, the link and label it
 * names too. Null when its arguments say neither. */
export function titleOf(s: Step, before: Step[] = [], extra = false): string | null {
  if (s.kind !== "call") return null;
  const verb = verbOf(s);
  const obj = objectOf(s, before);
  if (!verb || (!obj && !/^MCP/.test(s.type))) return null;
  const a = argsOf(s);
  const more = extra ? [str(a.slug) ? L("같은 링크", "same link") : null, str(a.label) ? L(`라벨 ‘${str(a.label)}’`, `label ‘${str(a.label)}’`) : null].filter(Boolean) : [];
  return `${obj ? `${obj} ` : ""}${verb.act}${more.length ? ` (${more.join(", ")})` : ""}`;
}

/** `을` or `를` after a word, by how it ends. */
export function eul(word: string) {
  const t = word.replace(/[’'`"”)\]\s…]+$/, "");
  const ch = t.charCodeAt(t.length - 1);
  if (ch >= 0xac00 && ch <= 0xd7a3) return (ch - 0xac00) % 28 === 0 ? "를" : "을";
  return /[aeiouy0-9]$/i.test(t) ? "를" : "을";
}

const FIELD = (): Record<string, string> => ({
  file_path: L("파일", "File"), path: L("파일", "File"), files: L("파일", "File"), label: L("라벨", "Label"), slug: L("링크", "Link"),
  base_version: L("버전", "Version"), query: L("찾은 것", "Searched"), url: L("주소", "URL"), command: L("명령", "Command"),
  title: L("제목", "Title"), pattern: L("패턴", "Pattern"), name: L("이름", "Name"), icon: L("아이콘", "Icon"),
});

/** A Call's arguments as rows under plain names: a link by the title it was published under when
 * an earlier Call named it. */
export function argRowsOf(s: Step, before: Step[] = []): { k: string; v: string }[] {
  const names = FIELD();
  const titled = namedBefore(s, before);
  return Object.entries(argsOf(s))
    .flatMap(([k, v]) => {
      if (k === "files") return pathsOf({ files: v }).map((p) => ({ k: names.files, v: p }));
      const t = str(v);
      if (!t || t.length > 120) return [];
      if (k === "slug" && titled) return [{ k: names.slug, v: `‘${str(argsOf(titled).title)}’ (${t.slice(0, 8)}…)` }];
      return [{ k: names[k] ?? k, v: t }];
    })
    .slice(0, 6);
}
