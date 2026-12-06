// Secret-looking values cut to their first and last four characters ("wk_l…a2c4"), the way the
// engine masks the values it knows: a key by a known prefix, the value of a name that says key,
// token, secret or password (in an env line, a query string, JSON or a header), a bearer token.
// Ordinary words, paths and URLs without such a value stay as they are. The same value is always
// cut the same way, so what is matched across steps (a value and where it came from) still meets.

import type { RecordData, Step } from "../types";

/** A value cut: its first and last four characters, or only its first for a short one. */
export const cut = (v: string) => (v.length >= 12 ? `${v.slice(0, 4)}…${v.slice(-4)}` : `${v.slice(0, 1)}…`);

/** Keys by their issuer's prefix. */
const PREFIXED =
  /(?<![A-Za-z0-9_-])(?:(?:wk_live_|wk_test_|sk_live_|sk_test_|pk_live_|rk_live_|ghp_|gho_|ghs_|ghu_|ghr_|github_pat_|kk_|sk-(?:proj-|ant-)?|xox[abpr]-)[A-Za-z0-9_-]{8,}|AKIA[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{30,})/g;

/** A name that holds a secret: a part of it says key, token, secret or password ("WEATHER_API_KEY",
 * "apiKey", "X-Api-Key"), or it is a query's short key name (`k`). */
const SECRET_NAME = /(?:^|[_.-])(?:api_?key|apikey|key|token|secret|password|passwd|pass|pwd|auth|credentials?)$|(?:^|[_.-])(?:api_?key|key|token|secret|password|passwd|pass|pwd)(?=[_.-])/i;
const CAMEL = /[a-z](?:Key|Token|Secret|Password)$/;
const QUERY_NAME = /^(?:k|key|apikey|api_key|token|access_token|auth|sig|signature|secret|password)$/i;
const named = (name: string) => (SECRET_NAME.test(name) || CAMEL.test(name)) && !/(?:^|[_.-])(?:url|uri|path|file|dir|name|id|type|count|len|length|size)$/i.test(name);

/** A value not to cut: empty or short, already cut, a variable or a placeholder, a path or a URL. */
const kept = (v: string) =>
  v.length < 6 ||
  /…|\*{3,}|•/.test(v) ||
  /^\$|^%|^<.*>$|^\{\{/.test(v) ||
  /^(?:https?:\/\/|\.{0,2}\/|~\/)/i.test(v) ||
  /\.(?:pem|key|crt|json|txt|env|ya?ml|toml|ini|cfg)$/i.test(v) ||
  /^(?:true|false|null|none|undefined|required|optional|string|number)$/i.test(v);

/** A name that says more than "key": an API key, a token, a secret, a password. */
const STRONG = /api_?key|apikey|token|secret|pass|pwd|auth|credential|[a-z](?:Token|Secret|Password)$/i;
/** A value that looks generated rather than named: letters with three or more digits, or a long
 * hex or base64 run with digits in it. */
const made = (v: string) =>
  (v.length >= 12 && (v.match(/\d/g)?.length ?? 0) >= 3 && /[A-Za-z]/.test(v) && !/^[a-z]+(?:-[a-z0-9]+)+$/.test(v)) ||
  (/^[A-Za-z0-9+/=_]{24,}$/.test(v) && /\d/.test(v));

/** `NAME=value` (an env line, a flag, a query) and `"name": "value"` / `name: value` (JSON, YAML, a header). */
const PAIR = /(["']?)([A-Za-z][A-Za-z0-9_.-]*)\1(\s*(?:=|:(?!\/\/))\s*)(["']?)([^\s"'`&;,)}\]\\<>]+)/g;
/** A bearer or basic token after its scheme. */
const BEARER = /\b(Bearer|Basic|token)(\s+)([A-Za-z0-9._~+/=-]{20,})/g;

/** `text` with its secret-looking values cut. */
export function maskSecrets(text: string): string {
  if (!text) return text;
  let out = text.replace(PREFIXED, (v) => cut(v));
  out = out.replace(PAIR, (whole, q, name: string, sep: string, vq, value: string, at: number, all: string) => {
    if (kept(value)) return whole;
    const eq = sep.trim() === "=";
    const query = eq && /[?&]$/.test(all.slice(0, at));
    const cutIt =
      (query && QUERY_NAME.test(name)) ||
      // A name that says token, secret or password after `=` (an env line, a flag); one that only
      // says key, or any after a colon (JSON, YAML, a header, prose), when the value looks made.
      (named(name) && ((eq && STRONG.test(name)) || made(value)));
    return cutIt ? `${q}${name}${q}${sep}${vq}${cut(value)}` : whole;
  });
  return out.replace(BEARER, (whole, scheme, sp, value: string) => (kept(value) ? whole : `${scheme}${sp}${cut(value)}`));
}

const m = (v: string | null | undefined) => (typeof v === "string" ? maskSecrets(v) : v);

/** A step with every text the page shows from it masked: its name, its text box, its arguments,
 * its edits, what the engine caught, its rows, the person's answers, what the hook said, the values. */
export function maskStep(s: Step): Step {
  return {
    ...s,
    name: maskSecrets(s.name),
    text: s.text && { ...s.text, body: maskSecrets(s.text.body), mark: m(s.text.mark) ?? undefined },
    input: m(s.input),
    change: s.change?.map((c) => ({ ...c, old: maskSecrets(c.old), new: maskSecrets(c.new) })),
    catch: s.catch && { ...s.catch, sub: maskSecrets(s.catch.sub), para: m(s.catch.para) ?? undefined },
    detail: s.detail?.map(([k, v]) => [k, typeof v === "string" ? maskSecrets(v) : v] as [string, string]),
    answers: s.answers?.map(maskSecrets),
    secrets: s.secrets?.map((x) => ({ ...x, text: m(x.text) })),
    why: s.why && {
      ...s.why,
      said: m(s.why.said),
      values: s.why.values?.map((v) => ({ ...v, value: m(v.value) ?? undefined })),
      evidence: s.why.evidence && { ...s.why.evidence, source: s.why.evidence.source && { ...s.why.evidence.source, value: m(s.why.evidence.source.value) ?? undefined } },
    },
  };
}

/** The record with its secret-looking values masked wherever the page shows them. */
export function maskRecord(rec: RecordData): RecordData {
  return {
    ...rec,
    session: rec.session && { ...rec.session, title: maskSecrets(rec.session.title), others: rec.session.others?.map(maskSecrets) },
    steps: rec.steps.map(maskStep),
    shell: rec.shell && { ...rec.shell, sessions: rec.shell.sessions?.map((x) => ({ ...x, title: maskSecrets(x.title) })) },
  };
}
