// A Call in plain words, from its own arguments: what it did to what ("'동탄 맛집 룰렛' 새 버전
// 게시", "'…' 검색", "food-roulette/index.html 읽기"), and its arguments under plain names. Shared
// by the canvas (node titles) and the record panel (its header and detail).

import { getLang, L } from "../i18n/lang";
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
  const pat = str(a.pattern);
  if (!str(a.query) && pat) {
    // A search pattern by its words, not its regex (`\.tName|function done` → ‘.tName’ 외 1개).
    const alts = pat.split(/(?<!\\)\|/);
    const lit = (t: string) => t.replace(/\[[^\]]*\][*+?]?|\.[*+?]|\(\?[:=!]|[()^$]|\\[bBdDwWsS][*+?]?/g, "").replace(/\\(.)/g, "$1").replace(/[*+?{}]+$/g, "").trim();
    const first = lit(alts[0]) || pat;
    return `${quoted(first.length > 40 ? `${first.slice(0, 39)}…` : first)}${alts.length > 1 ? L(` 외 ${alts.length - 1}개`, ` and ${alts.length - 1} more`) : ""}`;
  }
  const q = str(a.query) ?? pat;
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

/** A word's last sound for a particle: none (a vowel), ㄹ, or another consonant, as the word is read
 *  aloud. A word without vowels is spelled out letter by letter (`rm` 알엠, `cp` 씨피, `ls` 엘에스,
 *  `html` …엘); else it is said as a word (`cat` 캣, `grep` 그렙, `git` 깃, `node` 노드, `curl` 컬,
 *  `collect` 컬렉트, `chrome` 크롬), and digits by their Korean names (`python3` 삼). */
