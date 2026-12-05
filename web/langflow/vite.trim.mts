// withhuman: what the app's page (npm run build:app) leaves out of Langflow, all of it inlined
// into src/ui/langflow.html otherwise: the locales but Korean and English, the brand icons but
// the agents' and services' the record draws, and Langflow's editors, tables and viewers that
// no WithHuman screen opens (each an empty module whose every export does nothing).

import type { Plugin } from "vite";

/** Brand icons a WithHuman screen names (chrome/agent-icon.tsx AGENT_ICON, flow/convert.ts LOGO). */
const ICONS = new Set(["Claude", "Anthropic", "OpenAI", "Cursor", "Github", "GitHub", "GoogleGenerativeAI", "Hermes", "OpenClaw", "Notion", "Postgres", "Slack", "Python"]);
const UNUSED = /^(elkjs|react-ace|ace-builds|ag-grid-community|ag-grid-react|openseadragon|pdfjs-dist|react-pdf|vanilla-jsoneditor|react-syntax-highlighter)(\/|$)/;
const STUB = "\0withhuman-trim";

export function trim(): Plugin {
  return {
    name: "withhuman-trim",
    enforce: "pre",
    resolveId(source) {
      return UNUSED.test(source) ? STUB : null;
    },
    // Langflow's index.html loads the ace editor by itself.
    transformIndexHtml(html) {
      return html.replace(/\s*<script\s+src="\/node_modules\/ace-builds\/[^"]*"[^>]*><\/script>/, "");
    },
    load(id) {
      if (id === STUB)
        return {
          code: `const f = function () { return null; };
const stub = new Proxy(f, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" || k === "__esModule" ? undefined : stub),
  apply: () => null,
  construct: () => stub,
});
export default stub;`,
          syntheticNamedExports: true,
        };
      const path = id.replace(/\\/g, "/").split("?")[0];
      // Langflow loads a locale by the language picked (src/i18n.ts); the app has two.
      if (/\/src\/locales\/[^/]+\.json$/.test(path) && !/\/(ko|en)\.json$/.test(path)) return "{}";
      return null;
    },
    transform(code, id) {
      if (!id.replace(/\\/g, "/").endsWith("/src/icons/lazyIconImports.ts")) return null;
      const entries = [...code.matchAll(/^\s{2}(["\w ]+):\s*\(\)\s*=>[\s\S]*?\}\)\),?\n/gm)];
      const kept = entries.filter((m) => ICONS.has(m[1].replace(/"/g, ""))).map((m) => m[0]);
      if (!entries.length) this.error("lazyIconImports.ts: no entries found");
      return { code: `export const lazyIconsMapping = {\n${kept.join("")}};\n`, map: null };
    },
  };
}
