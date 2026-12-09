import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isBlockedIp } from "@/lib/media/import-url";

/** Owner-facing reason a mail server can't be used; becomes MAILBOX_CONNECTION_FAILED. */
export type MailboxConnectReason =
  | "login"
  | "unreachable"
  | "blocked_host"
  | "tls"
  | "address_taken"
  | "provider";

export class MailboxConnectError extends Error {
  readonly reason: MailboxConnectReason;

  constructor(reason: MailboxConnectReason, message: string) {
    super(message);
    this.name = "MailboxConnectError";
    this.reason = reason;
  }
}

const HOSTNAME =
  /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export type ResolveHost = (hostname: string) => Promise<string[]>;

const systemResolve: ResolveHost = async (hostname) =>
  (await dnsLookup(hostname, { all: true, verbatim: true })).map(
    (entry) => entry.address,
  );

export type MailHostTarget = {
  /** The preferred address; the same as `addresses[0]`. */
  address: string;
  /**
   * Every address worth trying, in order: the first IPv4 answer, then the
   * first IPv6 one. Many runtimes (serverless hosts, some home networks)
   * have no IPv6 route, so a host that lists IPv6 first must not fail there.
   */
  addresses: string[];
  servername: string;
};

/**
 * Resolves an owner-supplied mail server once and refuses private, loopback,
 * link-local and metadata addresses. The caller connects to the returned
 * address (with the hostname kept for TLS), so a DNS answer that changes
 * between this check and the connection can't redirect it (rebinding).
 */
export async function resolveMailHost(
  host: string,
  resolve: ResolveHost = systemResolve,
): Promise<MailHostTarget> {
  const hostname = host.trim().toLowerCase().replace(/\.$/, "");
  if (isIP(hostname) !== 0) {
    if (isBlockedIp(hostname)) {
      throw new MailboxConnectError(
        "blocked_host",
        "That server address isn't allowed.",
      );
    }
    // A bare IP can't present a matching certificate name; TLS still verifies.
    return { address: hostname, addresses: [hostname], servername: hostname };
  }
  if (!HOSTNAME.test(hostname)) {
    throw new MailboxConnectError("unreachable", "Enter a valid server name.");
  }
  let answers: string[];
  try {
    answers = await resolve(hostname);
  } catch {
    throw new MailboxConnectError(
      "unreachable",
      "That mail server couldn't be found.",
    );
  }
  if (answers.length === 0) {
    throw new MailboxConnectError(
      "unreachable",
      "That mail server couldn't be found.",
    );
  }
  // One private record is enough to make a rebinding attack possible.
  if (answers.some((address) => isBlockedIp(address))) {
    throw new MailboxConnectError(
      "blocked_host",
      "That server address isn't allowed.",
    );
  }
  const ipv4 = answers.find((address) => isIP(address) === 4);
  const ipv6 = answers.find((address) => isIP(address) === 6);
  const addresses = [ipv4, ipv6].filter(
    (address): address is string => address !== undefined,
  );
  if (addresses.length === 0) {
    throw new MailboxConnectError(
      "unreachable",
      "That mail server couldn't be found.",
    );
  }
  return { address: addresses[0]!, addresses, servername: hostname };
}

const UNREACHABLE_CODES = new Set([
  "ECONNREFUSED",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "EADDRNOTAVAIL",
  "EAFNOSUPPORT",
]);

/**
 * True when a connection to one address failed before anything was sent
 * (refused, no route, or the connect itself timed out), so the next address
 * of the same host is worth trying. Never true after the server answered.
 */
export function isConnectFailure(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const originalCode =
    "originalCode" in error ? String(error.originalCode) : "";
  if (UNREACHABLE_CODES.has(code) || UNREACHABLE_CODES.has(originalCode))
    return true;
  // imapflow: the shared connect deadline expired.
  if (code === "CONNECT_TIMEOUT") return true;
  // nodemailer: every timeout is ETIMEDOUT; timeoutType says it was the connect.
  return (
    code === "ETIMEDOUT" &&
    "timeoutType" in error &&
    error.timeoutType === "CONNECT_TIMEOUT"
  );
}

/**
 * A log-safe summary of a mail library error: its codes and the start of its
 * message. Never the error object, which can hold connection options.
 */
export function describeMailError(error: unknown): string {
  if (!error || typeof error !== "object") return String(error).slice(0, 200);
  const parts: string[] = [];
  for (const key of [
    "code",
    "originalCode",
    "responseCode",
    "timeoutType",
    "command",
  ]) {
    if (key in error) {
      const value = (error as Record<string, unknown>)[key];
      if (typeof value === "string" || typeof value === "number")
        parts.push(`${key}=${value}`);
    }
  }
  const message = error instanceof Error ? error.message : "";
  return `${parts.join(" ")} ${message.replace(/\s+/g, " ").slice(0, 200)}`.trim();
}

/** Only the standard mail ports, so the feature can't be used to probe other services. */
export const ALLOWED_IMAP_PORTS = new Set([993, 143]);
export const ALLOWED_SMTP_PORTS = new Set([465, 587, 25, 2525]);

export function assertMailPort(kind: "imap" | "smtp", port: number): void {
  const allowed = kind === "imap" ? ALLOWED_IMAP_PORTS : ALLOWED_SMTP_PORTS;
  if (!allowed.has(port)) {
    throw new MailboxConnectError(
      "blocked_host",
      kind === "imap"
        ? "Use port 993 (TLS) or 143 (STARTTLS) for IMAP."
        : "Use port 465 (TLS), 587 or 2525 (STARTTLS), or 25 for SMTP.",
    );
  }
}
