/** Visitor-facing booking emails: the words and the calendar file, with no I/O. */

export type BookingEmailKind =
  "confirmation" | "cancellation" | "reschedule" | "reminder";

export type BookingEmailFacts = {
  appointmentId: string;
  businessName: string;
  visitorName: string;
  typeTitle: string;
  startAt: string;
  endAt: string;
  timeZone: string;
  meetLink: string | null;
  location: string | null;
  /** The visitor's self-service link; absent on a cancellation. */
  manageUrl: string | null;
};

function formatWhen(facts: BookingEmailFacts): string {
  const start = new Date(facts.startAt);
  const end = new Date(facts.endAt);
  let zone = facts.timeZone;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
  } catch {
    zone = "UTC";
  }
  const day = new Intl.DateTimeFormat("en", {
    dateStyle: "full",
    timeZone: zone,
  }).format(start);
  const time = new Intl.DateTimeFormat("en", {
    timeStyle: "short",
    timeZone: zone,
  });
  return `${day}, ${time.format(start)} – ${time.format(end)} (${zone})`;
}

function whereLine(facts: BookingEmailFacts): string | null {
  if (facts.meetLink) return `Join: ${facts.meetLink}`;
  if (facts.location) return `Where: ${facts.location}`;
  return null;
}

const SUBJECTS: Record<BookingEmailKind, (facts: BookingEmailFacts) => string> =
  {
    confirmation: (facts) =>
      `Confirmed: ${facts.typeTitle} with ${facts.businessName}`,
    reschedule: (facts) =>
      `New time: ${facts.typeTitle} with ${facts.businessName}`,
    reminder: (facts) =>
      `Reminder: ${facts.typeTitle} with ${facts.businessName}`,
    cancellation: (facts) =>
      `Cancelled: ${facts.typeTitle} with ${facts.businessName}`,
  };

const OPENERS: Record<BookingEmailKind, string> = {
  confirmation: "Your booking is confirmed.",
  reschedule: "Your booking has a new time.",
  reminder: "This is a reminder of your booking.",
  cancellation: "Your booking has been cancelled.",
};

export function bookingEmailSubject(
  kind: BookingEmailKind,
  facts: BookingEmailFacts,
): string {
  return SUBJECTS[kind](facts);
}

export function bookingEmailText(
  kind: BookingEmailKind,
  facts: BookingEmailFacts,
): string {
  const lines = [
    `Hi ${facts.visitorName},`,
    "",
    OPENERS[kind],
    "",
    facts.typeTitle,
    formatWhen(facts),
  ];
  const where = kind === "cancellation" ? null : whereLine(facts);
  if (where) lines.push(where);
  if (facts.manageUrl && kind !== "cancellation") {
    lines.push("", `Need to change or cancel? ${facts.manageUrl}`);
  }
  lines.push("", facts.businessName);
  return lines.join("\n");
}

function icsDate(iso: string): string {
  return new Date(iso)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/** RFC 5545 text escaping: backslash, semicolon, comma and newlines. */
function icsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 octets are folded with CRLF and a space. */
function fold(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  for (const char of line) {
    if (Buffer.byteLength(current + char, "utf8") > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = "";
    }
    current += char;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/**
 * A PUBLISH calendar file the visitor can add to any calendar. It's not a
 * meeting request, so it never competes with the calendar provider's invite.
 */
export function bookingIcs(
  facts: BookingEmailFacts,
  sequence: number,
  now: Date = new Date(),
): string {
  const description = [
    whereLine(facts),
    facts.manageUrl ? `Change or cancel: ${facts.manageUrl}` : null,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//systemcraft//booking//EN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${facts.appointmentId}@systemcraft`,
    `SEQUENCE:${sequence}`,
    `DTSTAMP:${icsDate(now.toISOString())}`,
    `DTSTART:${icsDate(facts.startAt)}`,
    `DTEND:${icsDate(facts.endAt)}`,
    `SUMMARY:${icsText(`${facts.typeTitle} with ${facts.businessName}`)}`,
    ...(description ? [`DESCRIPTION:${icsText(description)}`] : []),
    ...(facts.meetLink || facts.location
      ? [`LOCATION:${icsText(facts.meetLink ?? facts.location ?? "")}`]
      : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
