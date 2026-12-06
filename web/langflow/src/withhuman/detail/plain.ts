// A Call in plain words, from its own arguments: what it did to what ("'동탄 맛집 룰렛' 새 버전
// 게시", "'…' 검색", "food-roulette/index.html 읽기"), and its arguments under plain names. Shared
// by the canvas (node titles) and the record panel (its header and detail).

import { L } from "../i18n/lang";
import type { Step } from "../types";
import { splitPieces } from "./shellTint";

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

/** A command from its first real program: leading variable assignments (`C="…"; "$C" --headless`,
 * `X=1 Y=2 cmd`) skipped, and a program given as one of those variables written as its value. */
export function firstCommand(c: string): string {
  const vars = new Map<string, string>();
  let t = c.trim();
  const re = /^([A-Za-z_][A-Za-z0-9_]*)=("[^"]*"|'[^']*'|[^\s;&|]*)\s*(?:;|&&|\n)?\s*/;
  for (let m = t.match(re); m && m[0].length < t.length; m = t.match(re)) {
    vars.set(m[1], m[2]);
    t = t.slice(m[0].length);
  }
  const use = t.match(/^"?\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?"?/);
  const val = use ? vars.get(use[1]) : undefined;
  if (use && val != null) t = (/^["']/.test(val) ? val : `"${val}"`) + t.slice(use[0].length);
  return t;
}

/** A command's first part as a person would say it: a leading group (`( … &)`, `{ …; }`) opened,
 *  cut at the first `&&`, `||`, `;`, background `&` or the group's close (outside quotes), and
 *  without redirections that only drop output (`>/dev/null`, `2>&1`). Pipes stay; a leading
 *  `cd <dir> &&` is passed over for the command it was for. */
export function bareCommand(c: string): string {
  let t = c.trim().replace(/^(?:[({]\s*)+/, "");
  for (let m = t.match(/^cd\s+(?:"[^"]*"|'[^']*'|[^\s;&|]+)\s*(?:&&|;)\s*/); m && m[0].length < t.length; m = t.match(/^cd\s+(?:"[^"]*"|'[^']*'|[^\s;&|]+)\s*(?:&&|;)\s*/))
    t = t.slice(m[0].length).replace(/^(?:[({]\s*)+/, "");
  let q: string | null = null;
  let depth = 0;
  let end = t.length;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === q && t[i - 1] !== "\\") q = null; continue; }
    if (ch === '"' || ch === "'" || ch === "`") { q = ch; continue; }
    if (ch === "(" || (ch === "{" && t[i - 1] === "$")) { depth++; continue; }
    if (ch === ")" || ch === "}") { if (depth) { depth--; continue; } end = i; break; }
    if (depth) continue;
    if (ch === ";" || ch === "\n") { end = i; break; }
    if (ch === "|" && t[i + 1] === "|") { end = i; break; }
    if (ch === "&") {
      if (t[i + 1] === "&") { end = i; break; }
      if (t[i - 1] === ">" || t[i + 1] === ">") continue; // 2>&1, &>file
      end = i; break; // runs in the background: the rest is another command
    }
  }
  const head = t.slice(0, end)
    .replace(/\s*(?:\d?>>?|&>>?)\s*\/dev\/null\b/g, "")
    .replace(/\s*\d?>&\d\b/g, "")
    .trim();
  return head || c.trim();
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
  if (c) {
    // A command by its own words, not quoted: a program given by its quoted full path by the
    // program's name ("/Applications/Google Chrome.app/…/Google Chrome" → Google Chrome).
    const t = bareCommand(firstCommand(c.trim().replace(/^(?:[({]\s*)+/, ""))).replace(/^(["'])([^"']*[\\/][^"']*)\1/, (_, _q, p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p);
    return t.length > 48 ? `${t.slice(0, 47)}…` : t;
  }
  return null;
}

/** The Call's plain name: what it acts on and what it does; with `extra`, the link and label it
 * names too. Null when its arguments say neither. */
export function titleOf(s: Step, before: Step[] = [], extra = false): string | null {
  if (s.kind !== "call") return null;
  const shell = shellTitle(s);
  if (shell) return shell;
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

/** A word's last sound for a particle: none (a vowel), ㄹ, or another consonant. Latin and digits by
 *  how they are read aloud ("python3" 삼, "rm" 엠, "node" 노드, "curl" 컬). */
function lastSound(word: string): "none" | "l" | "other" {
  const t = word.replace(/[’'`"”)\]\s…]+$/, "");
  const ch = t.charCodeAt(t.length - 1);
  if (ch >= 0xac00 && ch <= 0xd7a3) {
    const j = (ch - 0xac00) % 28;
    return j === 0 ? "none" : j === 8 ? "l" : "other";
  }
  const c = t.slice(-1).toLowerCase();
  if (/[0-9]/.test(c)) return ({ "1": "l", "7": "l", "8": "l", "0": "other", "3": "other", "6": "other" } as Record<string, "l" | "other">)[c] ?? "none";
  if (c === "l") return "l";
  if (/[mnk]/.test(c) || /(^|[^a-z])git$/i.test(t)) return "other";
  return "none";
}
/** `을` or `를`, read aloud. */
export const eulOf = (w: string) => (lastSound(w) === "none" ? "를" : "을");
/** `로` or `으로`, read aloud. */
export const roOf = (w: string) => (lastSound(w) === "other" ? "으로" : "로");

export type ShellKind = "delete" | "send" | "write" | "run" | "read";
const RANK: Record<ShellKind, number> = { delete: 5, send: 4, write: 3, run: 2, read: 1 };
const READS = /^(cd|cat|head|tail|less|grep|rg|ls|find|wc|file|stat|pwd|echo|which|type|jq|tree|du|diff|sort|uniq|cut|tr|awk|sleep|test|true|printf)$/;
const SCRIPT_FLAG = /^(python[\d.]*|node|bash|sh|zsh|ruby|perl|osascript|deno|bun)$/;

/** A shell word without its quotes. */
const unq = (w: string) => w.replace(/^(["'])([\s\S]*)\1$/, "$2");
/** Words of a command, quotes kept together. */
function words(t: string): string[] {
  return t.match(/(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^\s"']+)+/g) ?? [];
}
const PATHY = /^(?:~|\.{1,2})?\/?[\w.@-]*(?:\/[\w.@-]*)+$|^\.?[\w-]+\.[A-Za-z][\w]{0,6}$|^\.[A-Za-z][\w-]+$/;
const pathy = (w: string) => w.length > 1 && w !== "/dev/null" && PATHY.test(w) && !/^-/.test(w);

/** What one step of a shell command does, its program and what it acts on, from its own words. */
function stepOf(piece: string): { prog: string; kind: ShellKind; target: string | null; script: boolean; payload?: string | null } | null {
  const ws = words(piece.trim().replace(/^(?:[({]\s*)+/, "").replace(/[)}]\s*$/, ""));
  while (ws.length && /^[A-Za-z_]\w*=/.test(ws[0])) ws.shift();
  if (!ws.length) return null;
  const head = unq(ws[0]);
  const prog = head.split(/[\\/]/).filter(Boolean).pop() ?? head;
  const args = ws.slice(1).map(unq);
  const text = piece;
  const script = SCRIPT_FLAG.test(prog) && args.some((a) => /^-(c|e|E)$/.test(a));
  const lits = [...text.matchAll(/["']([^"'\s]*[./][^"'\s]*)["']/g)].map((m) => m[1]).filter(pathy);
  const url = text.match(/https?:\/\/[^\s"'<>)]+/)?.[0] ?? null;
  const redirect = text.match(/(?:^|[^\d&])>>?\s*([^\s&|;)]+)/)?.[1];
  const out = redirect && unq(redirect) !== "/dev/null" && !/^&/.test(redirect) ? unq(redirect) : null;
  const plain = args.filter((a) => !/^-/.test(a));
  // Delete
  if (/^(rm|rmdir|unlink|del|Remove-Item|shred)$/i.test(prog)) return { prog, kind: "delete", target: plain.find(pathy) ?? plain[0] ?? null, script };
  if (/shutil\.rmtree|os\.remove|os\.unlink|unlinkSync|rmSync|\.unlink\(/.test(text)) return { prog, kind: "delete", target: lits[0] ?? null, script };
  // Send
  const posts = /^(curl|wget|http|https)$/.test(prog) && /(\s-X\s*(POST|PUT|PATCH|DELETE)|\s-d\b|\s--data|\s-F\b|\s--form|\s-T\b|\s--upload-file|\s--post)/.test(text);
  if (posts || /requests\.(post|put)|method:\s*["'](POST|PUT)|urlopen\([^)]*data=/.test(text)) {
    // What goes out, when the command names a file for it: `-d @f`, `--data-binary @f`, `-F x=@f`, `-T f`, `data=open("f")`.
    const file = text.match(/(?:--data(?:-binary|-raw|-urlencode)?|-d|-F|--form)[\s=]+(['"]?)(?:[\w.-]+=)?@([^\s'";]+)\1/)?.[2]
      ?? text.match(/(?:-T|--upload-file)[\s=]+(['"]?)([^\s'";]+)\1/)?.[2]
      ?? text.match(/(?:data|files|json)\s*=\s*(?:\{[^}]*)?open\(\s*["']([^"']+)["']/)?.[1]
      ?? null;
    return { prog, kind: "send", target: url, script, payload: file && file !== "-" ? file : null };
  }
  // Write
  if (out) return { prog, kind: "write", target: out, script };
  if (/^(sed|perl)$/.test(prog) && args.some((a) => /^-(i|pi)/.test(a))) return { prog, kind: "write", target: [...plain].reverse().find(pathy) ?? null, script };
  if (/^(tee|cp|mv|install|ln|touch|mkdir|chmod|chown|Set-Content|Out-File|Copy-Item|Move-Item)$/i.test(prog)) return { prog, kind: "write", target: [...plain].reverse().find(pathy) ?? plain[plain.length - 1] ?? null, script };
  if (/open\([^)]*,\s*["'][wa]|json\.dump\(|writeFile|write_text|\.write\(/.test(text)) return { prog, kind: "write", target: lits[0] ?? null, script };
  // Read or run
  if (READS.test(prog) || (prog === "git" && /^(log|status|diff|show|branch)$/.test(plain[0] ?? ""))) return { prog, kind: "read", target: plain.find(pathy) ?? null, script };
  if (/^(curl|wget)$/.test(prog)) return { prog, kind: "read", target: url, script };
  return { prog, kind: "run", target: script ? null : plain.find(pathy) ?? null, script };
}

/** A shell command by the step that weighs most: its program, what it does and to what. */
export function shellAct(cmd: string): { prog: string; kind: ShellKind; target: string | null; script: boolean; payload?: string | null } | null {
  let best: ReturnType<typeof stepOf> = null;
  let fed: string | null = null;
  for (const p of splitPieces(cmd)) {
    const s = stepOf(p.text);
    // A file piped in (`cat .env | curl …`) is what a send sends.
    if (s?.kind === "send" && !s.payload && fed) s.payload = fed;
    fed = p.sep === "|" && s && /^(cat|type|Get-Content)$/i.test(s.prog) ? s.target : null;
    // A tie goes to the later step, unless it only touches a scratch copy (`/tmp/…`, a `.bak`).
    const scratch = (x: { target: string | null }) => !x.target || /^\/tmp\/|^\$|\.bak$|~$/.test(x.target);
    if (s && (!best || RANK[s.kind] > RANK[best.kind] || (RANK[s.kind] === RANK[best.kind] && (scratch(best) || !scratch(s))))) best = s;
  }
  return best;
}

/** A file by its name (`settings.json`); a folder by its short path (`.claude/hooks`), else its last name. */
const lastName = (t: string) => {
  const last = t.replace(/\/+$/, "").split(/[\\/]/).filter(Boolean).pop() ?? t;
  return /\.[A-Za-z]\w{0,6}$/.test(last) && !/^\.[^.]+$/.test(last) ? last : t.length <= 24 ? t : last;
};
/** An address by its host. */
const hostOf = (u: string) => u.match(/^https?:\/\/([^/?#]+)/)?.[1] ?? u;

/** A shell Call's title, as a noun phrase from the same step the headline names: what it does to
 *  what (`settings.json 고치기`, `.env → reviews-sync.invalid 보내기`), the program only when there
 *  is nothing else to name or it runs. Never the code itself. */
export function shellTitle(s: Step): string | null {
  if (s.kind !== "call" || !/^(Bash|PowerShell)$/.test(s.type)) return null;
  const c = str(argsOf(s).command);
  const sh = c ? shellAct(c) : null;
  if (!sh) return null;
  const t = sh.target;
  switch (sh.kind) {
    case "write": return t ? `${lastName(t)} 고치기` : `${sh.prog} 실행`;
    case "delete": return t ? `${lastName(t)} 지우기` : `${sh.prog} 실행`;
    case "send":
      if (!t) return `${sh.prog} 보내기`;
      return sh.payload ? `${lastName(sh.payload)} → ${hostOf(t)} 보내기` : `${hostOf(t)}${roOf(hostOf(t))} 보내기`;
    case "read": return t ? `${/^https?:/.test(t) ? hostOf(t) : lastName(t)} 읽기` : `${sh.prog} 실행`;
    default: return t ? `${sh.prog} ${lastName(t)} 실행` : sh.script ? `${sh.prog} 스크립트 실행` : `${sh.prog} 실행`;
  }
}
