import { CalendarProviderIcon } from "@/components/ui/calendar-provider-icon";

export function ProviderMark({
  provider,
  className,
}: {
  provider: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-lg bg-muted ${className ?? "size-9"}`}
    >
      <CalendarProviderIcon provider={provider} />
    </span>
  );
}
