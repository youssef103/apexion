import { lookup as dnsLookup } from "node:dns";
import type { IncomingHttpHeaders } from "node:http";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { Transform } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

/**
 * Fetch policy for link sources: GET a single http(s) address and return its
 * bytes. Every hop's DNS answers are validated and the chosen public address
 * is pinned through the request's `lookup` callback, so the connection can
 * only reach the address we checked while hostname, SNI and certificate
 * checks stay intact. Redirects are followed manually with the same checks
 * per hop (at most five, never from https down to http), responses are
 * streamed and decompressed under a byte cap, and no cookies or credentials
 * are ever sent. Errors are readable and never contain the URL.
 */

export type FetchUrlErrorCode =
  | "invalid_url"
  | "unsupported_protocol"
  | "credentials"
  | "blocked_address"
  | "dns_failure"
  | "timeout"
  | "too_many_redirects"
  | "insecure_redirect"
  | "redirect_without_location"
  | "too_large"
  | "bad_status"
  | "network";

export class FetchUrlError extends Error {
  readonly code: FetchUrlErrorCode;

  constructor(code: FetchUrlErrorCode, message: string) {
    super(message);
    this.name = "FetchUrlError";
    this.code = code;
  }
}

const MAX_REDIRECTS = 5;
const DEFAULT_TIMEOUT_MS = 20_000;

function header(
  headers: IncomingHttpHeaders,
  name: string,
): string | undefined {
  const value = headers[name];
  if (Array.isArray(value)) return value[0];
  return value;
}

/** `url` when it's a supported, credential-free http(s) address. */
function validateUrl(url: URL): URL {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new FetchUrlError(
      "unsupported_protocol",
      "Use an http or https link.",
    );
  }
  if (url.username || url.password) {
    throw new FetchUrlError(
      "credentials",
      "Links that include a username or password aren't supported.",
    );
  }
  if (!url.hostname) {
    throw new FetchUrlError("invalid_url", "This link couldn't be read.");
  }
  return url;
}

function parseAndValidate(urlString: string): URL {
  let url: URL;
  try {
    url = new URL(urlString);
  } catch {
    throw new FetchUrlError("invalid_url", "This link couldn't be read.");
  }
  return validateUrl(url);
}

