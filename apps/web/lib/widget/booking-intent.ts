/**
 * The server-side booking-intent check for the widget (PRD: booking is
 * agent-on-request, so a visitor message that asks about booking gets the
 * appointment card offered after the agent's reply).
 *
 * Conservative keyword heuristic, on purpose: it runs on the visitor's own
 * message text only, never touches the classify/answer pipeline, and its
 * only effect is a `booking.offered` event — so precision beats recall.
 * Require a booking action or an availability question, not a bare keyword.
 */
const BOOKING_INTENT_PATTERNS: readonly RegExp[] = [
  /\b(?:book|schedule|set up|arrange)\s+(?:(?:me|us)\s+)?(?:an?\s+|the\s+)?(?:appointment|call|meeting|consultation|demo|slot)\b/i,
  /\b(?:do you (?:have|offer)|are there)\s+(?:any\s+)?(?:available\s+)?(?:appointments|bookings|slots|consultations)\b/i,
  /\b(?:can we|could we|let['’]s|i['’]d like to)\s+meet\b(?!\s+you\b)/i,
];

/** Whether the visitor's message reads as a request to book an appointment. */
export function looksLikeBookingRequest(body: string): boolean {
  return BOOKING_INTENT_PATTERNS.some((pattern) => pattern.test(body));
}
