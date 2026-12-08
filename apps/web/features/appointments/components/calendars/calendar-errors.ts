/** The number of upcoming appointments that blocked a removal, or null for any other error. */
export function upcomingAppointmentCount(error: unknown): number | null {
  if (typeof error !== "object" || error === null) return null;
  const { code, data } = error as { code?: unknown; data?: unknown };
  if (code !== "CALENDAR_HAS_APPOINTMENTS") return null;
  if (typeof data !== "object" || data === null) return null;
  const { count } = data as { count?: unknown };
  return typeof count === "number" ? count : null;
}
