"use client";

import { useTranslations } from "next-intl";
import {
  ArrowLeftRightIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "@systemcraft/design-system/components";
import type { CrmAuditAction, CrmAuditEvent } from "@systemcraft/shared";
import { relativeTime } from "@/features/inbox";
import { formatDate } from "@/features/crm/shared";

const DAY_MS = 24 * 60 * 60 * 1000;

const ACTION_ICONS: Record<CrmAuditAction, typeof PlusIcon> = {
  created: PlusIcon,
  edited: PencilIcon,
  deleted: Trash2Icon,
  merged: ArrowLeftRightIcon,
  restored: RotateCcwIcon,
};

const ENTITY_TYPE_LABELS = (
  t: (key: string) => string,
): Record<CrmAuditEvent["entityType"], string> => ({
  contact: t("contact"),
  company: t("company"),
  opportunity: t("opportunity"),
  task: t("task"),
  note: t("note"),
});

type DayGroup = { key: string; label: string; events: CrmAuditEvent[] };

/** Groups newest-first events by their UTC calendar day, Today and Yesterday first. */
function groupByDay(
  events: readonly CrmAuditEvent[],
  now: number,
  t: (key: string) => string,
): DayGroup[] {
  const today = new Date(now).toISOString().slice(0, 10);
  const yesterday = new Date(now - DAY_MS).toISOString().slice(0, 10);
  const groups: DayGroup[] = [];
  for (const event of events) {
    const key = event.createdAt.slice(0, 10);
    const label =
      key === today
        ? t("today")
        : key === yesterday
          ? t("yesterday")
          : formatDate(event.createdAt);
    const last = groups.at(-1);
    if (last && last.key === key) {
      last.events.push(event);
    } else {
      groups.push({ key, label, events: [event] });
    }
  }
  return groups;
}

/**
 * The audit log's event list: one row per event, grouped by day. Purely
 * presentational — the drawer and any embedded list hand in the events they
 * already filtered (the contract has no per-entity query input).
 */
export function AuditEventList({
  events,
}: {
  events: readonly CrmAuditEvent[];
}) {
  const t = useTranslations("crm");
  const [now] = useState(() => Date.now());
  const groups = groupByDay(events, now, t);

  return (
    <div className="flex flex-col">
      {groups.map((group) => (
        <section key={group.key} aria-label={group.label}>
          <h3 className="px-4 pt-4 pb-1.5 text-xs font-medium text-muted-foreground">
            {group.label}
          </h3>
          <ul className="divide-y">
            {group.events.map((event) => {
              const Icon = ACTION_ICONS[event.action];
              return (
                <li
                  key={event.id}
                  className="flex gap-3 px-4 py-3 transition-colors duration-150 hover:bg-muted/50"
                >
                  <span
                    aria-hidden
                    className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"
                  >
                    <Icon className="size-3.5" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <Badge variant="outline">
                        {ENTITY_TYPE_LABELS(t)[event.entityType]}
                      </Badge>
                      <span className="truncate text-sm font-medium">
                        {event.entityLabel}
                      </span>
                    </div>
                    {event.summary ? (
                      <p className="truncate text-xs text-muted-foreground">
                        {event.summary}
                      </p>
                    ) : null}
                    <p className="text-xs text-muted-foreground">
                      {event.actorName ?? t("system")} ·{" "}
                      {relativeTime(event.createdAt, now)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
