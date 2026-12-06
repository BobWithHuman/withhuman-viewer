// A shell command split into its top-level pieces, as it runs them.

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
