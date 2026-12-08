import {
  CALENDAR_WIDGET_DOMAINS_MAX,
  allowedDomainSchema,
} from "@systemcraft/shared";

export type AddDomainResult =
  | { ok: true; domain: string; domains: string[] }
  | { ok: false; reason: "empty" | "invalid" | "limit" }
  | { ok: false; reason: "duplicate"; domain: string };

/** Normalizes a pasted URL or hostname and appends it, or says why it can't be added. */
export function addAllowedDomain(
  current: readonly string[],
  input: string,
): AddDomainResult {
  if (!input.trim()) return { ok: false, reason: "empty" };
  const parsed = allowedDomainSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const domain = parsed.data;
  if (current.includes(domain))
    return { ok: false, reason: "duplicate", domain };
  if (current.length >= CALENDAR_WIDGET_DOMAINS_MAX) {
    return { ok: false, reason: "limit" };
  }
  return { ok: true, domain, domains: [...current, domain] };
}

export function removeAllowedDomain(
  current: readonly string[],
  domain: string,
): string[] {
  return current.filter((item) => item !== domain);
}
