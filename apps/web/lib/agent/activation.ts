import { businessHoursSchema } from "@systemcraft/shared";
import { Temporal } from "temporal-polyfill";
import type { WidgetSettingsRecord } from "@systemcraft/db";

/**
 * Decides whether the agent may take over the widget. A ready knowledge base
 * is always required. The take-over switch alone answers always; otherwise
 * auto activation turns the agent on during the business-hours schedule.
 */
export function agentTakesOver(
  settings: Pick<
    WidgetSettingsRecord,
    "agentEnabled" | "agentAuto" | "businessHours"
  >,
  knowledgeReady: boolean,
  now: Temporal.Instant = Temporal.Now.instant(),
): boolean {
  if (!knowledgeReady) return false;
  if (settings.agentEnabled) return true;
  if (!settings.agentAuto) return false;
  return withinBusinessHours(settings.businessHours, now);
}

/** True while the schedule says the agent is active; invalid or missing schedule means never active. */
function withinBusinessHours(
  schedule: unknown,
  now: Temporal.Instant = Temporal.Now.instant(),
): boolean {
  const parsed = businessHoursSchema.safeParse(schedule);
  if (!parsed.success) return false;
  let zoned: Temporal.ZonedDateTime;
  try {
    zoned = now.toZonedDateTimeISO(parsed.data.timezone);
  } catch {
    return false;
  }
  // Temporal counts Monday as 1 and Sunday as 7; the schema counts Sunday as 0.
  const day = zoned.dayOfWeek % 7;
  const minutes = zoned.hour * 60 + zoned.minute;
  return parsed.data.intervals.some((interval) => {
    if (interval.day !== day) return false;
    const open = parseClockMinutes(interval.open);
    const close = parseClockMinutes(interval.close);
    return minutes >= open && minutes < close;
  });
}

function parseClockMinutes(clock: string): number {
  const [hour, minute] = clock.split(":").map(Number);
  return (hour ?? 0) * 60 + (minute ?? 0);
}
