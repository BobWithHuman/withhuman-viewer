// An agent's logo, from Langflow's own icon set (src/icons): Claude, OpenAI for Codex, Cursor,
// GitHub for Copilot, Google's mark for Antigravity (its app, CLI and IDE), Hermes's and OpenClaw's
// own (added to the set); any other agent a bot.

import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { cn } from "@/utils/utils";

export const AGENT_ICON: Record<string, string> = {
  claude: "Claude",
  codex: "OpenAI",
  cursor: "Cursor",
  copilot: "Github",
  antigravity: "GoogleGenerativeAI",
  hermes: "Hermes",
  openclaw: "OpenClaw",
};

/** Agents' names by kind, as the app's lists show them. */
export const AGENT_NAME: Record<string, string> = {
  claude: "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
  copilot: "Copilot",
  antigravity: "Antigravity",
  hermes: "Hermes",
  openclaw: "OpenClaw",
};
export const agentName = (kind?: string) => (kind ? (AGENT_NAME[kind] ?? kind) : "");

export function AgentIcon({ kind, className }: { kind: string; className?: string }) {
  // Langflow's brand icons differ in their own width; a fixed box keeps the rows' text aligned.
  return (
    <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden", className)}>
      <ForwardedIconComponent name={AGENT_ICON[kind] ?? "Bot"} className="h-full w-full" />
    </span>
  );
}
