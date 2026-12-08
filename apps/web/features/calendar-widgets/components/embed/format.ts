/** "Monday, December 7, 2026 · 14:00 – 14:30" in the visitor's own time zone. */
export function formatAppointmentRange(
  locale: string,
  start: string,
  durationOrEnd: number | string,
): string {
  const startDate = new Date(start);
  const endDate =
    typeof durationOrEnd === "number"
      ? new Date(startDate.getTime() + durationOrEnd * 60_000)
      : new Date(durationOrEnd);
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "full" }).format(
    startDate,
  );
  const clock = new Intl.DateTimeFormat(locale, { timeStyle: "short" });
  return `${day} · ${clock.format(startDate)} – ${clock.format(endDate)}`;
}
