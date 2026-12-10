import { Temporal } from "temporal-polyfill";

export type QueueSlot = { weekday: number; minuteOfDay: number };

/**
 * Next free weekly slot after `now`, in the workspace timezone. `taken` are
 * ISO instants already scheduled for the same account so two queued posts
 * never land on the same slot. `weekday` is 0 (Sunday) .. 6.
 */
export function nextQueueSlot(
  slots: readonly QueueSlot[],
  taken: readonly string[],
  now: Temporal.Instant,
  timeZone: string,
  horizonDays = 28,
): Temporal.Instant | null {
  if (slots.length === 0) return null;
  const takenMs = new Set(taken.map((t) => Temporal.Instant.from(t).epochMilliseconds));
  const start = now.toZonedDateTimeISO(timeZone).startOfDay();
  const candidates: Temporal.Instant[] = [];
  for (let d = 0; d <= horizonDays; d++) {
    const day = start.add({ days: d });
    const weekday = day.dayOfWeek % 7;
    for (const slot of slots) {
      if (slot.weekday !== weekday) continue;
      const at = day
        .with({ hour: Math.floor(slot.minuteOfDay / 60), minute: slot.minuteOfDay % 60 })
        .toInstant();
      if (Temporal.Instant.compare(at, now) > 0 && !takenMs.has(at.epochMilliseconds)) {
        candidates.push(at);
      }
    }
  }
  candidates.sort(Temporal.Instant.compare);
  return candidates[0] ?? null;
}
