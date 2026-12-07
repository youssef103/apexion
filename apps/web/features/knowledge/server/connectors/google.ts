import "server-only";
import type { ConnectorStatus } from "@systemcraft/shared";
import * as z from "zod";
import type {
  KnowledgeFile,
  DriveToken,
  ExportedKnowledgeText,
  FetchedSheetRange,
} from "./types.ts";

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
const GOOGLE_DOC_MIME = "application/vnd.google-apps.document";
const TEXT_MIMES = new Set(["text/plain", "text/markdown", "text/csv"]);
const DEFAULT_SHEET_RANGE = "A1:Z1000";
const MAX_TITLE_LENGTH = 200;

// Only formats whose contents can be read as text are listed.
const DRIVE_FILE_QUERY =
  "trashed = false and (mimeType = 'application/vnd.google-apps.document' or mimeType = 'text/plain' or mimeType = 'text/markdown')";

const fileListSchema = z.object({
  files: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string(),
        mimeType: z.string(),
      }),
    )
    .optional(),
});

const fileMetaSchema = z.object({
  name: z.string(),
  mimeType: z.string(),
});

const sheetValuesSchema = z.object({
  values: z
    .array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])))
    .optional(),
});

const spreadsheetMetaSchema = z.object({
  properties: z.object({ title: z.string() }),
});

function providerError(provider: string, status: number): Error {
  if (status === 401 || status === 403) {
    return new Error(
      `${provider} access was denied. Reconnect the connector in Settings.`,
    );
  }
  if (status === 404) return new Error(`${provider} item wasn't found.`);
  if (status === 429)
    return new Error(`${provider} is busy. Try again shortly.`);
  return new Error(`${provider} request failed (${status}).`);
}

async function authorizedJson(
  provider: string,
  url: string,
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error(`Couldn't reach ${provider}.`);
  }
  if (!response.ok) throw providerError(provider, response.status);
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new Error(`${provider} returned an unreadable response.`);
  }
}

async function authorizedText(
  provider: string,
  url: string,
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "text/plain",
      },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error(`Couldn't reach ${provider}.`);
  }
  if (!response.ok) throw providerError(provider, response.status);
  return response.text();
}

function safeName(value: string, fallback: string): string {
  return value.trim().slice(0, MAX_TITLE_LENGTH) || fallback;
}

function cellToString(cell: string | number | boolean | null): string {
  return cell === null ? "" : String(cell);
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Rows are padded to the widest row so the CSV stays rectangular. */
export function rowsToCsv(rows: string[][]): string {
  if (rows.length === 0) return "";
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const lines = rows.map((row) =>
    Array.from({ length: width }, (_, index) => csvCell(row[index] ?? "")).join(
      ",",
    ),
  );
  return `${lines.join("\n")}\n`;
}

export async function listDriveFiles(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<KnowledgeFile[]> {
  const query = new URLSearchParams({
    pageSize: "100",
    fields: "files(id,name,mimeType)",
    q: DRIVE_FILE_QUERY,
  });
  const data = await authorizedJson(
    "Google Drive",
    `${DRIVE_API}/files?${query.toString()}`,
    accessToken,
    fetchImpl,
  );
  const parsed = fileListSchema.safeParse(data);
  if (!parsed.success)
    throw new Error("Google Drive returned invalid file data.");
  return (parsed.data.files ?? []).map((file) => ({
    id: file.id,
    name: safeName(file.name, "Untitled file"),
    mimeType: file.mimeType,
  }));
}

export async function exportDriveFile(
  accessToken: string,
  fileId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ExportedKnowledgeText> {
  const id = encodeURIComponent(fileId);
  const meta = await authorizedJson(
    "Google Drive",
    `${DRIVE_API}/files/${id}?fields=id,name,mimeType`,
    accessToken,
    fetchImpl,
  );
  const parsed = fileMetaSchema.safeParse(meta);
  if (!parsed.success)
    throw new Error("Google Drive returned invalid file data.");
  const name = safeName(parsed.data.name, "Untitled file");

  if (parsed.data.mimeType === GOOGLE_DOC_MIME) {
    const text = await authorizedText(
      "Google Drive",
      `${DRIVE_API}/files/${id}/export?mimeType=text/plain`,
      accessToken,
      fetchImpl,
    );
    return { name, text };
  }
  if (TEXT_MIMES.has(parsed.data.mimeType)) {
    const text = await authorizedText(
      "Google Drive",
      `${DRIVE_API}/files/${id}?alt=media`,
      accessToken,
      fetchImpl,
    );
    return { name, text };
  }
  // PDFs and other binary formats are deliberately excluded: their bytes
  // cannot be truthfully returned as text from this connector.
  throw new Error(
    "This file format can't be imported as text here. Use a Google Doc or a plain text file.",
  );
}

export function googleDriveFileUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
}

export async function fetchSheetRange(
  accessToken: string,
  spreadsheetId: string,
  range: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<FetchedSheetRange> {
  const id = encodeURIComponent(spreadsheetId);
  const resolvedRange = encodeURIComponent(
    range?.trim() || DEFAULT_SHEET_RANGE,
  );
  const [meta, values] = await Promise.all([
    authorizedJson(
      "Google Sheets",
      `${SHEETS_API}/${id}?fields=properties.title`,
      accessToken,
      fetchImpl,
    ),
    authorizedJson(
      "Google Sheets",
      `${SHEETS_API}/${id}/values/${resolvedRange}?valueRenderOption=FORMATTED_VALUE`,
      accessToken,
      fetchImpl,
    ),
  ]);
  const title = spreadsheetMetaSchema.safeParse(meta);
  const sheet = sheetValuesSchema.safeParse(values);
  if (!title.success || !sheet.success) {
    throw new Error("Google Sheets returned invalid data.");
  }
  return {
    name: safeName(title.data.properties.title, "Google Sheet"),
    csv: rowsToCsv(
      (sheet.data.values ?? []).map((row) => row.map(cellToString)),
    ),
  };
}

export function googleConnectorStatus(token: DriveToken): ConnectorStatus[] {
  return (["google_drive", "google_sheets"] as const).map((provider) => ({
    provider,
    connected: true,
    accountEmail: null,
    needsReconsent: token.needsReconsent,
  }));
}
