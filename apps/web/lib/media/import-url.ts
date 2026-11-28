import { lookup as dnsLookup } from "node:dns/promises";
import https from "node:https";
import { isIP } from "node:net";
import {
  MEDIA_MAX_FILE_BYTES,
  MEDIA_MIME_TYPES,
  type MediaMime,
} from "@systemcraft/shared/schemas/media";

const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 15_000;

export type RemoteResponse = {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array;
};

export type FetchMediaDeps = {
  resolveHost?: (hostname: string) => Promise<string[]>;
  request?: (target: {
    url: URL;
    address: string;
    family: number;
    headers: Record<string, string>;
  }) => Promise<RemoteResponse>;
};

export class MediaImportFailure extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(reason);
    this.reason = reason;
    this.name = "MediaImportFailure";
  }
}

// ---------------------------------------------------------------------------
// Pure address checks

function ipv4Parts(address: string): number[] | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  const numbers = parts.map((part) => Number(part));
  if (numbers.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
    return null;
  return numbers;
}

function isBlockedIpv4([a, b]: number[]): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function isBlockedIpv6(address: string): boolean {
  const value = address.toLowerCase().split("%")[0] ?? "";
  if (value === "::" || value === "::1") return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(value);
  if (mapped?.[1]) {
    const parts = ipv4Parts(mapped[1]);
    return parts ? isBlockedIpv4(parts) : true;
  }
  const first = value.split(":")[0] ?? "";
  const group = Number.parseInt(first, 16);
  if (Number.isNaN(group)) return true;
  if ((group & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
  if ((group & 0xffc0) === 0xfe80) return true; // link-local
  if ((group & 0xff00) === 0xff00) return true; // multicast
  if (group === 0x2001 && /^2001:(db8|0):/i.test(value)) return true;
  if (group === 0x2002) return true; // 6to4 embeds IPv4
  return false;
}

/** Blocks loopback, private, link-local, metadata, CGNAT and reserved ranges. */
export function isBlockedIp(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const parts = ipv4Parts(address);
    return !parts || isBlockedIpv4(parts);
  }
  if (version === 6) return isBlockedIpv6(address);
  return true;
}

/** Accepts only absolute https URLs without credentials or exotic ports. */
export function assertPublicUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new MediaImportFailure("Enter a valid direct file URL.");
  }
  if (url.protocol !== "https:") {
    throw new MediaImportFailure("Only https direct file links are supported.");
  }
  if (url.username || url.password) {
    throw new MediaImportFailure("Links with credentials aren't supported.");
  }
  if (url.port && url.port !== "443") {
    throw new MediaImportFailure("Use the standard https port.");
  }
  if (
    !url.hostname ||
    (isIP(url.hostname) !== 0 && isBlockedIp(url.hostname))
  ) {
    throw new MediaImportFailure("That address isn't allowed.");
  }
  return url;
}

async function resolvePublicAddresses(
  hostname: string,
  deps: FetchMediaDeps,
): Promise<{ address: string; family: number }[]> {
  if (isIP(hostname) !== 0) {
    if (isBlockedIp(hostname)) {
      throw new MediaImportFailure("That address isn't allowed.");
    }
    return [{ address: hostname, family: isIP(hostname) }];
  }
  let answers: string[];
  try {
    answers = deps.resolveHost
      ? await deps.resolveHost(hostname)
      : (await dnsLookup(hostname, { all: true, verbatim: true })).map(
          (entry) => entry.address,
        );
  } catch {
    throw new MediaImportFailure("That host couldn't be resolved.");
  }
  if (answers.length === 0) {
    throw new MediaImportFailure("That host couldn't be resolved.");
  }
  // Every answer must be public: a single private record is a rebinding risk.
  if (answers.some((address) => isBlockedIp(address))) {
    throw new MediaImportFailure("That address isn't allowed.");
  }
  return answers.map((address) => ({ address, family: isIP(address) }));
}

