import "server-only";
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { Readable } from "node:stream";

export class UnsafeUrlError extends Error {
  constructor(message = "That address isn't allowed.") {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

function isPrivateV4(address: string): boolean {
  const parts = address.split(".").map(Number);
  const [a = 0, b = 0, c = 0] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

/** Expands an IPv6 literal into 8 hextets, or null when it is malformed. */
function parseV6(address: string): number[] | null {
  let text = address.toLowerCase().split("%")[0] ?? "";
  const dotted = text.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const octets = dotted[1]!.split(".").map(Number);
    if (octets.length !== 4 || octets.some((o) => !(o >= 0 && o <= 255))) {
      return null;
    }
    const hi = ((octets[0]! << 8) | octets[1]!).toString(16);
    const lo = ((octets[2]! << 8) | octets[3]!).toString(16);
    text = text.slice(0, -dotted[1]!.length) + `${hi}:${lo}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if ((halves.length === 1 && missing !== 0) || missing < 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8) return null;
  const out = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  return out.some(Number.isNaN) ? null : out;
}

function v4FromHextets(hi: number, lo: number): string {
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
}

function isPrivateV6(address: string): boolean {
  const h = parseV6(address);
  if (!h) return true;
  const firstFiveZero = h.slice(0, 5).every((x) => x === 0);
  // ::, ::1 and IPv4-compatible ::a.b.c.d (deprecated, still routable by some stacks)
  if (firstFiveZero && h[5] === 0) {
    return h[6] === 0 && h[7]! <= 1 ? true : isPrivateV4(v4FromHextets(h[6]!, h[7]!));
  }
  // IPv4-mapped ::ffff:a.b.c.d
  if (firstFiveZero && h[5] === 0xffff) {
    return isPrivateV4(v4FromHextets(h[6]!, h[7]!));
  }
  // NAT64 64:ff9b::/96 embeds an IPv4; 64:ff9b:1::/48 is local-use
  if (h[0] === 0x64 && h[1] === 0xff9b) {
    if (h.slice(2, 6).every((x) => x === 0)) {
      return isPrivateV4(v4FromHextets(h[6]!, h[7]!));
    }
    return true;
  }
  // 6to4 2002::/16 embeds an IPv4 in the next 32 bits
  if (h[0] === 0x2002) return isPrivateV4(v4FromHextets(h[1]!, h[2]!));
  // Only global unicast 2000::/3 is acceptable, minus special-purpose blocks.
  if ((h[0]! & 0xe000) !== 0x2000) return true; // incl. fc00::/7, fe80::/10, fec0::/10, ff00::/8
  if (h[0] === 0x2001 && (h[1] === 0 || h[1] === 0xdb8)) return true; // Teredo, documentation
  if (h[0] === 0x2001 && h[1]! >= 0x10 && h[1]! <= 0x2f) return true; // ORCHID
  if (h[0] === 0x3fff) return true; // documentation
  return false;
}

/** True for loopback, private, link-local, CGNAT, multicast, metadata and transition ranges. */
export function isPrivateAddress(address: string): boolean {
  const version = net.isIP(address);
  if (version === 4) return isPrivateV4(address);
  if (version === 6) return isPrivateV6(address);
  return true;
}

type Resolver = (host: string) => Promise<string[]>;

const defaultResolver: Resolver = async (host) => {
  const records = await dns.lookup(host, { all: true });
  return records.map((record) => record.address);
};

/**
 * Validates the URL and returns it with the exact addresses that passed the
 * public-range check, so the connection can be pinned to them.
 */
export async function resolvePublicUrl(
  raw: string,
  resolver: Resolver = defaultResolver,
): Promise<{ url: URL; addresses: string[] }> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("That isn't a valid address.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new UnsafeUrlError("Only http and https addresses are allowed.");
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("Addresses with credentials aren't allowed.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new UnsafeUrlError();
  }
  const addresses = net.isIP(host) ? [host] : await resolver(host);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw new UnsafeUrlError();
  }
  return { url, addresses };
}

/** Throws unless the URL is http(s) on a public address. */
export async function assertPublicUrl(
  raw: string,
  resolver: Resolver = defaultResolver,
): Promise<URL> {
  return (await resolvePublicUrl(raw, resolver)).url;
}

/**
 * Connection-pinned transport: the socket is opened to one of the addresses
 * that were validated, via a custom `lookup`, so a DNS answer that changes
 * between validation and connect (rebinding) cannot redirect the request.
 * Returns a standard Response so callers and tests share one code path.
 */
export type PinnedRequest = (
  url: URL,
  addresses: string[],
  init: { headers: Record<string, string>; signal: AbortSignal },
) => Promise<Response>;

export const pinnedRequest: PinnedRequest = (url, addresses, init) =>
  new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const lookup = (
      _host: string,
      options: { all?: boolean } | number | undefined,
      callback: (...args: unknown[]) => void,
    ) => {
      const list = addresses.map((address) => ({
        address,
        family: net.isIP(address),
      }));
      if (typeof options === "object" && options?.all) callback(null, list);
      else callback(null, list[0]!.address, list[0]!.family);
    };
    const request = client.request(
      url,
      {
        method: "GET",
        headers: { "accept-encoding": "identity", ...init.headers },
        signal: init.signal,
        lookup: lookup as never,
      },
      (incoming) => {
        const headers = new Headers();
        for (const [key, value] of Object.entries(incoming.headers)) {
          if (Array.isArray(value)) for (const v of value) headers.append(key, v);
          else if (value !== undefined) headers.set(key, value);
        }
        const status = incoming.statusCode ?? 502;
        const nullBody = status < 200 || status === 204 || status === 205 || status === 304 || (status >= 300 && status < 400);
        if (nullBody) incoming.resume();
        resolve(
          new Response(
            nullBody ? null : (Readable.toWeb(incoming) as unknown as ReadableStream),
            { status, headers },
          ),
        );
      },
    );
    request.on("error", reject);
    request.end();
  });

export type SafeFetchOptions = {
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
  headers?: Record<string, string>;
  resolver?: Resolver;
  /** Test seam: replaces the pinned network transport. */
  fetchImpl?: typeof fetch;
};

/**
 * Fetches a user-supplied URL with SSRF protection: every hop (including
 * redirects) is re-validated, the body is size-capped and the call times out.
 */
export async function safeFetchBytes(
  raw: string,
  options: SafeFetchOptions = {},
): Promise<{ bytes: Uint8Array; contentType: string; finalUrl: string }> {
  const maxBytes = options.maxBytes ?? 5_000_000;
  const maxRedirects = options.maxRedirects ?? 3;
  let current = raw;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const { url, addresses } = await resolvePublicUrl(current, options.resolver);
    const signal = AbortSignal.timeout(options.timeoutMs ?? 10_000);
    const headers = options.headers ?? {};
    const response = options.fetchImpl
      ? await options.fetchImpl(url, { redirect: "manual", headers, signal })
      : await pinnedRequest(url, addresses, { headers, signal });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new UnsafeUrlError("The redirect had no target.");
      current = new URL(location, url).toString();
      continue;
    }
    if (!response.ok) {
      throw new Error(`The address answered with status ${response.status}.`);
    }
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (declared > maxBytes) throw new Error("That file is too large.");
    const reader = response.body?.getReader();
    if (!reader) return { bytes: new Uint8Array(), contentType: "", finalUrl: url.toString() };
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("That file is too large.");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return {
      bytes,
      contentType: response.headers.get("content-type") ?? "",
      finalUrl: url.toString(),
    };
  }
  throw new UnsafeUrlError("Too many redirects.");
}

export async function safeFetchText(
  raw: string,
  options: SafeFetchOptions = {},
): Promise<string> {
  const { bytes } = await safeFetchBytes(raw, {
    maxBytes: 1_000_000,
    ...options,
  });
  return new TextDecoder().decode(bytes);
}
