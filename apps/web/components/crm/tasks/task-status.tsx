import type { CrmTaskPriority, CrmTaskStatus } from "@systemcraft/shared";
import { cn } from "@/lib/utils";

export const taskStatusLabels = (
  t: (key: string) => string,
): Record<CrmTaskStatus, string> => ({
  done: t("done"),
  overdue: t("overdue"),
  due_today: t("dueToday"),
  upcoming: t("upcoming"),
  no_due_date: t("noDueDate"),
});

export const taskPriorityLabels = (
  t: (key: string) => string,
): Record<CrmTaskPriority, string> => ({
  none: t("priorityNone"),
  low: t("priorityLow"),
  medium: t("priorityMedium"),
  high: t("priorityHigh"),
  urgent: t("priorityUrgent"),
});

const TASK_DOT_CLASS: Record<CrmTaskStatus, string> = {
  done: "bg-muted-foreground/30",
  overdue: "bg-red-500",
  due_today: "bg-orange-500",
  upcoming: "bg-foreground",
  no_due_date: "bg-muted-foreground/40",
};

/** The task's server-computed status as a colored dot. */
export function TaskStatusDot({
  status,
  className,
}: {
  status: CrmTaskStatus;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2 shrink-0 rounded-full",
        TASK_DOT_CLASS[status],
        className,
      )}
    />
  );
}

/** Fixed locale and zone so server and client render the same due string. */
const dueFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function formatTaskDue(iso: string): string {
  return dueFormat.format(new Date(iso));
}

/** An ISO datetime as a `datetime-local` input value, in the viewer's zone. */
export function isoToLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** A `datetime-local` input value as an ISO datetime with an offset. */
export function localInputToIso(value: string): string {
  return new Date(value).toISOString();
}
