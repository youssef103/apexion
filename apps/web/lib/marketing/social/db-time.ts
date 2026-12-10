import { Temporal } from "temporal-polyfill";

/**
 * Reads a Postgres `timestamptz::text` value such as `2026-12-09 10:00:00+00`
 * or `2026-12-09 10:00:00.123456+05:30` as an exact instant.
 */
export function parseDbTimestamp(text: string): Temporal.Instant {
  const iso = text
    .trim()
    .replace(" ", "T")
    .replace(/([+-]\d{2})$/, "$1:00");
  return Temporal.Instant.from(iso);
}
