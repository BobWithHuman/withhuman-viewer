// Codex runs its hooks only once they are trusted in it, and again after they change: the app
// trusts them when it installs them (src/codex.rs) and says here what Codex makes of them, with
// 신뢰 to trust them again. `trust` is null for another agent's, and while Codex is asked.

import { L } from "../i18n/lang";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type Install, send } from "../bridge";

/** Installed but not run by Codex: not trusted, changed since, or no Codex that answered. */
export const stalled = (i: Install) => i.trust === "needed" || i.trust === "unknown";

/** In a folder Codex has not trusted yet: it asks when the folder is opened in it. */
export const waiting = (i: Install) => i.trust === "folder";

export function TrustChip({ i }: { i: Install }) {
  if (stalled(i)) {
    return (
      <Badge variant="errorStatic" size="tag">
        {i.trust === "needed" ? L("신뢰 필요", "Trust needed") : L("신뢰 확인 안 됨", "Trust unchecked")}
      </Badge>
    );
  }
  if (waiting(i)) {
    return (
      <Badge variant="secondaryStatic" size="tag">
        {L("폴더 신뢰 대기", "Folder trust pending")}
      </Badge>
    );
  }
  return null;
}

export function TrustButton({ i, busy, size = "md" }: { i: Install; busy: string | null; size?: "md" | "xs" }) {
  if (!stalled(i)) return null;
  return (
    <Button variant="outline" size={size} disabled={!!busy} loading={busy === i.file} onClick={() => send({ page: "hooks", do: "trust", file: i.file })}>
      {L("신뢰", "Trust")}
    </Button>
  );
}