export type FetchUrlResponse = {
  statusCode?: number;
  headers: IncomingHttpHeaders;
  destroy(error?: Error): unknown;
  on(event: "data", listener: (chunk: Uint8Array) => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  on(event: "end", listener: () => void): unknown;
  pipe(destination: {
    write(chunk: Uint8Array): unknown;
    end(): unknown;
  }): unknown;
};

export type FetchUrlRequest = {
  destroy(error?: Error): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  end?(chunk?: string): unknown;
};

export type FetchUrlAddress = { address: string; family: 4 | 6 };

export type FetchUrlDeps = {
  lookup: (
    hostname: string,
    options: { all: true; verbatim: true },
    callback: (
      error: Error | null,
      addresses?: readonly FetchUrlAddress[],
    ) => void,
  ) => void;
  request: (
    protocol: "https:" | "http:",
    options: {
      hostname: string;
      port?: string;
      path: string;
      method: NonNullable<FetchUrlOptions["method"]>;
      headers: Record<string, string>;
      lookup: (
        hostname: string,
        options: unknown,
        callback: (
          error: Error | null,
          address:
            string | readonly { address: string; family: number }[] | undefined,
          family?: number,
        ) => void,
      ) => void;
    },
    callback: (response: FetchUrlResponse) => void,
  ) => FetchUrlRequest;
};

const defaultDeps: FetchUrlDeps = {
  lookup: (hostname, options, callback) => {
    dnsLookup(
      hostname,
      options,
      (error: NodeJS.ErrnoException | null, addresses) => {
        if (error) {
          callback(error);
          return;
        }
        callback(
          null,
          (addresses ?? []).map((address) => ({
            address: address.address,
            family: address.family as 4 | 6,
          })),
        );
      },
    );
  },
  request: (protocol, options, callback) => {
    // The structural types at the boundary are narrower than node's, so this
    // is cast once at the single place where node's transport is adopted.
    const on = (response: unknown): void =>
      callback(response as FetchUrlResponse);
    return protocol === "https:"
      ? (httpsRequest(
          options as unknown as Parameters<typeof httpsRequest>[0],
          on as unknown as Parameters<typeof httpsRequest>[1],
        ) as unknown as FetchUrlRequest)
      : (httpRequest(
          options as unknown as Parameters<typeof httpRequest>[0],
          on as unknown as Parameters<typeof httpRequest>[1],
        ) as unknown as FetchUrlRequest);
  },
};

export type FetchedUrl = {
  bytes: Uint8Array;
  contentType: string | null;
  status: number;
  headers: Record<string, string>;
};

export type FetchUrlOptions = {
  /** The largest accepted response, counted after decompression. */
  maxBytes: number;
  timeoutMs?: number;
  maxRedirects?: number;
  /** Outbound requests never follow redirects for non-GET methods. */
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
  body?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  allowErrorStatus?: boolean;
};

/**
 * Whether the address is routable on the public internet: for IPv4, not
 * this-network, private, CGNAT, loopback, link-local (including cloud
 * metadata), IETF protocol, documentation, benchmarking, multicast, broadcast,
 * or reserved; for IPv6, only global unicast outside every IANA
 * special-purpose block (see `isPublicIpv6`).
 */
export function assertPublicIpAddress(address: string): boolean {
  const trimmed = address.split("%")[0]?.toLowerCase() ?? "";
  if (/^[0-9.]+$/.test(trimmed)) return isPublicIPv4(trimmed);
  const groups = parseIpv6Groups(trimmed);
  return groups !== null && isPublicIpv6(groups);
}

type Ipv4Range = (first: number, second: number, third: number) => boolean;

// One predicate per reserved range, kept as a table so the policy stays
// auditable against the IANA IPv4 special-purpose registry.
const BLOCKED_IPV4_RANGES: readonly Ipv4Range[] = [
  (first) => first === 0, // 0.0.0.0/8
  (first) => first === 10, // 10.0.0.0/8
  (first, second) => first === 100 && second >= 64 && second <= 127, // 100.64.0.0/10
  (first) => first === 127, // 127.0.0.0/8
  (first, second) => first === 169 && second === 254, // 169.254.0.0/16
  (first, second) => first === 172 && second >= 16 && second <= 31, // 172.16.0.0/12
  (first, second, third) =>
    first === 192 && second === 0 && (third === 0 || third === 2), // 192.0.0.0/24, 192.0.2.0/24
  (first, second, third) => first === 192 && second === 88 && third === 99, // 192.88.99.0/24 6to4 relay
  (first, second) => first === 192 && second === 168, // 192.168.0.0/16
  (first, second) => first === 198 && (second === 18 || second === 19), // 198.18.0.0/15
  (first, second, third) => first === 198 && second === 51 && third === 100, // 198.51.100.0/24
  (first, second, third) => first === 203 && second === 0 && third === 113, // 203.0.113.0/24
  (first) => first >= 224, // 224.0.0.0/4 and 240.0.0.0/4
];

function isBlockedIpv4Bytes(bytes: readonly number[]): boolean {
  const [first = 0, second = 0, third = 0] = bytes;
  return BLOCKED_IPV4_RANGES.some((rule) => rule(first, second, third));
}

function isPublicIPv4(address: string): boolean {
  const parts = address.split(".");
  if (parts.length !== 4) return false;
  const bytes = parts.map((part) => {
    if (!/^\d{1,3}$/.test(part)) return -1;
    return Number.parseInt(part, 10);
  });
  if (bytes.some((byte) => byte < 0 || byte > 255)) return false;
  return !isBlockedIpv4Bytes(bytes);
}

/** The two 16-bit groups of a trailing dotted-quad, or `null` when malformed. */
function parseIpv4MappedGroups(token: string): number[] | null {
  const bytes = token.split(".").map((byte) => {
    if (!/^\d{1,3}$/.test(byte)) return -1;
    return Number.parseInt(byte, 10);
  });
  if (bytes.length !== 4 || bytes.some((byte) => byte < 0 || byte > 255)) {
    return null;
  }
  return [
    ((bytes[0] ?? 0) << 8) | (bytes[1] ?? 0),
    ((bytes[2] ?? 0) << 8) | (bytes[3] ?? 0),
  ];
}

function parseIpv6Part(part: string): number[] | null {
  if (!part) return [];
  const groups: number[] = [];
  const tokens = part.split(":");
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? "";
    if (token.includes(".")) {
      // A trailing dotted-quad (IPv4-mapped forms) is the last two groups.
      if (i !== tokens.length - 1) return null;
      const mapped = parseIpv4MappedGroups(token);
      if (!mapped) return null;
      groups.push(...mapped);
      continue;
    }
    if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
    groups.push(Number.parseInt(token, 16));
  }
  return groups;
}

