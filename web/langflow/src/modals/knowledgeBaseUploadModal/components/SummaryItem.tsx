import ForwardedIconComponent from "@/components/common/genericIconComponent";

export function SummaryItem({
  icon,
  label,
  value,
}: {
  icon: string;
  label: string;
  value: string | number;
}) {
  return (
    // withhuman: a long value (a Windows path) keeps its distance from the label and is cut short
    // within the card, whole on hover (#141).
    <div className="flex items-center justify-between gap-4 py-1.5">
      <div className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
        <ForwardedIconComponent name={icon} className="h-4 w-4" />
        <span>{label}</span>
      </div>
      <span className="min-w-0 truncate text-sm font-medium" title={String(value)}>
        {value}
      </span>
    </div>
  );
}
