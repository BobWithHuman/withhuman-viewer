// A light tint for one line of shell as written: program, flags, strings, variables, comments,
// operators; long absolute paths found so they can be shown by their last segments.

/** Classes for a light tint of one line of shell: program, flags, strings, variables, comments. */
export type Tok = { t: string; k: "prog" | "flag" | "str" | "var" | "com" | "op" | null };
export function tokens(line: string): Tok[] {
  const out: Tok[] = [];
  const re = /(#.*$)|('(?:[^'\\]|\\.)*'?|"(?:[^"\\]|\\.)*"?)|(\$\{?\w+\}?|\$\()|(&&|\|\||[|;&]|\d?>>?|<)|(\s+)|([^\s'"|;&<>$#]+|.)/g;
  let m: RegExpExecArray | null;
  let head = true;
  while ((m = re.exec(line))) {
    const [all, com, s, v, op, sp, w] = m;
    if (com && (m.index === 0 || /\s/.test(line[m.index - 1]))) { out.push({ t: all, k: "com" }); continue; }
    if (s) { out.push({ t: s, k: "str" }); head = false; continue; }
    if (v) { out.push({ t: v, k: "var" }); if (v !== "$(") head = false; continue; }
    if (op) { out.push({ t: op, k: "op" }); head = /^(&&|\|\||[|;&])$/.test(op); continue; }
    if (sp) { out.push({ t: sp, k: null }); continue; }
    const word = w ?? all;
    if (word === "(" || word === ")") { out.push({ t: word, k: null }); continue; }
    if (head && !/^\w+=/.test(word)) { out.push({ t: word, k: "prog" }); head = false; continue; }
    out.push({ t: word, k: word.startsWith("-") ? "flag" : null });
  }
  return out;
}

/** Absolute paths of four or more segments in a line (not inside a URL), as [start, end, short]. */
export function longPaths(line: string): [number, number, string][] {
  const out: [number, number, string][] = [];
  const re = /(?:~|(?<![\w:\/.]))(\/[^\/\s"'`;|&<>()]+(?: (?=[A-Z][^\/\s"']*(?:\/|"|'|$))[^\/\s"'`;|&<>()]+)*){4,}\/?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    const segs = m[0].replace(/\/$/, "").split("/").filter(Boolean);
    const last = segs[segs.length - 1];
    const keep = last.length >= 8 ? [last] : segs.slice(-2);
    out.push([m.index, m.index + m[0].length, `…/${keep.join("/")}`]);
  }
  return out;
}
export type Piece = { text: string; start: number; end: number; sep: string };
/** Top-level pieces of a command, each with the separator that ends it. */
export function splitPieces(cmd: string): Piece[] {
  const out: Piece[] = [];
  let start = 0;
  let depth = 0;
  let q: "'" | '"' | "`" | null = null;
  const docs: { tag: string; dash: boolean }[] = [];
  const push = (end: number, sep: string, next: number) => {
    out.push({ text: cmd.slice(start, end), start, end, sep });
    start = next;
  };
  let i = 0;
  while (i < cmd.length) {
    const c = cmd[i];
    if (q) {
      if (c === "\\" && q !== "'") i += 2;
      else {
        if (c === q) q = null;
        i++;
      }
      continue;
    }
    if (c === "\\") { i += 2; continue; }
    if (c === "'" || c === '"' || c === "`") { q = c; i++; continue; }
    if (c === "#" && (i === 0 || /\s/.test(cmd[i - 1]))) {
      while (i < cmd.length && cmd[i] !== "\n") i++;
      continue;
    }
    if (c === "<" && cmd[i + 1] === "<" && cmd[i + 2] !== "<") {
      const m = cmd.slice(i).match(/^<<(-?)\s*(['"]?)([\w.-]+)\2/);
      if (m) { docs.push({ tag: m[3], dash: m[1] === "-" }); i += m[0].length; continue; }
    }
    if (c === "(" ) { depth++; i++; continue; }
    if (c === ")") { depth = Math.max(0, depth - 1); i++; continue; }
    if (depth > 0) { i++; continue; }
    if (c === "\n") {
      // A heredoc's body belongs to the step that opened it.
      let j = i + 1;
      while (docs.length) {
        const d = docs.shift()!;
        while (j < cmd.length) {
          const e = cmd.indexOf("\n", j);
          const line = cmd.slice(j, e < 0 ? cmd.length : e);
          j = e < 0 ? cmd.length : e + 1;
          if ((d.dash ? line.trim() : line) === d.tag) break;
        }
      }
      if (j > i + 1) { push(j > 0 && cmd[j - 1] === "\n" ? j - 1 : j, "\n", j); i = j; continue; }
      push(i, "\n", i + 1); i++; continue;
    }
    const two = cmd.slice(i, i + 2);
    if (two === "&&" || two === "||") { push(i, two, i + 2); i += 2; continue; }
    if (c === ";") { push(i, ";", i + 1); i++; continue; }
    if (c === "|") { push(i, "|", i + (cmd[i + 1] === "&" ? 2 : 1)); i += cmd[i + 1] === "&" ? 2 : 1; continue; }
    if (c === "&" && cmd[i - 1] !== ">" && cmd[i - 1] !== "<" && cmd[i + 1] !== ">") { push(i, "&", i + 1); i++; continue; }
    i++;
  }
  if (start < cmd.length) push(cmd.length, "", cmd.length);
  return out.filter((p) => p.text.trim());
}

// --- a command as steps ------------------------------------------------------

/** The code an inline script carries (`python3 -c '…'`, `node -e '…'`, a heredoc), in its own lines. */
export type Script = { lang: "py" | "js" | "sh" | "other"; lines: { text: string; indent: number }[] };
/** A `s/OLD/NEW/` substitution, its halves as a person would read them. */
export type Sub = { find: string; replace: string; flags: string };
/** One step of a chain: what it runs, and the separator after it (`&&`, `;`, `||`, a line break). */
export type ShellStep = { text: string; head: string; sep: string; script?: Script; sub?: Sub; raw?: string };

const SCRIPT_PROG = /^(python[\d.]*|node|bash|sh|zsh|osascript|ruby|perl|deno|bun)$/;
const langOf = (p: string): Script["lang"] => (/^python/.test(p) ? "py" : /^(node|deno|bun)$/.test(p) ? "js" : /^(bash|sh|zsh)$/.test(p) ? "sh" : "other");

/** Words of a shell step with where each starts, quotes kept together. */
function wordsAt(t: string): { w: string; at: number }[] {
  return [...t.matchAll(/(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^\s"']+)+/g)].map((m) => ({ w: m[0], at: m.index ?? 0 }));
}
const unquote = (w: string) => (/^'[\s\S]*'$/.test(w) ? w.slice(1, -1) : /^"[\s\S]*"$/.test(w) ? w.slice(1, -1).replace(/\\(["\\$`])/g, "$1") : w);

/** Lines without the indent they all share, blank ends dropped. */
function dedent(lines: string[]): string[] {
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const cut = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^\s*/)![0].length));
  return lines.map((l) => l.slice(Number.isFinite(cut) ? cut : 0));
}

/** A line of code split at its top-level `;` (outside strings, regexes, parentheses and brackets). */
function splitStatements(line: string, js: boolean): string[] {
  const out: string[] = [];
  let q: string | null = null;
  let depth = 0;
  let from = 0;
  let prev = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === "\\") { i++; continue; }
      if (q === "[" ? c === "]" : c === q) q = q === "[" ? "/" : null;
      else if (q === "/" && c === "[") q = "[";
      continue;
    }
    if (c === "'" || c === '"' || (js && c === "`")) { q = c; continue; }
    if (js && c === "/" && line[i + 1] !== "/" && line[i + 1] !== "*" && (!prev || /[(,=:[!&|?{};]/.test(prev))) { q = "/"; continue; }
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth = Math.max(0, depth - 1);
    else if (c === ";" && depth === 0) {
      const s = line.slice(from, i + (js ? 1 : 0)).trim();
      if (s && s !== ";") out.push(s);
      from = i + 1;
    }
    if (!/\s/.test(c)) prev = c;
  }
  const rest = line.slice(from).trim();
  if (rest) out.push(rest);
  return out.length ? out : [line];
}

/** A script's lines, one statement each, indented by its braces (and under a bare `for(…)`). */
function scriptLines(code: string, lang: Script["lang"]): Script["lines"] {
  const raw = code.includes("\n") ? dedent(code.split("\n")) : [code.trim()];
  if (lang === "py") {
    if (raw.length > 1) return raw.map((text) => ({ text, indent: 0 }));
    return splitStatements(raw[0], false).map((text) => ({ text, indent: 0 }));
  }
  if (lang !== "js") return raw.map((text) => ({ text, indent: 0 }));
  const out: Script["lines"] = [];
  let depth = 0;
  let hang = false;
  for (const l of raw) {
    for (const st of splitStatements(l, true)) {
      const opens = (st.match(/\{/g) ?? []).length;
      const closes = (st.match(/\}/g) ?? []).length;
      const lead = st.startsWith("}") ? 1 : 0;
      out.push({ text: st, indent: Math.max(0, depth - lead) + (hang ? 1 : 0) });
      depth = Math.max(0, depth + opens - closes);
      hang = /^(for|while|if)\s*\(.*\)$/.test(st) && !st.includes("{");
    }
  }
  return out;
}

/** `s<d>OLD<d>NEW<d>flags`, split at its unescaped delimiters; the escapes a regex needs undone. */
function subOf(script: string): Sub | null {
  if (!/^s[^\w\s\\]/.test(script)) return null;
  const d = script[1];
  const parts: string[] = [];
  let cur = "";
  for (let i = 2; i < script.length; i++) {
    const c = script[i];
    if (c === "\\" && i + 1 < script.length) { cur += c + script[i + 1]; i++; continue; }
    if (c === d && parts.length < 2) { parts.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (parts.length < 2) return null;
  const plain = (t: string) => t.split(`\\${d}`).join(d).replace(/\\\//g, "/").replace(/\\\*/g, "*");
  return { find: plain(parts[0]), replace: plain(parts[1]), flags: cur };
}

/** One step as shown: an inline script or a substitution taken out of its line. */
function stepView(t: string, sep: string): ShellStep {
  const ws = wordsAt(t);
  let k = 0;
  while (k < ws.length && /^[A-Za-z_]\w*=/.test(ws[k].w)) k++;
  const progWord = ws[k]?.w.replace(/^\(+/, "") ?? "";
  const prog = unquote(progWord).split(/[\\/]/).filter(Boolean).pop() ?? "";
  // A heredoc: its body under the line that opened it.
  const doc = t.match(/<<-?\s*(['"]?)([\w.-]+)\1/);
  if (doc && t.includes("\n")) {
    const [first, ...rest] = t.split("\n");
    const end = rest.findIndex((l) => l.trim() === doc[2]);
    const body = end >= 0 ? rest.slice(0, end) : rest;
    const after = end >= 0 ? rest.slice(end + 1).join("\n").trim() : "";
    return { text: t, head: first + (after ? ` ${after}` : ""), sep, script: { lang: langOf(prog), lines: dedent(body).map((text) => ({ text, indent: 0 })) } };
  }
  // sed 's/OLD/NEW/' file, perl -pi -e 's/…/…/' file.
  if (/^(sed|gsed|perl)$/.test(prog)) {
    const args = ws.slice(k + 1);
    const at = prog === "perl" ? args.findIndex((a, i) => i > 0 && /^-\w*e$/.test(args[i - 1].w)) : args.findIndex((a) => /^['"]/.test(a.w) && /^s./.test(unquote(a.w)));
    if (at >= 0) {
      const script = unquote(args[at].w);
      const flags = args.filter((a, i) => i !== at && /^-/.test(a.w)).map((a) => a.w);
      // The files it reads, and where its output goes as `→ file` (`2>/dev/null` and the like dropped).
      const files: string[] = [];
      let to: string | null = null;
      for (let i = 0; i < args.length; i++) {
        const w = args[i].w;
        if (i === at || /^-/.test(w) || unquote(w) === "") continue;
        const r = w.match(/^(\d?)(>>?)(.*)$/);
        if (r) {
          const dest = r[3] || args[++i]?.w || "";
          if (!r[1] || r[1] === "1") if (dest && !/^&/.test(dest) && unquote(dest) !== "/dev/null") to = dest;
          continue;
        }
        files.push(w);
      }
      const head = [[prog, ...flags].join(" "), ...files].join(" · ") + (to ? ` → ${to}` : "");
      const sub = subOf(script);
      return sub ? { text: t, head, sep, sub } : { text: t, head, sep, raw: script };
    }
  }
  // python3 -c '…', node -e '…', bash -c '…', osascript -e '…'.
  if (SCRIPT_PROG.test(prog)) {
    const args = ws.slice(k + 1);
    const at = args.findIndex((a, i) => i > 0 && /^-[A-Za-z]*[ceE]$/.test(args[i - 1].w) && /^['"]/.test(a.w));
    if (at >= 0) {
      const a = args[at];
      const head = (t.slice(0, a.at).trimEnd() + " " + t.slice(a.at + a.w.length).trim()).trim();
      return { text: t, head, sep, script: { lang: langOf(prog), lines: scriptLines(unquote(a.w), langOf(prog)) } };
    }
  }
  return { text: t, head: t, sep };
}

/** A command as the steps a person would follow: one per `&&`, `;`, `||`, `&` or line break, a
 *  pipeline kept whole; inline scripts and substitutions taken out into their own lines. */
export function stepsOf(cmd: string): ShellStep[] {
  const out: { text: string; sep: string }[] = [];
  let cur: { text: string; sep: string } | null = null;
  for (const p of splitPieces(cmd)) {
    if (cur && cur.sep === "|") { cur.text += ` | ${p.text.trim()}`; cur.sep = p.sep; continue; }
    if (cur) out.push(cur);
    cur = { text: p.text.trim(), sep: p.sep };
  }
  if (cur) out.push(cur);
  return out.filter((s) => s.text).map((s) => stepView(s.text, s.sep));
}