/** Eight 16-bit groups of a canonical IPv6 address, or `null`. */
function parseIpv6Groups(address: string): number[] | null {
  const halves = address.split("::");
  if (halves.length > 2) return null;
  const [head, tail] = halves;
  const headGroups = parseIpv6Part(head ?? "");
  const tailGroups = parseIpv6Part(tail ?? "");
  if (!headGroups || !tailGroups) return null;
  const fill = 8 - headGroups.length - tailGroups.length;
  if (fill < 0) return null;
  return [
    ...headGroups,
    ...Array.from({ length: fill }, () => 0),
    ...tailGroups,
  ];
}

/**
 * Positive global-unicast policy. An address is allowed only when it sits in
 * the global unicast range `2000::/3` (RFC 4291) and outside every
 * special-purpose block of the IANA IPv6 special registry (updated
 * 2025-10-09). Everything else — unspecified, loopback, IPv4-mapped or
 * IPv4-compatible, NAT64, discard-only, IETF protocol assignments (Teredo,
 * benchmarking, AMT, AS112-v6, ORCHID, DETs), 6to4, documentation, AS112
 * service delegation, SRv6, unique-local, link-local, deprecated site-local,
 * and multicast — is refused. DNS answers are never IPv4-mapped, so embedded
 * IPv4 re-checking isn't needed: mapped and translated forms are refused
 * outright.
 */
function isPublicIpv6(groups: readonly number[]): boolean {
  const first = groups[0] ?? 0;
  if ((first & 0xe000) !== 0x2000) return false; // outside 2000::/3
  const second = groups[1] ?? 0;
  if (first === 0x2001) {
    if (second <= 0x01ff) return false; // 2001::/23 IETF protocol assignments
    if (second === 0x0db8) return false; // 2001:db8::/32 documentation
  }
  if (first === 0x2002) return false; // 2002::/16 6to4 (retired)
  if (first === 0x2620 && second === 0x004f && groups[2] === 0x8000) {
    return false; // 2620:4f:8000::/48 AS112 service delegation
  }
  if (first === 0x3fff && (second & 0xfff0) === 0) {
    return false; // 3fff::/20 documentation
  }
  return true;
}

/**
 * Resolves and validates every DNS answer for one hop, under the fetch's
 * remaining time budget. A lookup that never completes fails at the deadline,
 * and a late answer can never start a request.
 */
function resolveAddress(
  url: URL,
  remainingMs: number,
  deps: FetchUrlDeps,
): Promise<FetchUrlAddress> {
  return new Promise<FetchUrlAddress>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new FetchUrlError("timeout", TIMEOUT_MESSAGE));
    }, remainingMs);
    const settle = (finish: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      finish();
    };
    deps.lookup(
      url.hostname,
      { all: true, verbatim: true },
      (error, addresses) => {
        settle(() => {
          if (error || !addresses || addresses.length === 0) {
            reject(
              new FetchUrlError(
                "dns_failure",
                "This link's address couldn't be found.",
              ),
            );
            return;
          }
          for (const address of addresses) {
            if (!assertPublicIpAddress(address.address)) {
              reject(
                new FetchUrlError(
                  "blocked_address",
                  "This link points at a private or local address, which isn't allowed.",
                ),
              );
              return;
            }
          }
          const chosen = addresses[0];
          if (!chosen) {
            reject(
              new FetchUrlError(
                "dns_failure",
                "This link's address couldn't be found.",
              ),
            );
            return;
          }
          resolve(chosen);
        });
      },
    );
  });
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const TOO_LARGE_MESSAGE = "This response is too large.";
const TIMEOUT_MESSAGE = "This link took too long to respond.";
const NETWORK_MESSAGE = "This link couldn't be reached. Try again.";

function badStatusMessage(status: number): string {
  if (status === 404) {
    return "This link's page or file couldn't be found (404).";
  }
  if (status === 401 || status === 403) {
    return "This link requires a login, which isn't supported.";
  }
  if (status >= 500) {
    return "The link's server responded with an error. Try again later.";
  }
  return "This link responded with an error.";
}

function contentDecoder(encoding: string): Transform | null {
  switch (encoding) {
    case "gzip":
    case "x-gzip":
      return createGunzip();
    case "deflate":
      return createInflate();
    case "br":
      return createBrotliDecompress();
    default:
      return null;
  }
}

