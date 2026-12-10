import "server-only";
import { lookup as dnsLookup } from "node:dns";
import type { IncomingHttpHeaders } from "node:http";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import {
  createBrandBoard,
  deleteBrandBoard,
  listBrandBoards,
  setDefaultBrandBoard,
  updateBrandBoard,
} from "@systemcraft/db";
import type { BrandBoardTokens } from "@systemcraft/shared";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

const FLAG = "brandBoards";
const MAX_BYTES = 2_000_000;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 15_000;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

const PRESETS: Record<string, BrandBoardTokens> = {
  blank: {
    colors: [
      { name: "Ink", hex: "#18181B" },
      { name: "Paper", hex: "#FAFAFA" },
    ],
    fontFamily: "Arial",
    styles: [
      { label: "Heading", fontFamily: "Arial", fontSize: 32, fontWeight: 600 },
      { label: "Body", fontFamily: "Arial", fontSize: 16, fontWeight: 400 },
    ],
    logoUrl: null,
    logos: {},
  },
  earth: preset(["#3F4A36", "#8B7355", "#D9CFC0", "#F4EFE6"], "Georgia"),
  lagoon: preset(["#0F3D3E", "#1D7A7C", "#8FD3C7", "#F0FBF8"], "Verdana"),
  elements: preset(["#1E293B", "#475569", "#CBD5E1", "#F8FAFC"], "Helvetica"),
  tender: preset(["#6D4C6B", "#C48CA5", "#F4DDE3", "#FDF6F8"], "Georgia"),
  desert: preset(["#7C3F2A", "#D08C60", "#EBCBA8", "#FCF3E8"], "Trebuchet MS"),
  dusk: preset(["#252442", "#5B5A8C", "#A9A7CC", "#F1F0FA"], "Verdana"),
  coffee: preset(["#3B2A21", "#8D6244", "#D5B79B", "#F7EFE7"], "Georgia"),
};

function preset(colors: string[], fontFamily: string): BrandBoardTokens {
  const names = ["Primary", "Secondary", "Accent", "Surface"];
  return {
    colors: colors.map((hex, index) => ({
      name: names[index] ?? `Color ${index + 1}`,
      hex,
    })),
    fontFamily,
    styles: [
      { label: "Heading", fontFamily, fontSize: 32, fontWeight: 600 },
      { label: "Body", fontFamily, fontSize: 16, fontWeight: 400 },
    ],
    logoUrl: null,
    logos: {},
  };
}

class ImportError extends Error {}

type Address = { address: string; family: 4 | 6 };
type Hop = {
  status: number;
  headers: IncomingHttpHeaders;
  bytes: Promise<Buffer>;
  destroy(): void;
  clearTimer(): void;
};

function headerValue(
  headers: IncomingHttpHeaders,
  name: string,
): string | undefined {
  const value = headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function validateUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ImportError("That link couldn't be read.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ImportError("Use an http or https link.");
  }
  if (url.username || url.password) {
    throw new ImportError(
      "Links with a username or password aren't supported.",
    );
  }
  return url;
}

function isPublicAddress(address: string): boolean {
  const host = address.split("%")[0]?.toLowerCase() ?? "";
  if (/^[0-9.]+$/.test(host)) {
    const parts = host.split(".");
    if (parts.length !== 4) return false;
    const bytes = parts.map((part) =>
      /^\d{1,3}$/.test(part) ? Number.parseInt(part, 10) : -1,
    );
    if (bytes.some((byte) => byte < 0 || byte > 255)) return false;
    const [a = 0, b = 0, c = 0] = bytes;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    ) {
      return false;
    }
    return true;
  }
  const halves = host.split("::");
  if (halves.length > 2) return false;
  const groups: number[] = [];
  for (const half of halves) {
    const tokens = half.split(":").filter(Boolean);
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(token)) return false;
      groups.push(Number.parseInt(token, 16));
    }
  }
  if (groups.length > 8) return false;
  while (groups.length < 8) groups.unshift(0);
  const first = groups[0] ?? 0;
  const second = groups[1] ?? 0;
  if ((first & 0xe000) !== 0x2000) return false;
  if (first === 0x2001 && second <= 0x01ff) return false;
  if (first === 0x2001 && second === 0x0db8) return false;
  if (
    first === 0x2002 ||
    first === 0xfc00 ||
    first === 0xfe80 ||
    first === 0xff00
  ) {
    return false;
  }
  return true;
}