function httpsRequest(target: {
  url: URL;
  address: string;
  family: number;
  headers: Record<string, string>;
}): Promise<RemoteResponse> {
  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        hostname: target.url.hostname,
        port: 443,
        method: "GET",
        path: `${target.url.pathname}${target.url.search}`,
        servername: target.url.hostname,
        // Pin the connection to the address we validated, so a second DNS
        // answer (or a rebinding attack) can never redirect the socket.
        lookup: ((
          _hostname: string,
          options: { all?: boolean },
          callback: (
            error: Error | null,
            address: string | { address: string; family: number }[],
            family?: number,
          ) => void,
        ) => {
          if (options?.all) {
            callback(null, [
              { address: target.address, family: target.family },
            ]);
          } else {
            callback(null, target.address, target.family);
          }
        }) as https.RequestOptions["lookup"],
        headers: target.headers,
        timeout: REQUEST_TIMEOUT_MS,
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const declared = Number(response.headers["content-length"] ?? 0);
        if (Number.isFinite(declared) && declared > MEDIA_MAX_FILE_BYTES) {
          response.destroy();
          reject(new MediaImportFailure("That file is too large."));
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        response.on("data", (chunk: Buffer) => {
          total += chunk.length;
          if (total > MEDIA_MAX_FILE_BYTES) {
            response.destroy();
            reject(new MediaImportFailure("That file is too large."));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          const headers: Record<string, string> = {};
          for (const [key, value] of Object.entries(response.headers)) {
            if (typeof value === "string") headers[key.toLowerCase()] = value;
            else if (Array.isArray(value) && value[0])
              headers[key.toLowerCase()] = value[0];
          }
          resolve({
            status,
            headers,
            body: new Uint8Array(Buffer.concat(chunks)),
          });
        });
        response.on("error", () =>
          reject(new MediaImportFailure("The download failed.")),
        );
      },
    );
    request.on("timeout", () => {
      request.destroy();
      reject(new MediaImportFailure("The download timed out."));
    });
    request.on("error", (error) => {
      console.error("Media import request failed", error);
      reject(new MediaImportFailure("The download failed."));
    });
    request.end();
  });
}

function declaredMime(response: RemoteResponse): MediaMime {
  const raw = (response.headers["content-type"] ?? "")
    .split(";")[0]
    ?.trim()
    .toLowerCase();
  if (!raw || !MEDIA_MIME_TYPES.some((type) => type === raw)) {
    throw new MediaImportFailure("That file type can't be imported.");
  }
  return raw as MediaMime;
}

function fileNameFrom(url: URL): string {
  const base = decodeURIComponent(url.pathname.split("/").pop() ?? "");
  const clean = base
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 200);
  return clean || "imported-file";
}

/** SSRF-safe direct-file download. Every redirect hop is revalidated. */
export async function downloadMediaFromUrl(
  value: string,
  deps: FetchMediaDeps = {},
): Promise<{ bytes: Uint8Array; mime: MediaMime; name: string }> {
  let url = assertPublicUrl(value);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const answers = await resolvePublicAddresses(url.hostname, deps);
    const target = answers[0]!;
    const response = await (deps.request ?? httpsRequest)({
      url,
      address: target.address,
      family: target.family,
      headers: {
        host: url.host,
        accept: "*/*",
        "user-agent": "systemcraft-media-import/1.0",
      },
    });
    if (
      response.status === 301 ||
      response.status === 302 ||
      response.status === 303 ||
      response.status === 307 ||
      response.status === 308
    ) {
      const location = response.headers["location"];
      if (!location)
        throw new MediaImportFailure("That link redirects nowhere.");
      if (hop === MAX_REDIRECTS) {
        throw new MediaImportFailure("That link redirects too many times.");
      }
      url = assertPublicUrl(new URL(location, url).toString());
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      throw new MediaImportFailure("That file couldn't be downloaded.");
    }
    const declared = Number(response.headers["content-length"] ?? 0);
    if (Number.isFinite(declared) && declared > MEDIA_MAX_FILE_BYTES) {
      throw new MediaImportFailure("That file is too large.");
    }
    const mime = declaredMime(response);
    if (response.body.byteLength > MEDIA_MAX_FILE_BYTES) {
      throw new MediaImportFailure("That file is too large.");
    }
    return { bytes: response.body, mime, name: fileNameFrom(url) };
  }
  throw new MediaImportFailure("That link redirects too many times.");
}