function readBody(
  response: FetchUrlResponse,
  clearTimer: () => void,
  maxBytes: number,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const declared = Number.parseInt(
      header(response.headers, "content-length") ?? "",
      10,
    );
    if (Number.isFinite(declared) && declared > maxBytes) {
      clearTimer();
      response.destroy();
      reject(new FetchUrlError("too_large", TOO_LARGE_MESSAGE));
      return;
    }
    const encoding = (header(response.headers, "content-encoding") ?? "")
      .split(",")[0]
      ?.trim()
      .toLowerCase();
    const decoder = contentDecoder(encoding ?? "");
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const fail = (error: FetchUrlError): void => {
      if (settled) return;
      settled = true;
      clearTimer();
      response.destroy();
      decoder?.destroy();
      reject(error);
    };
    const done = (): void => {
      if (settled) return;
      settled = true;
      clearTimer();
      resolve(Buffer.concat(chunks));
    };
    const collect = (chunk: Uint8Array): void => {
      total += chunk.byteLength;
      if (total > maxBytes) {
        fail(new FetchUrlError("too_large", TOO_LARGE_MESSAGE));
        return;
      }
      chunks.push(Buffer.from(chunk));
    };
    response.on("error", (error: Error) => {
      if (error instanceof FetchUrlError) {
        fail(error);
        return;
      }
      fail(new FetchUrlError("network", NETWORK_MESSAGE));
    });
    if (decoder) {
      decoder.on("data", collect);
      decoder.on("end", done);
      decoder.on("error", () =>
        fail(new FetchUrlError("network", NETWORK_MESSAGE)),
      );
      response.pipe(decoder);
    } else {
      response.on("data", collect);
      response.on("end", done);
    }
  });
}

type HopInit = {
  method: NonNullable<FetchUrlOptions["method"]>;
  body?: string;
  headers: Record<string, string>;
  signal?: AbortSignal;
  allowErrorStatus?: boolean;
};

type Hop = {
  status: number;
  contentType: string | null;
  response: FetchUrlResponse;
  body: Promise<Uint8Array>;
  clearTimer: () => void;
  headers: Record<string, string>;
};

function normalizedHeaders(
  headers: IncomingHttpHeaders,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).flatMap(([key, value]) => {
      if (value === undefined) return [];
      return [[key, Array.isArray(value) ? value.join(", ") : value]];
    }),
  );
}

async function requestHop(
  url: URL,
  protocol: "https:" | "http:",
  address: FetchUrlAddress,
  timeoutMs: number,
  maxBytes: number,
  init: HopInit,
  deps: FetchUrlDeps,
): Promise<Hop> {
  const options = {
    hostname: url.hostname,
    ...(url.port ? { port: url.port } : {}),
    path: `${url.pathname}${url.search}`,
    method: init.method,
    headers: {
      Accept:
        "text/html, application/pdf, text/markdown, text/plain, application/vnd.openxmlformats-officedocument.wordprocessingml.document, */*;q=0.5",
      "Accept-Encoding": "gzip, deflate, br",
      "User-Agent": "systemcraft-knowledge-ingest/1.0",
      ...init.headers,
    },
    ...(init.signal ? { signal: init.signal } : {}),
    lookup: (
      _hostname: string,
      options: unknown,
      callback: (
        error: Error | null,
        address: string | readonly { address: string; family: number }[],
        family?: number,
      ) => void,
    ): void => {
      // Node 24 asks for all addresses and wants the array form; the single
      // address is still the one we validated and pinned.
      if ((options as { all?: boolean } | null)?.all === true) {
        callback(null, [{ address: address.address, family: address.family }]);
        return;
      }
      callback(null, address.address, address.family);
    },
  };
  return new Promise<Hop>((resolve, reject) => {
    let response: FetchUrlResponse | undefined;
    let request: FetchUrlRequest | undefined;
    const timeoutError = new FetchUrlError("timeout", TIMEOUT_MESSAGE);
    const timer = setTimeout(() => {
      response?.destroy(timeoutError);
      request?.destroy(timeoutError);
      reject(timeoutError);
    }, timeoutMs);
    const clearTimer = (): void => clearTimeout(timer);
    const fail = (error: FetchUrlError): void => {
      clearTimer();
      reject(error);
    };
    try {
      request = deps.request(protocol, options, (res) => {
        response = res;
        const status = res.statusCode ?? 0;
         if (
           REDIRECT_STATUSES.has(status) ||
           (status < 200 || status >= 300) && !init.allowErrorStatus
         ) {
          resolve({
            status,
            contentType: header(res.headers, "content-type") ?? null,
            response: res,
            body: Promise.resolve(new Uint8Array()),
            clearTimer,
            headers: normalizedHeaders(res.headers),
          });
          return;
        }
        resolve({
          status,
          contentType: header(res.headers, "content-type") ?? null,
          response: res,
          body: readBody(res, clearTimer, maxBytes),
          clearTimer,
          headers: normalizedHeaders(res.headers),
        });
      });
    } catch {
      fail(new FetchUrlError("network", NETWORK_MESSAGE));
      return;
    }
    request.on("error", () =>
      fail(new FetchUrlError("network", NETWORK_MESSAGE)),
    );
    request?.end?.(init.body);
  });
}

