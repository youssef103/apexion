import { Temporal } from "temporal-polyfill";

export type CsvRow = Record<string, string>;

/** RFC 4180 reader: quoted fields, escaped quotes, CRLF, embedded newlines. */
export function parseCsv(text: string): { header: string[]; rows: string[][] } {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  const header = (rows.shift() ?? []).map((h) => h.trim().toLowerCase());
  return { header, rows };
}

export type ImportCandidate = {
  row: number;
  content: string;
  platform: string;
  account: string;
  scheduledAt: string | null;
  mediaUrls: string[];
  category: string;
  error: string | null;
};

const REQUIRED = ["content", "platform"];
const MAX_MEDIA = 10;

/**
 * Reads a CSV `scheduled_at`. A value with an offset or Z is an exact instant;
 * anything else is wall-clock time in the workspace timezone (not the server's).
 */
export function parseImportDate(raw: string, timeZone: string): Temporal.Instant | null {
  const value = raw.trim().replace(/^(\d{4}-\d{2}-\d{2})\s+(\d)/, "$1T$2");
  try {
    const offset = /(Z|[+-]\d{2}:?\d{2})$/i.exec(value);
    if (offset && value.includes("T")) {
      const normalised = value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2").replace(/z$/, "Z");
      return Temporal.Instant.from(normalised);
    }
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    const local = dateOnly ? Temporal.PlainDate.from(value).toPlainDateTime() : Temporal.PlainDateTime.from(value);
    return local.toZonedDateTime(timeZone, { disambiguation: "compatible" }).toInstant();
  } catch {
    return null;
  }
}

function readMediaUrls(raw: string): { urls: string[]; error: string | null } {
  const urls = raw.split(/[\s|]+/).filter(Boolean);
  if (urls.length > MAX_MEDIA) return { urls: [], error: `media_urls allows at most ${MAX_MEDIA} links.` };
  for (const url of urls) {
    let parsed: URL | null = null;
    try {
      parsed = new URL(url);
    } catch {
      parsed = null;
    }
    if (!parsed || parsed.protocol !== "https:" || url.length > 2000) {
      return { urls: [], error: `media_urls must be https links (got "${url.slice(0, 60)}").` };
    }
  }
  return { urls, error: null };
}

export function readImportRows(
  csv: string,
  options: { now?: Date; timeZone?: string; maxRows?: number } = {},
): { candidates: ImportCandidate[]; headerError: string | null } {
  const now = options.now ?? new Date();
  const timeZone = options.timeZone ?? "UTC";
  const maxRows = options.maxRows ?? 500;
  const { header, rows } = parseCsv(csv);
  const missing = REQUIRED.filter((name) => !header.includes(name));
  if (missing.length > 0) {
    return { candidates: [], headerError: `Missing column: ${missing.join(", ")}.` };
  }
  if (rows.length > maxRows) {
    return { candidates: [], headerError: `Import at most ${maxRows} rows at a time.` };
  }
  const col = (r: string[], name: string) => (r[header.indexOf(name)] ?? "").trim();
  const candidates = rows.map((r, index): ImportCandidate => {
    const rawDate = col(r, "scheduled_at");
    let scheduledAt: string | null = null;
    let error: string | null = null;
    if (rawDate) {
      const parsed = parseImportDate(rawDate, timeZone);
      if (!parsed) error = "scheduled_at isn't a valid date.";
      else if (parsed.epochMilliseconds <= now.getTime()) error = "scheduled_at is in the past.";
      else scheduledAt = parsed.toString();
    }
    const content = col(r, "content");
    if (!content && !error) error = "content is empty.";
    const media = readMediaUrls(col(r, "media_urls"));
    if (media.error && !error) error = media.error;
    return {
      row: index + 2,
      content,
      platform: col(r, "platform").toLowerCase(),
      account: col(r, "account"),
      scheduledAt,
      mediaUrls: media.urls,
      category: col(r, "category"),
      error,
    };
  });
  return { candidates, headerError: null };
}
