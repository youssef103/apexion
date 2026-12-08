import { lookup as dnsLookup } from "node:dns/promises";
import https from "node:https";
import { isIP } from "node:net";
import { isBlockedIp } from "@/lib/media/import-url";

const MAX_REDIRECTS = 4;
const REQUEST_TIMEOUT_MS = 15_000;

/** The link can't be fetched safely or didn't answer; the reason is for the owner. */
export class PublicFetchError extends Error {
  readonly reason:
    "invalid_url" | "blocked" | "unreachable" | "too_large" | "bad_status";

  constructor(reason: PublicFetchError["reason"], message: string) {
    super(message);
    this.reason = reason;
    this.name = "PublicFetchError";
  }
}

export type PublicFetchDeps = {
  resolveHost?: (hostname: string) => Promise<string[]>;
  request?: (target: {
    url: URL;
    address: string;
    family: number;
    headers: Record<string, string>;
    maxBytes: number;
  }) => Promise<{
    status: number;
    headers: Record<string, string>;
    body: string;
  }>;
};

/** `webcal://` is just https for calendar apps. */
export function normalizeFeedUrl(value: string): URL {
  let text = value.trim();
  if (/^webcals?:\/\//i.test(text))
    text = text.replace(/^webcals?:/i, "https:");
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new PublicFetchError("invalid_url", "Enter a valid calendar link.");
  }
  if (url.protocol !== "https:") {
    throw new PublicFetchError(
      "invalid_url",
      "Only https calendar links work.",
    );
  }
  if (url.username || url.password) {
    throw new PublicFetchError(
      "invalid_url",
      "Links with a login aren't supported.",
    );
  }
  if (url.port && url.port !== "443") {
    throw new PublicFetchError("invalid_url", "Use the standard https port.");
  }
  if (
    !url.hostname ||
    (isIP(url.hostname) !== 0 && isBlockedIp(url.hostname))
  ) {
    throw new PublicFetchError("blocked", "That address isn't allowed.");
  }
  return url;
}

async function resolvePublic(
  hostname: string,
  deps: PublicFetchDeps,
): Promise<{ address: string; family: number }> {
  if (isIP(hostname) !== 0)
    return { address: hostname, family: isIP(hostname) };
  let answers: string[];
  try {
    answers = deps.resolveHost
      ? await deps.resolveHost(hostname)
      : (await dnsLookup(hostname, { all: true, verbatim: true })).map(
          (entry) => entry.address,
        );
  } catch {
    throw new PublicFetchError("unreachable", "That host couldn't be found.");
  }
  if (answers.length === 0) {
    throw new PublicFetchError("unreachable", "That host couldn't be found.");
  }
  // One private record is enough to make a DNS-rebinding attack possible.
  if (answers.some((address) => isBlockedIp(address))) {
    throw new PublicFetchError("blocked", "That address isn't allowed.");
  }
  const address = answers[0]!;
  return { address, family: isIP(address) };
}

function httpsGet(target: {
  url: URL;
  address: string;
  family: number;
  headers: Record<string, string>;
  maxBytes: number;
}): Promise<{ status: number; headers: Record<string, string>; body: string }> {
  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        hostname: target.url.hostname,
        port: 443,
        method: "GET",
        path: `${target.url.pathname}${target.url.search}`,
        servername: target.url.hostname,
        // Pin the socket to the address that was just validated.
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
        const chunks: Buffer[] = [];
        let total = 0;
        response.on("data", (chunk: Buffer) => {
          total += chunk.length;
          if (total > target.maxBytes) {
            response.destroy();
            reject(
              new PublicFetchError("too_large", "That calendar is too large."),
            );
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          const headers: Record<string, string> = {};
          for (const [key, value] of Object.entries(response.headers)) {
            if (typeof value === "string") headers[key.toLowerCase()] = value;
            else if (Array.isArray(value) && value[0]) {
              headers[key.toLowerCase()] = value[0];
            }
          }
          resolve({
            status: response.statusCode ?? 0,
            headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
        response.on("error", () =>
          reject(new PublicFetchError("unreachable", "The download failed.")),
        );
      },
    );
    request.on("timeout", () => {
      request.destroy();
      reject(
        new PublicFetchError(
          "unreachable",
          "The link took too long to answer.",
        ),
      );
    });
    request.on("error", () =>
      reject(
        new PublicFetchError("unreachable", "The link couldn't be reached."),
      ),
    );
    request.end();
  });
}

/**
 * GETs a public https link as text. Every hop (including redirects) is
 * resolved, checked against private and reserved ranges, and pinned, so a
 * calendar link can't be used to reach the app's network.
 */
export async function fetchPublicText(
  value: string,
  options: { maxBytes?: number; accept?: string } = {},
  deps: PublicFetchDeps = {},
): Promise<string> {
  const maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
  let url = normalizeFeedUrl(value);
  const send = deps.request ?? httpsGet;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const { address, family } = await resolvePublic(url.hostname, deps);
    const response = await send({
      url,
      address,
      family,
      maxBytes,
      headers: {
        accept: options.accept ?? "text/calendar, text/plain, */*",
        "user-agent": "systemcraft-calendar/1.0",
      },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers["location"];
      if (!location) {
        throw new PublicFetchError("bad_status", "The link redirects nowhere.");
      }
      url = normalizeFeedUrl(new URL(location, url).toString());
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      throw new PublicFetchError(
        "bad_status",
        `The link answered with status ${response.status}.`,
      );
    }
    return response.body;
  }
  throw new PublicFetchError(
    "bad_status",
    "The link redirects too many times.",
  );
}