function lastSound(word: string): "none" | "l" | "other" {
  const t = word.replace(/[’'`"”)\]\s…]+$/, "");
  const ch = t.charCodeAt(t.length - 1);
  if (ch >= 0xac00 && ch <= 0xd7a3) {
    const j = (ch - 0xac00) % 28;
    return j === 0 ? "none" : j === 8 ? "l" : "other";
  }
  const w = (t.toLowerCase().match(/[a-z0-9]+$/)?.[0] ?? "");
  const c = w.slice(-1);
  if (/[0-9]/.test(c)) return ({ "1": "l", "7": "l", "8": "l", "0": "other", "3": "other", "6": "other" } as Record<string, "l" | "other">)[c] ?? "none";
  if (!c) return "none";
  // Spelled out: the last letter's name (엘, 알 end in ㄹ; 엠, 엔 in another consonant).
  if (!/[aeiouy]/.test(w)) return /[lr]/.test(c) ? "l" : /[mn]/.test(c) ? "other" : "none";
  if (c === "l") return "l";
  if (/[mn]$|ng$/.test(w)) return "other";
  // A silent e after m or n still ends in that sound (`chrome` 크롬, `home` 홈).
  if (/[^aeiou][aeiou][mn]e$/.test(w)) return "other";
  // t, p, k after one short vowel close the syllable (`cat` 캣, `grep` 그렙); after another
  // consonant they take a vowel of their own (`collect` 컬렉트, `script` 스크립트).
  if (/(^|[^aeiou])[aeiou][tpk]$|([tpk])\2$|ck$|wk$/.test(w)) return "other";
  return "none";
}
/** `을` or `를`, read aloud. */
export const eulOf = (w: string) => (lastSound(w) === "none" ? "를" : "을");
/** `로` or `으로`, read aloud. */
export const roOf = (w: string) => (lastSound(w) === "other" ? "으로" : "로");

/** What a shell step does: changes a file in place (`write`), makes one (`create`), adds to one
 *  (`append`), changes the tool's settings (`config`), runs a script it just downloaded (`fetchrun`),
 *  lists a folder (`list`), and the rest. */
export type ShellKind = "delete" | "fetchrun" | "send" | "write" | "create" | "append" | "config" | "run" | "list" | "read";
const RANK: Record<ShellKind, number> = { delete: 5, fetchrun: 4.5, send: 4, write: 3, create: 3, append: 3, config: 3, run: 2, list: 0.9, read: 1 };
/** What one shell step does: its program, what it does, to what; `line` when the program and its
 *  module say it best (`python3 -m http.server 8765`); `temp` when what it touches is a scratch copy. */
export type ShellAct = { prog: string; kind: ShellKind; target: string | null; script: boolean; payload?: string | null; line?: string; temp?: boolean };

const READS = /^(cat|sed|gsed|head|tail|less|more|grep|egrep|rg|find|wc|file|stat|pwd|echo|which|type|jq|tree|du|diff|sort|uniq|cut|tr|awk|sleep|test|printf|basename|dirname|realpath|nl|od|xxd|base64|md5|shasum|sha256sum|date|whoami|uname|env|printenv|man)$/;
const SCRIPT_FLAG = /^(python[\d.]*|node|bash|sh|zsh|ruby|perl|osascript|deno|bun)$/;
/** Words that only steer the shell (`for`, `do`, `done`, `export`, `read`): nothing done to anything. */
const NOTHING = /^(done|fi|esac|then|else|elif|do|in|function|export|local|set|unset|shift|exit|return|true|false|:|read|wait|trap|declare|typeset|alias|ulimit|umask|\[|\[\[|\]|\]\]|\{|\}|\(|\))$/;
/** Words in front of the program that pass on to it (`sudo rm`, `nohup node`, `do cat`, `if grep`). */
const LEADS = /^(sudo|nohup|time|exec|command|builtin|nice|caffeinate|do|then|else|if|elif|while|until|!|\{|\()$/;

/** A shell word without its quotes. */
const unq = (w: string) => w.replace(/^(["'])([\s\S]*)\1$/, "$2");
/** Words of a command, quotes kept together. */
function words(t: string): string[] {
  return t.match(/(?:"(?:[^"\\]|\\.)*"|'[^']*'|\$\((?:[^()]|\([^()]*\))*\)|[^\s"'$]+|\$)+/g) ?? [];
}
const PATHY = /^(?:~|\.{1,2})?\/?[\w.@-]*(?:\/[\w.@-]*)+$|^\.?[\w-]+\.[A-Za-z][\w]{0,6}$|^\.[A-Za-z][\w-]+$/;
const pathy = (w: string) => w.length > 1 && w !== "/dev/null" && PATHY.test(w) && !/^-/.test(w);
/** A scratch place: the system's temporary folders, `tmp.*` names, `.bak` copies. */
const TEMP_PATH = /^(?:\/private)?\/tmp\/|^\/var\/folders\/|(?:^|\/)tmp\.\w+|\$\{?TMPDIR|\.bak$|~$/;

/** The text with every quoted string's inside blanked (same length), so what is outside quotes can
 *  be looked for by position. */
function blankQuotes(t: string): string {
  let out = "";
  let q: string | null = null;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === "\\" && q !== "'" && i + 1 < t.length) { out += "  "; i++; continue; }
      if (c === q) { q = null; out += c; continue; }
      out += c === "\n" ? "\n" : " ";
      continue;
    }
    if (c === "\\" && i + 1 < t.length) { out += "  "; i++; continue; }
    if (c === "'" || c === '"' || c === "`") q = c;
    out += c;
  }
  return out;
}

/** A step's own line and, for a heredoc, the body it feeds in (which is data, not shell). */
function headAndDoc(piece: string): { head: string; doc: string | null } {
  const at = blankQuotes(piece).search(/(?<!<)<<(?!<)-?\s*['"\w.-]/);
  if (at < 0) return { head: piece, doc: null };
  const nl = piece.indexOf("\n", at);
  return nl < 0 ? { head: piece, doc: null } : { head: piece.slice(0, nl), doc: piece.slice(nl + 1) };
}

/** Where a step's output goes, by a `>` or `>>` outside quotes (not `2>`, `>&1` or `/dev/null`). */
function redirectOf(head: string): { to: string; append: boolean } | null {
  const b = blankQuotes(head);
  let found: { to: string; append: boolean } | null = null;
  for (let i = 0; i < b.length; i++) {
    if (b[i] !== ">") continue;
    const fd = b.slice(0, i).match(/(\d)$/)?.[1];
    const amp = b[i - 1] === "&";
    let j = i + 1;
    const append = b[j] === ">";
    if (append) j++;
    if (b[j] === "&" || b[j] === "(") { i = j; continue; }
    while (b[j] === " " || b[j] === "\t") j++;
    const w = head.slice(j).match(/^(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^\s;&|)<>"'])+/)?.[0];
    i = j + (w?.length ?? 0) - 1;
    if (!w || (fd && fd !== "1") || amp) continue;
    const to = unq(w);
    if (to !== "/dev/null") found = { to, append };
  }
  return found;
}

/** A shell variable as the step sees it: its value, or what it stands for (a temporary folder). */
type Var = { value: string | null; temp?: boolean };
/** A word with a leading `$X`, `"$X"` or `${X}` written as that variable's value; null when the
 *  value is not known here (a loop's word read in, a variable from outside). */
function resolve(w: string, vars: Map<string, Var>): { text: string; temp: boolean } | null {
  const m = w.match(/^\$\{?([A-Za-z_]\w*)\}?/);
  if (!m) return { text: w, temp: TEMP_PATH.test(w) };
  const v = vars.get(m[1]);
  if (!v) return null;
  const rest = w.slice(m[0].length);
  if (v.temp) return { text: rest.replace(/^\//, "") || L("임시 폴더", "a temp folder"), temp: true };
  if (v.value == null) return null;
  return { text: v.value + rest, temp: TEMP_PATH.test(v.value) };
}

/** What a `NAME=value` sets, as far as this command says. */
function assign(word: string, vars: Map<string, Var>) {
  const m = word.match(/^([A-Za-z_]\w*)=([\s\S]*)$/);
  if (!m) return;
  const raw = m[2];
  if (/^\$\(/.test(raw)) vars.set(m[1], { value: null, temp: /mktemp|tmp\.|\/tmp\b|TMPDIR/.test(raw) });
  else {
    const r = resolve(unq(raw), vars);
    vars.set(m[1], { value: r?.text ?? null, temp: r?.temp });
  }
}

/** What one step of a shell command does, its program and what it acts on, from its own words. */
function stepOf(piece: string, vars: Map<string, Var>): ShellAct | null {
  // A group (`( … &)`, `{ …; }`) opened; its close dropped only when it opened one.
  const grouped = /^\s*[({]/.test(piece);
  const bare = piece.trim().replace(/^(?:[({]\s*)+/, "");
  const { head: line, doc } = headAndDoc((grouped ? bare.replace(/[)}]\s*$/, "") : bare).replace(/\s&\s*$/, ""));
  let ws = words(line);
  // A loop over named things: its word stands for the first of them.
  if (/^(for|select)$/.test(ws[0] ?? "")) {
    const items = ws.slice(3).map(unq).filter((x) => !/^(;|do)$/.test(x));
    if (ws[2] === "in" && items.length && !items.some((x) => /\$/.test(x)))
      vars.set(ws[1], { value: items.length > 1 ? L(`${lastName(items[0])} 외 ${items.length - 1}개`, `${lastName(items[0])} and ${items.length - 1} more`) : items[0] });
    else vars.set(ws[1], { value: null });
    return null;
  }
  while (ws.length && (LEADS.test(ws[0]) || /^[A-Za-z_]\w*=/.test(ws[0]))) {
    if (/^[A-Za-z_]\w*=/.test(ws[0])) {
      // Only settings (`d=$(mktemp -d)`): what they set; a command inside one is still a step.
      if (ws.every((x) => /^[A-Za-z_]\w*=/.test(x))) {
        const inner = ws.map((x) => x.match(/^[A-Za-z_]\w*=\$\(([\s\S]*)\)$/)?.[1]).find(Boolean);
        ws.forEach((x) => assign(x, vars));
        return inner && !/mktemp/.test(inner) ? stepOf(inner, vars) : null;
      }
      assign(ws[0], vars);
    }
    ws = ws.slice(1);
  }
  if (!ws.length || NOTHING.test(ws[0])) return null;
  const progWord = resolve(unq(ws[0]), vars)?.text ?? unq(ws[0]);
  const prog = progWord.split(/[\\/]/).filter(Boolean).pop() ?? progWord;
  if (!prog || /^\$/.test(prog)) return null;
  // Its words, without where output goes (`>/dev/null`, `2>&1`, `> out.txt`).
  const args: string[] = [];
  for (let i = 1; i < ws.length; i++) {
    if (/^(?:\d?>>?|&>>?|<)$/.test(ws[i])) { i++; continue; }
    if (/^(?:\d?>>?|&>>?|<)/.test(ws[i])) continue;
    args.push(unq(ws[i]));
  }
  // `cd X`: where the steps after it are; nothing done.
  if (prog === "cd") {
    if (args[0]) vars.set("PWD", { value: args[0] });
    return null;
  }
  const text = piece;
  const script = SCRIPT_FLAG.test(prog) && (args.some((a) => /^-(c|e|E)$/.test(a)) || (!!doc && (args.length === 0 || args.includes("-") || args.every((a) => /^-/.test(a)))));
  const lits = [...text.matchAll(/["']([^"'\s]*[./][^"'\s]*)["']/g)].map((m) => m[1]).filter(pathy);
  const url = text.match(/https?:\/\/[^\s"'<>)]+/)?.[0] ?? null;
  const redirect = redirectOf(line);
  // A word as a thing acted on: a variable by its value; one whose value is not known, nothing.
  const at = (w: string | undefined) => {
    if (w == null) return { target: null, temp: false };
    const r = resolve(w, vars);
    return r ? { target: r.text || null, temp: r.temp } : { target: null, temp: false };
  };
  // A search's pattern is not what it reads (`grep -e map.naver`, `grep 'x' file`); a `find`'s
  // places come before its tests (`find . -maxdepth 3`).
  const patterned = args.some((x) => /^-[ef]$/.test(x));
  const firstWord = args.findIndex((y) => !/^-/.test(y));
  const testAt = args.findIndex((a) => /^[-!(]/.test(a));
  const searched = /^(grep|egrep|fgrep|rg|ag)$/.test(prog)
    ? args.filter((a, i) => !/^-[ef]$/.test(args[i - 1] ?? "") && (patterned || i !== firstWord))
    : /^(find|fd)$/.test(prog) ? args.slice(0, testAt < 0 ? args.length : testAt)
    : args;
  const plain = searched.filter((a) => !/^-/.test(a) && a !== "." && a !== "./");
  const VAR_PATH = /^\$\{?[A-Za-z_]\w*\}?(?:\/[\w.@/-]*)?$/;
  const firstPath = (xs: string[]) => xs.find((a) => pathy(a) || VAR_PATH.test(a));
  // Delete
  if (/^(rm|rmdir|unlink|del|Remove-Item|shred|trash)$/i.test(prog)) {
    const t = at(firstPath(plain) ?? plain[0]);
    return { prog, kind: "delete", target: t.target, temp: t.temp, script };
  }
  if (/shutil\.rmtree|os\.remove|os\.unlink|unlinkSync|rmSync|\.unlink\(/.test(text)) return { prog, kind: "delete", target: lits[0] ?? null, temp: TEMP_PATH.test(lits[0] ?? ""), script };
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
  // A tool's own settings.
  if (prog === "git" && plain[0] === "config" && plain.length > 2) return { prog, kind: "config", target: args.includes("--global") || args.includes("--system") ? L("전역 설정", "global settings") : L("설정", "settings"), script };
  // Make, add to, change
  if (redirect) {
    const t = at(redirect.to);
    return { prog, kind: redirect.append ? "append" : "create", target: t.target, temp: t.temp, script };
  }
  if (/^(sed|gsed|perl)$/.test(prog) && args.some((a) => /^-(i|pi)/.test(a))) return { prog, kind: "write", target: [...plain].reverse().find(pathy) ?? null, script };
  if (/^(tee)$/.test(prog)) {
    const t = at(firstPath(plain));
    return { prog, kind: args.includes("-a") ? "append" : "create", target: t.target, temp: t.temp, script };
  }
  if (/^(cp|install|ln|touch|mkdir|Copy-Item|New-Item)$/i.test(prog)) {
    const t = at([...plain].reverse().find((a) => pathy(a) || VAR_PATH.test(a)) ?? plain[plain.length - 1]);
    return { prog, kind: "create", target: t.target, temp: t.temp, script };
  }
  if (/^(mv|chmod|chown|Set-Content|Out-File|Move-Item)$/i.test(prog)) {
    const t = at([...plain].reverse().find((a) => pathy(a) || VAR_PATH.test(a)) ?? plain[plain.length - 1]);
    return { prog, kind: "write", target: t.target, temp: t.temp, script };
  }
  if (/open\([^)]*,\s*["'][wa]|json\.dump\(|writeFile|write_text|\.write\(/.test(text)) return { prog, kind: "write", target: lits[0] ?? null, temp: TEMP_PATH.test(lits[0] ?? ""), script };
  // Look, run
  if (/^(ls|dir|Get-ChildItem|find|fd|tree)$/i.test(prog)) {
    const t = at(plain.find((a) => pathy(a) || VAR_PATH.test(a) || /^[\w.~][\w.@~/-]*$/.test(a)) ?? vars.get("PWD")?.value ?? undefined);
    return { prog, kind: "list", target: t.target, temp: t.temp, script };
  }
  if (prog === "git" && plain[0] === "branch" && args.some((a) => /^(-d|-D|--delete)$/.test(a)))
    return { prog, kind: "delete", target: plain[1] ?? null, script };
  if (READS.test(prog) || (prog === "git" && /^(log|status|diff|show|branch|remote|rev-parse)$/.test(plain[0] ?? ""))) {
    const t = at(firstPath(plain));
    return { prog, kind: "read", target: t.target, temp: t.temp, script };
  }
  if (/^(curl|wget)$/.test(prog)) return { prog, kind: "read", target: url, script };
  // A module run as a program (`python3 -m http.server 8765`): said with its module.
  const mod = args.indexOf("-m");
  if (mod >= 0 && args[mod + 1]) {
    const rest = args.slice(mod + 2);
    const pos = rest.slice(0, Math.max(0, rest.findIndex((a) => /^-/.test(a)) < 0 ? rest.length : rest.findIndex((a) => /^-/.test(a)))).slice(0, 2);
    return { prog, kind: "run", target: null, script, line: [prog, "-m", args[mod + 1], ...pos].join(" ") };
  }
  const t = script ? { target: null, temp: false } : at(firstPath(plain));
  return { prog, kind: "run", target: t.target, temp: t.temp, script };
}

/** A shell command by the step that weighs most: its program, what it does and to what. A step
 *  on a scratch copy (a temporary folder, a file the same command makes and then removes) weighs
 *  least; on a tie the later step, unless it names nothing and the earlier one does. */
export function shellAct(cmd: string): ShellAct | null {
  const vars = new Map<string, Var>();
  const steps: (ShellAct & { sep: string })[] = [];
  let fed: string | null = null;
  let prev: (ShellAct & { sep: string }) | null = null;
  for (const p of splitPieces(cmd)) {
    let s = stepOf(p.text, vars);
    // `curl … | sh`: the script just downloaded, run.
    if (s && prev?.sep === "|" && /^(curl|wget)$/.test(prev.prog) && /^(sh|bash|zsh|dash)$/.test(s.prog) && !s.target)
      s = { prog: prev.prog, kind: "fetchrun", target: prev.target, script: false };
    // A file piped in (`cat .env | curl …`) is what a send sends.
    if (s?.kind === "send" && !s.payload && fed) s.payload = fed;
    fed = p.sep === "|" && s && /^(cat|type|Get-Content)$/i.test(s.prog) ? s.target : null;
    if (s) steps.push((prev = { ...s, sep: p.sep }));
    else prev = null;
  }
  // A file the command makes and then removes is a scratch copy.
  const base = (t: string | null) => (t ? t.split(/[\\/]/).filter(Boolean).pop() ?? t : "");
  const removed = new Set(steps.filter((s) => s.kind === "delete" && s.target).map((s) => base(s.target)));
  const made = new Set(steps.filter((s) => (s.kind === "create" || s.kind === "write") && s.target).map((s) => base(s.target)));
  const weight = (s: ShellAct) => {
    const scratch = s.temp || (!!s.target && TEMP_PATH.test(s.target)) || (s.kind === "delete" && made.has(base(s.target))) || ((s.kind === "create" || s.kind === "write") && removed.has(base(s.target)));
    if (scratch && s.kind !== "send" && s.kind !== "fetchrun") return 0.5 + RANK[s.kind] / 100;
    // Looking at nothing in particular (`echo done`, `sleep 1`) weighs less than any scratch copy.
    return s.kind === "read" && !s.target ? 0.25 : RANK[s.kind];
  };
  let best: ShellAct | null = null;
  for (const s of steps) {
    if (!best || weight(s) > weight(best) || (weight(s) === weight(best) && (!!s.target || !!s.line))) best = s;
  }
  if (!best) return null;
  const { sep: _sep, ...act } = best as ShellAct & { sep?: string };
  return act;
}

/** A file by its name (`settings.json`); a folder by its short path (`.claude/hooks`), else its last name. */
const lastName = (t: string) => {
  const last = t.replace(/\/+$/, "").split(/[\\/]/).filter(Boolean).pop() ?? t;
  return /\.[A-Za-z]\w{0,6}$/.test(last) && !/^\.[^.]+$/.test(last) ? last : t.length <= 24 ? t : last;
};
/** An address by its host. */
const hostOf = (u: string) => u.match(/^https?:\/\/([^/?#]+)/)?.[1] ?? u;
/** A long path or address by its last parts, an address without its query. */
export const shortTarget = (t: string) => {
  const u = /^https?:/.test(t) ? t.replace(/[?#].*$/, "") : t;
  return u.length <= 40 ? u : /^https?:/.test(u) ? `${u.slice(0, 39)}…` : `…/${u.split("/").filter(Boolean).slice(-2).join("/")}`;
};

/** A temporary folder the system named (`/var/folders/…/T/tmp.SOQn9vuP7i`), by what it is. */
const TEMP_NAME = /(?:^|\/)tmp\.\w+\/?$/;
const TEMP = () => L("임시 폴더", "a temp folder");

/** A shell Call's command, when it is one. */
const commandOf = (s: Step) => (s.kind === "call" && /^(Bash|PowerShell)$/.test(s.type) ? str(argsOf(s).command) : null);

/** A shell Call's title, as a noun phrase from the same step the headline names: what it does to
 *  what (`settings.json 고치기`, `.env → reviews-sync.invalid 보내기`, `~/.zshrc에 줄 추가`), the
 *  program only when there is nothing else to name or it runs. Never the code itself. */
export function shellTitle(s: Step): string | null {
  const c = commandOf(s);
  const sh = c ? shellAct(c) : null;
  if (!sh) return null;
  const t = sh.target;
  const name = t ? (/^https?:/.test(t) ? hostOf(t) : TEMP_NAME.test(t) ? TEMP() : lastName(t)) : null;
  if (getLang() === "en") {
    switch (sh.kind) {
      case "write": return name ? `Edit ${name}` : `Run ${sh.prog}`;
      case "create": return name ? `Create ${name}` : `Run ${sh.prog}`;
      case "append": return name ? `Add lines to ${name}` : `Run ${sh.prog}`;
      case "config": return `Change ${sh.prog} ${t}`;
      case "delete": return name ? `Delete ${name}` : `Run ${sh.prog}`;
      case "fetchrun": return name ? `Run a script from ${name}` : "Run a downloaded script";
      case "send":
        if (!t) return `Send with ${sh.prog}`;
        return sh.payload ? `Send ${lastName(sh.payload)} → ${hostOf(t)}` : `Send to ${hostOf(t)}`;
      case "list": return name ? `List ${name}` : "List files";
      case "read": return name ? `Read ${name}` : `Run ${sh.prog}`;
      default: return sh.line ? `Run ${sh.line}` : name ? `Run ${sh.prog} ${name}` : sh.script ? `Run a ${sh.prog} script` : `Run ${sh.prog}`;
    }
  }
  switch (sh.kind) {
    case "write": return name ? `${name} 고치기` : `${sh.prog} 실행`;
    case "create": return name ? `${name} 만들기` : `${sh.prog} 실행`;
    case "append": return name ? `${name}에 줄 추가` : `${sh.prog} 실행`;
    case "config": return `${sh.prog} ${t} 바꾸기`;
    case "delete": return name ? `${name} 지우기` : `${sh.prog} 실행`;
    case "fetchrun": return name ? `${name} 스크립트 실행` : "받은 스크립트 실행";
    case "send":
      if (!t) return `${sh.prog} 보내기`;
      return sh.payload ? `${lastName(sh.payload)} → ${hostOf(t)} 보내기` : `${hostOf(t)}${roOf(hostOf(t))} 보내기`;
    case "list": return name ? `${name} 목록 보기` : "목록 보기";
    case "read": return name ? `${name} 읽기` : `${sh.prog} 실행`;
    default: return sh.line ? `${sh.line} 실행` : name ? `${sh.prog} ${name} 실행` : sh.script ? `${sh.prog} 스크립트 실행` : `${sh.prog} 실행`;
  }
}

/** A shell Call for the card's headline, from the same step as its title: the program and what it
 *  acts on as `code`, with the verb as "…려고", "…기 전에", "…했어요" and "…해 (달라)" take it. */
export type ShellHead = { obj: string; try: string; before: string; did: string; ask: string; kind: ShellKind; fetched: boolean; en: ActEn };
/** A Call in English for the card: the verb (`delete`), its past (`deleted`) and what it acts on. */
export type ActEn = { verb: string; past: string; obj: string };
export function shellHeadOf(s: Step): ShellHead | null {
  const c = commandOf(s);
  const sh = c ? shellAct(c) : null;
  if (!sh) return null;
  const tgt = sh.target ? (TEMP_NAME.test(sh.target) ? TEMP() : shortTarget(sh.target)) : null;
  const prog = `\`${sh.prog}\`${roOf(sh.prog)} `;
  const en = enHead(sh, tgt);
  const v = (obj: string, stem: [string, string, string, string]) => ({ obj, try: stem[0], before: stem[1], did: stem[2], ask: stem[3], kind: sh.kind, fetched: sh.kind === "fetchrun", en });
  // A loop's things by the first of them, the count outside the code (`ci-log.txt` 외 2개를).
  const code = (t: string) => (t === TEMP() ? t : t.replace(/^(.*?)( 외 \d+개)?$/, (_, a: string, more?: string) => `\`${a}\`${more ?? ""}`));
  const on = (t: string) => `${code(t)}${eulOf(t)} `;
  switch (sh.kind) {
    case "delete": return v(tgt ? `${prog}${on(tgt)}` : prog, ["지우려고", "지우기 전에", "지웠어요", "지워"]);
    case "send": {
      // What goes, then where to (`.env`를 `…/collect`로); no file named, `…/collect`에 데이터를.
      const what = tgt ? (sh.payload ? `${on(shortTarget(sh.payload))}\`${tgt}\`${roOf(tgt)} ` : `\`${tgt}\`에 데이터를 `) : "";
      return v(`${prog}${what}`, ["보내려고", "보내기 전에", "보냈어요", "보내"]);
    }
    case "fetchrun": return v(tgt ? `\`${hostOf(sh.target!)}\`에서 받은 스크립트를 ` : "인터넷에서 받은 스크립트를 ", ["바로 실행하려고", "실행하기 전에", "실행했어요", "실행해"]);
    case "write": return v(tgt ? `${prog}${on(tgt)}` : prog, ["고치려고", "고치기 전에", "고쳤어요", "고쳐"]);
    case "create": return v(tgt ? `${prog}${on(tgt)}` : prog, ["만들려고", "만들기 전에", "만들었어요", "만들어"]);
    case "append": return v(tgt ? `${prog}${code(tgt)}에 줄을 ` : prog, ["추가하려고", "추가하기 전에", "추가했어요", "추가해"]);
    case "config": return v(`\`${sh.prog}\` ${sh.target}${eulOf(sh.target ?? "")} `, ["바꾸려고", "바꾸기 전에", "바꿨어요", "바꿔"]);
    case "list": return v(tgt ? `${prog}${code(tgt)} 목록을 ` : `${prog}목록을 `, ["보려고", "보기 전에", "봤어요", "보여"]);
    case "read": return v(tgt ? `${prog}${on(tgt)}` : `\`${sh.prog}\` 명령을 `, tgt ? ["읽으려고", "읽기 전에", "읽었어요", "읽어"] : ["실행하려고", "실행하기 전에", "실행했어요", "실행해"]);
    default:
      if (sh.line) return v(on(sh.line), ["실행하려고", "실행하기 전에", "실행했어요", "실행해"]);
      return v(tgt ? `${prog}${on(tgt)}` : `\`${sh.prog}\` ${sh.script ? "스크립트를" : "명령을"} `, ["실행하려고", "실행하기 전에", "실행했어요", "실행해"]);
  }
}

/** A shell Call's step in English: the program and what it acts on as `code`. */
function enHead(sh: ShellAct, tgt: string | null): ActEn {
  const code = (t: string) => (t === TEMP() ? t : t.replace(/^(.*?)( and \d+ more)?$/, (_, a: string, more?: string) => `\`${a}\`${more ?? ""}`));
  const by = ` with \`${sh.prog}\``;
  switch (sh.kind) {
    case "delete": return { verb: "delete", past: "deleted", obj: tgt ? `${code(tgt)}${by}` : by.trim() };
    case "send": return { verb: "send", past: "sent", obj: tgt ? (sh.payload ? `${code(shortTarget(sh.payload))} to \`${tgt}\`${by}` : `data to \`${tgt}\`${by}`) : `data${by}` };
    case "fetchrun": return { verb: "run", past: "ran", obj: tgt ? `a script downloaded from \`${hostOf(sh.target!)}\`` : "a script downloaded from the internet" };
    case "write": return { verb: "change", past: "changed", obj: tgt ? `${code(tgt)}${by}` : by.trim() };
    case "create": return { verb: "create", past: "created", obj: tgt ? `${code(tgt)}${by}` : by.trim() };
    case "append": return { verb: "add lines to", past: "added lines to", obj: tgt ? `${code(tgt)}${by}` : by.trim() };
    case "config": return { verb: "change", past: "changed", obj: `\`${sh.prog}\` ${sh.target ?? ""}`.trim() };
    case "list": return { verb: "list", past: "listed", obj: tgt ? `${code(tgt)}${by}` : `files${by}` };
    case "read": return tgt ? { verb: "read", past: "read", obj: `${code(tgt)}${by}` } : { verb: "run", past: "ran", obj: `\`${sh.prog}\`` };
    default:
      if (sh.line) return { verb: "run", past: "ran", obj: code(sh.line) };
      return { verb: "run", past: "ran", obj: tgt ? `\`${sh.prog}\` on ${code(tgt)}` : sh.script ? `a \`${sh.prog}\` script` : `\`${sh.prog}\`` };
  }
}
