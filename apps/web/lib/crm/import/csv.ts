import type { CrmImportObject } from "@systemcraft/shared";

/**
 * A minimal CSV reader for the import wizard: an RFC-4180 subset with quoted
 * fields, doubled-quote escapes, comma delimiters and LF or CRLF rows. It
 * exists because no CSV library is installed for v1.
 */

/** The file-size cap the wizard enforces before parsing. */
export const CRM_IMPORT_FILE_MAX_BYTES = 30 * 1024 * 1024;

/** The wizard warns past this and blocks the run; v1 rows execute in the browser. */
export const CRM_IMPORT_ROWS_MAX = 1000;

export type ParsedCsv = {
  /** The first row's cells, as written (not trimmed). */
  headers: string[];
  /** Data rows after the header. */
  rows: string[][];
};

/** Splits one CSV line on the delimiter, honoring quoted fields. */
function splitLine(
  line: string,
  delimiter: string,
): {
  cells: string[];
  /** The line ended inside an unterminated quote. */ open: boolean;
} {
  const cells: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i]!;
    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      cells.push(cell);
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell);
  return { cells, open: inQuotes };
}

/**
 * Parses a whole CSV document. The last row may lack a trailing newline;
 * fully empty trailing rows are dropped. Multi-line quoted cells are joined
 * with `\n`.
 */
export function parseCsv(text: string): ParsedCsv {
  // Strip the UTF-8 BOM some exports add.
  const body = text.startsWith("\ufeff") ? text.slice(1) : text;
  const lines = body.split(/\r\n|\n|\r/);
  const matrix: string[][] = [];
  let current: string[] | null = null;

  for (const line of lines) {
    if (current) {
      // Continuing a quoted cell that spans lines.
      const { cells, open } = splitLine(`\n${line}`, ",");
      const last = current.length - 1;
      current[last] += cells[0] ?? "";
      current.push(...cells.slice(1));
      current = open ? current : null;
      continue;
    }
    const { cells, open } = splitLine(line, ",");
    if (open) {
      current = cells;
      continue;
    }
    // Skip fully empty rows (e.g. the newline after a trailing delimiter).
    if (cells.length === 1 && cells[0] === "") continue;
    matrix.push(cells);
  }

  const [headers = [], ...rows] = matrix;
  return { headers, rows };
}

/** The sample CSV's column labels per object, matching the mappable fields. */
const SAMPLE_HEADERS: Record<CrmImportObject, readonly string[]> = {
  contact: [
    "Name",
    "Email",
    "Phone",
    "Job title",
    "Type",
    "Date of birth",
    "Source",
    "Company name",
  ],
  company: [
    "Name",
    "Website",
    "Phone",
    "Email",
    "Street",
    "City",
    "State",
    "Postal code",
    "Country",
  ],
  opportunity: [
    "Title",
    "Amount",
    "Expected close date",
    "Status",
    "Notes",
    "Company name",
  ],
};

const SAMPLE_ROWS: Record<CrmImportObject, readonly (readonly string[])[]> = {
  contact: [
    [
      "Ada Lovelace",
      "ada@example.com",
      "+1 555 0100",
      "Founder",
      "customer",
      "1990-12-10",
      "Referral",
      "Example Ltd",
    ],
    [
      "Grace Hopper",
      "grace@example.com",
      "+1 555 0101",
      "CTO",
      "lead",
      "",
      "Website",
      "Example Ltd",
    ],
  ],
  company: [
    [
      "Example Ltd",
      "https://example.com",
      "+1 555 0100",
      "hello@example.com",
      "1 Main street",
      "Springfield",
      "IL",
      "62701",
      "USA",
    ],
    ["Globex", "", "", "", "", "", "", "", ""],
  ],
  opportunity: [
    [
      "Example Ltd rollout",
      "12000",
      "2026-12-01",
      "open",
      "Warm intro from Ada.",
      "Example Ltd",
    ],
    ["Globex pilot", "4000", "", "open", "", "Globex"],
  ],
};

/** Builds a small sample CSV for the wizard's download link. */
export function buildSampleCsv(object: CrmImportObject): string {
  const lines: readonly (readonly string[])[] = [
    SAMPLE_HEADERS[object],
    ...SAMPLE_ROWS[object],
  ];
  // Quote every cell; commas in the data then need no special casing.
  return lines
    .map((cells) =>
      cells.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(","),
    )
    .join("\r\n");
}