function resolveAddress(url: URL, remainingMs: number): Promise<Address> {
  return new Promise((resolve, reject) => {
    if (remainingMs <= 0) {
      reject(new ImportError("That link took too long to respond."));
      return;
    }
    const timer = setTimeout(
      () => reject(new ImportError("That link took too long to respond.")),
      remainingMs,
    );
    dnsLookup(
      url.hostname,
      { all: true, verbatim: true },
      (error, addresses) => {
        clearTimeout(timer);
        if (error || !addresses || addresses.length === 0) {
          reject(new ImportError("That link's address couldn't be found."));
          return;
        }
        if (addresses.some((entry) => !isPublicAddress(entry.address))) {
          reject(
            new ImportError("That link points at a private or local address."),
          );
          return;
        }
        const chosen = addresses[0];
        if (!chosen) {
          reject(new ImportError("That link's address couldn't be found."));
          return;
        }
        resolve({ address: chosen.address, family: chosen.family as 4 | 6 });
      },
    );
  });
}

function decoder(encoding: string) {
  switch (encoding.split(",")[0]?.trim().toLowerCase()) {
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

function requestHop(
  url: URL,
  address: Address,
  timeoutMs: number,
): Promise<Hop> {
  const options = {
    hostname: url.hostname,
    ...(url.port ? { port: url.port } : {}),
    path: `${url.pathname}${url.search}`,
    method: "GET" as const,
    headers: {
      Accept: "text/html,text/plain;q=0.9,*/*;q=0.5",
      "Accept-Encoding": "gzip, deflate, br",
      "User-Agent": "systemcraft-brand-kit-import/1.0",
    },
    lookup: (
      _hostname: string,
      lookupOptions: unknown,
      callback: (
        error: Error | null,
        chosen: string | readonly { address: string; family: number }[],
        family?: number,
      ) => void,
    ) => {
      if ((lookupOptions as { all?: boolean } | null)?.all === true) {
        callback(null, [{ address: address.address, family: address.family }]);
        return;
      }
      callback(null, address.address, address.family);
    },
  };

  return new Promise<Hop>((resolve, reject) => {
    const timer = setTimeout(() => {
      request.destroy(new ImportError("That link took too long to respond."));
      reject(new ImportError("That link took too long to respond."));
    }, timeoutMs);
    const clearTimer = () => clearTimeout(timer);
    const send = url.protocol === "https:" ? httpsRequest : httpRequest;
    const request = send(
      options as unknown as Parameters<typeof httpsRequest>[0],
      (response) => {
        const status = response.statusCode ?? 0;
        if (REDIRECTS.has(status) || status < 200 || status >= 300) {
          response.resume();
          resolve({
            status,
            headers: response.headers,
            bytes: Promise.resolve(Buffer.alloc(0)),
            destroy: () => response.destroy(),
            clearTimer,
          });
          return;
        }
        const declared = Number.parseInt(
          headerValue(response.headers, "content-length") ?? "",
          10,
        );
        if (Number.isFinite(declared) && declared > MAX_BYTES) {
          clearTimer();
          response.destroy();
          reject(new ImportError("That page is too large to read."));
          return;
        }
        const gunzip = decoder(
          headerValue(response.headers, "content-encoding") ?? "",
        );
        const chunks: Buffer[] = [];
        let total = 0;
        const bytes = new Promise<Buffer>((resolveBytes, rejectBytes) => {
          const fail = () => {
            clearTimer();
            response.destroy();
            gunzip?.destroy();
            rejectBytes(new ImportError("That page couldn't be read."));
          };
          const collect = (chunk: Uint8Array) => {
            total += chunk.byteLength;
            if (total > MAX_BYTES) {
              fail();
              return;
            }
            chunks.push(Buffer.from(chunk));
          };
          response.on("data", collect);
          response.on("error", fail);
          response.on("end", () => {
            clearTimer();
            resolveBytes(Buffer.concat(chunks));
          });
          if (gunzip) {
            gunzip.on("data", collect);
            gunzip.on("error", fail);
            response.pipe(gunzip);
          }
        });
        resolve({
          status,
          headers: response.headers,
          bytes,
          destroy: () => response.destroy(),
          clearTimer,
        });
      },
    );
    request.on("error", () => {
      clearTimer();
      reject(new ImportError("That page couldn't be reached."));
    });
    request.end();
  });
}

/** SSRF-guarded page read. Only its derived tokens leave this module. */
async function fetchPageHtml(urlString: string): Promise<string> {
  const deadline = Date.now() + TIMEOUT_MS;
  let current = validateUrl(urlString);
  for (let redirects = 0; ; redirects++) {
    const address = await resolveAddress(current, deadline - Date.now());
    const hop = await requestHop(
      current,
      address,
      Math.max(1, deadline - Date.now()),
    );
    if (REDIRECTS.has(hop.status)) {
      if (redirects >= MAX_REDIRECTS) {
        hop.clearTimer();
        hop.destroy();
        throw new ImportError("That link redirects too many times.");
      }
      const location = headerValue(hop.headers, "location");
      if (!location) {
        hop.clearTimer();
        hop.destroy();
        throw new ImportError("That link redirects to an invalid address.");
      }
      const next = validateUrl(new URL(location, current).toString());
      if (current.protocol === "https:" && next.protocol === "http:") {
        hop.clearTimer();
        hop.destroy();
        throw new ImportError("That link redirects to an insecure address.");
      }
      hop.clearTimer();
      hop.destroy();
      current = next;
      continue;
    }
    if (hop.status < 200 || hop.status >= 300) {
      hop.clearTimer();
      hop.destroy();
      throw new ImportError("That page couldn't be read.");
    }
    const buffer = await hop.bytes;
    const charset = /charset=["']?([\w-]+)/i
      .exec(headerValue(hop.headers, "content-type") ?? "")?.[1]
      ?.toLowerCase();
    let encoding = "utf-8";
    if (charset) {
      try {
        new TextDecoder(charset);
        encoding = charset;
      } catch {
        encoding = "utf-8";
      }
    }
    return new TextDecoder(encoding).decode(buffer);
  }
}

function safeCodePoint(code: number): string {
  // Untrusted pages can contain out-of-range entities; drop them rather than
  // letting String.fromCodePoint throw an unhandled RangeError.
  return code > 0 && code <= 0x10ffff && !Number.isNaN(code)
    ? String.fromCodePoint(code)
    : "";
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, code: string) => safeCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      safeCodePoint(Number.parseInt(code, 16)),
    );
}

function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(
        /<(script|style|noscript|template|svg|math|iframe|canvas|head)\b[\s\S]*?<\/\1\s*>/gi,
        " ",
      )
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<!doctype[^>]*>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(
        /<\/(p|div|h[1-6]|li|tr|section|article|header|footer)\s*>/gi,
        "\n",
      )
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[\t ]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

/** Derives tokens from markup text; no visitor HTML is stored. */
async function importTokens(url: string): Promise<BrandBoardTokens> {
  const html = (await fetchPageHtml(url)).slice(0, MAX_BYTES);
  if (!htmlToText(html))
    throw new ImportError("That page has no readable text.");
  const colors = unique(
    [...html.matchAll(/#(?:[0-9a-f]{3}|[0-9a-f]{6})\b/gi)].map((match) =>
      match[0].toUpperCase(),
    ),
  )
    .slice(0, 10)
    .map((hex, index) => ({ name: `Color ${index + 1}`, hex }));
  const fonts = unique(
    [...html.matchAll(/font-family\s*:\s*([^;}'"]+)/gi)].map(
      (match) =>
        (match[1] ?? "")
          .split(",")[0]
          ?.trim()
          .replace(/^['"]|['"]$/g, "") ?? "",
    ),
  ).filter(Boolean);
  const fontFamily = fonts[0] ?? "Arial";
  const logo = [...html.matchAll(/<img\b[^>]*>/gi)]
    .map((match) => match[0])
    .find((tag) => /logo/i.test(tag));
  const logoUrl = logo
    ? (/src\s*=\s*["']([^"']+)["']/i.exec(logo)?.[1] ?? null)
    : null;
  return {
    colors,
    fontFamily,
    styles: [
      { label: "Heading", fontFamily, fontSize: 32, fontWeight: 600 },
      { label: "Body", fontFamily, fontSize: 16, fontWeight: 400 },
    ],
    logoUrl: logoUrl?.startsWith("https://") ? logoUrl : null,
    logos: {},
  };
}

export const list = ownerProcedure.marketing.brandBoards.list.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return listBrandBoards(context.workspaceId, input);
  },
);

export const create = ownerProcedure.marketing.brandBoards.create.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    const { preset, ...rest } = input;
    return createBrandBoard(context.workspaceId, {
      ...rest,
      tokens: PRESETS[preset] ?? PRESETS["blank"]!,
    });
  },
);

export const update = ownerProcedure.marketing.brandBoards.update.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    const { id, ...patch } = input;
    const updated = await updateBrandBoard(context.workspaceId, id, patch);
    if (!updated) throw new Error("This brand board doesn't exist.");
    return updated;
  },
);

export const remove = ownerProcedure.marketing.brandBoards.remove.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    if (!(await deleteBrandBoard(context.workspaceId, input.id))) {
      throw new Error("This brand board doesn't exist.");
    }
    return { success: true };
  },
);

export const importBrandKit =
  ownerProcedure.marketing.brandBoards.importBrandKit.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return importTokens(input.url);
    },
  );

export const setDefault =
  ownerProcedure.marketing.brandBoards.setDefault.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const board = await setDefaultBrandBoard(context.workspaceId, input.id);
      if (!board) throw new Error("This brand board doesn't exist.");
      return board;
    },
  );
