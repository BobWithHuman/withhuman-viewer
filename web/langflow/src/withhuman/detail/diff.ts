// An edit's text before and after as the lines it changed: removed and added lines with a few
// unchanged ones around them, in pieces where far apart. For reading: what the record keeps is
// the two texts, and only what they are is shown.

export type DiffLine = { sign: "+" | "-" | " "; text: string };
export type Diff = { pieces: DiffLine[][]; add: number; del: number };

/** Lines kept around a change. */
const AROUND = 3;
/** Past this many cells the lines are not matched up: all removed, then all added. */
const MAX_CELLS = 2_000_000;

const linesOf = (t: string) => (t === "" ? [] : t.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n"));

/** Every line of `old` and `new` in order, each kept, removed or added (longest common lines). */
export function lineDiff(old: string, now: string): DiffLine[] {
  const a = linesOf(old);
  const b = linesOf(now);
  // The same start and end need no matching.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  const head: DiffLine[] = a.slice(0, start).map((text) => ({ sign: " ", text }));
  const tail: DiffLine[] = a.slice(a.length - end).map((text) => ({ sign: " ", text }));
  let middle: DiffLine[];
  if (x.length * y.length > MAX_CELLS) {
    middle = [...x.map((text) => ({ sign: "-" as const, text })), ...y.map((text) => ({ sign: "+" as const, text }))];
  } else {
    // How long the common lines are from each pair of places on.
    const w = y.length + 1;
    const len = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--)
      for (let j = y.length - 1; j >= 0; j--)
        len[i * w + j] = x[i] === y[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
    middle = [];
    let i = 0;
    let j = 0;
    while (i < x.length && j < y.length) {
      if (x[i] === y[j]) {
        middle.push({ sign: " ", text: x[i] });
        i++;
        j++;
      } else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) middle.push({ sign: "-", text: x[i++] });
      else middle.push({ sign: "+", text: y[j++] });
    }
    while (i < x.length) middle.push({ sign: "-", text: x[i++] });
    while (j < y.length) middle.push({ sign: "+", text: y[j++] });
  }
  return [...head, ...middle, ...tail];
}

/** The changed lines with `AROUND` kept lines on each side, in pieces where they are further apart. */
export function diffOf(old: string, now: string): Diff {
  const all = lineDiff(old, now);
  const changed = all.map((l, i) => (l.sign === " " ? -1 : i)).filter((i) => i >= 0);
  const pieces: DiffLine[][] = [];
  let from = -1;
  let to = -1;
  for (const i of changed) {
    if (from >= 0 && i - AROUND <= to + AROUND + 1) to = i;
    else {
      if (from >= 0) pieces.push(all.slice(Math.max(0, from - AROUND), Math.min(all.length, to + AROUND + 1)));
      from = i;
      to = i;
    }
  }
  if (from >= 0) pieces.push(all.slice(Math.max(0, from - AROUND), Math.min(all.length, to + AROUND + 1)));
  return { pieces, add: all.filter((l) => l.sign === "+").length, del: all.filter((l) => l.sign === "-").length };
}