/** Validates one redirect hop; the caller owns destroying the redirect response. */
function nextRedirectTarget(current: URL, hop: Hop): URL {
  const location = header(hop.response.headers, "location");
  if (!location) {
    throw new FetchUrlError(
      "redirect_without_location",
      "This link redirects to an invalid address.",
    );
  }
  let candidate: URL;
  try {
    candidate = new URL(location, current);
  } catch {
    throw new FetchUrlError(
      "redirect_without_location",
      "This link redirects to an invalid address.",
    );
  }
  // Full per-hop validation: protocol, credentials, and below the IP.
  const next = validateUrl(candidate);
  if (current.protocol === "https:" && next.protocol === "http:") {
    throw new FetchUrlError(
      "insecure_redirect",
      "This link redirects to an insecure address, which isn't allowed.",
    );
  }
  return next;
}

/** Milliseconds left in the shared deadline, or a timeout error at the wire. */
function remainingBudget(deadline: number): number {
  const remaining = deadline - Date.now();
  if (remaining <= 0) {
    throw new FetchUrlError("timeout", TIMEOUT_MESSAGE);
  }
  return remaining;
}

/** Resolves and cleans up one redirect hop, then returns the validated target. */
function followRedirect(
  current: URL,
  hop: Hop,
  redirects: number,
  maxRedirects: number,
): URL {
  let next: URL;
  try {
    next = nextRedirectTarget(current, hop);
    if (redirects > maxRedirects) {
      throw new FetchUrlError(
        "too_many_redirects",
        "This link redirects too many times.",
      );
    }
  } catch (error) {
    hop.clearTimer();
    hop.response.destroy();
    throw error;
  }
  hop.clearTimer();
  hop.response.destroy();
  return next;
}

/**
 * Fetches the one address a link source points at, applying the fetch policy
 * of this module. Throws `FetchUrlError` with a readable message.
 */
export async function fetchUrl(
  urlString: string,
  options: FetchUrlOptions,
  deps: FetchUrlDeps = defaultDeps,
): Promise<FetchedUrl> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRedirects =
    options.maxRedirects ??
    (options.method && options.method !== "GET" ? 0 : MAX_REDIRECTS);
  const deadline = Date.now() + timeoutMs;
  let current = parseAndValidate(urlString);
  let redirects = 0;
  for (;;) {
    const address = await resolveAddress(
      current,
      remainingBudget(deadline),
      deps,
    );
    // DNS time counts against the same overall deadline: the request gets
    // only what's left, so a stalled request fails at the deadline instead
    // of receiving a fresh per-hop budget.
    const hop = await requestHop(
      current,
      current.protocol === "https:" ? "https:" : "http:",
      address,
      remainingBudget(deadline),
      options.maxBytes,
      {
        method: options.method ?? "GET",
        ...(options.body !== undefined ? { body: options.body } : {}),
        headers: options.headers ?? {},
        ...(options.signal ? { signal: options.signal } : {}),
        ...(options.allowErrorStatus ? { allowErrorStatus: true } : {}),
      },
      deps,
    );
    if (REDIRECT_STATUSES.has(hop.status)) {
      current = followRedirect(current, hop, ++redirects, maxRedirects);
      continue;
    }
    if (hop.status < 200 || hop.status >= 300) {
      if (options.allowErrorStatus) {
        const bytes = await hop.body;
        hop.clearTimer();
        return {
          bytes,
          contentType: hop.contentType,
          status: hop.status,
          headers: hop.headers,
        };
      }
      hop.clearTimer();
      hop.response.destroy();
      throw new FetchUrlError("bad_status", badStatusMessage(hop.status));
    }
    const bytes = await hop.body;
    return {
      bytes,
      contentType: hop.contentType,
      status: hop.status,
      headers: hop.headers,
    };
  }
}
