/**
 * Countdown helpers shared by the builder canvas. The published page ticks with
 * an inline script in `snapshot.ts` that produces the same `Nd HHh MMm SSs`
 * text, so the canvas preview reads exactly like the live page.
 */

export const COUNTDOWN_TEMPLATES = ["minimalist", "simple", "progress", "ring"] as const;
export type CountdownTemplate = (typeof COUNTDOWN_TEMPLATES)[number];

/** Unknown templates publish as `minimalist`. */
export function normalizeCountdownTemplate(value: string): CountdownTemplate {
  return (COUNTDOWN_TEMPLATES as readonly string[]).includes(value)
    ? (value as CountdownTemplate)
    : "minimalist";
}

/** Milliseconds left until `endsAt`, never negative; 0 for an unparsable date. */
export function countdownRemaining(endsAt: string, now: number): number {
  const end = new Date(endsAt).getTime();
  return Number.isFinite(end) ? Math.max(0, end - now) : 0;
}

/** `3d 12h 45m 10s`: days unpadded, the rest two digits, as the publisher prints it. */
export function formatCountdown(remainingMs: number): string {
  let seconds = Math.floor(Math.max(0, remainingMs) / 1000);
  const days = Math.floor(seconds / 86400);
  seconds -= days * 86400;
  const hours = Math.floor(seconds / 3600);
  seconds -= hours * 3600;
  const minutes = Math.floor(seconds / 60);
  seconds -= minutes * 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
}
