// The header's path for an open session: its folder, the agent's mark and, after the name, how
// many calls were stopped (차단) or held (확인). In place of Langflow's project / swatch icon.

import { L } from "../i18n/lang";
import { Badge } from "@/components/ui/badge";
import { useCustomNavigate } from "@/customization/hooks/use-custom-navigate";
import { type ShellSession, useWithHuman } from "../bridge";
import { AgentIcon } from "./agent-icon";

const folderLabel = (s: ShellSession) => s.place ?? s.folder?.split("/").filter(Boolean).pop() ?? "";

export function useCrumbSession(id: string | undefined): ShellSession | undefined {
  const { record } = useWithHuman();
  return id ? record?.shell?.sessions?.find((s) => s.id === id) : undefined;
}

/** Before the name: the folder (to the list) and the agent's mark. */
export function CrumbLead({ s }: { s: ShellSession }) {
  const navigate = useCustomNavigate();
  const folder = folderLabel(s);
  return (
    <span className="flex shrink-0 items-center gap-2 text-sm">
      {folder && (
        <>
          <button type="button" onClick={() => navigate("/all")} className="max-w-48 truncate rounded-md px-1 py-0.5 text-muted-foreground hover:text-primary">
            {folder}
          </button>
          <span className="select-none text-muted-foreground/50">/</span>
        </>
      )}
      {s.agent && <AgentIcon kind={s.agent} className="h-4 w-4" />}
    </span>
  );
}

/** After the name: 차단 N, 확인 N. */
export function CrumbTail({ s }: { s: ShellSession }) {
  if (!s.denied && !s.review) return null;
  return (
    <span className="ml-2 flex shrink-0 items-center gap-1">
      {s.denied > 0 && (
        <Badge variant="errorStatic" size="tag" className="tabular-nums">
          {L("차단", "Blocked")} {s.denied}
        </Badge>
      )}
      {s.review > 0 && (
        <Badge variant="secondaryStatic" size="tag" className="bg-accent-amber tabular-nums text-accent-amber-foreground">
          {L("확인", "Asked")} {s.review}
        </Badge>
      )}
    </span>
  );
}
