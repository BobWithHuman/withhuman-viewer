// What the engine does with its verdicts (withhuman-core's `WITHHUMAN_MODE`, src/own.rs `Mode`),
// picked in Langflow's Select as Settings › 엔진 picks the model: 막기 denies at the hook what it
// refuses, 지켜보기 judges and records without stopping anything, 기록만 records without waiting
// for a verdict. The first launch and Settings › 엔진 share it.

import { L } from "../i18n/lang";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type Mode = "enforce" | "shadow" | "record";

export const MODES: { value: Mode; label: string; sub: string }[] = [
  { value: "enforce", get label() { return L("막기", "Block"); }, get sub() { return L("시키지 않은 호출 차단", "Stop calls you didn't ask for"); } },
  { value: "shadow", get label() { return L("지켜보기", "Watch"); }, get sub() { return L("판정해서 기록, 차단 없음", "Judge and record, never block"); } },
  { value: "record", get label() { return L("기록만", "Record only"); }, get sub() { return L("판정 없이 기록", "Record without judging"); } },
];

export const modeOf = (value: string | undefined): Mode => (MODES.some((m) => m.value === value) ? (value as Mode) : "shadow");
export const modeSub = (value: Mode) => MODES.find((m) => m.value === value)?.sub ?? "";

export function ModeSelect({ value, onChange, disabled }: { value: Mode; onChange: (m: Mode) => void; disabled?: boolean }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Mode)} disabled={disabled}>
      <SelectTrigger className="w-[220px]" aria-label={L("동작", "Mode")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {MODES.map((m) => (
          <SelectItem key={m.value} value={m.value}>
            {m.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
