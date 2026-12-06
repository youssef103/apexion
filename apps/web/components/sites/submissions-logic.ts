export type AnswerDef = {
  id: string;
  label: string;
  /** Ready-to-show name of the CRM field this answer is mapped to. */
  mapped?: string;
};

export type AnswerRow = {
  id: string;
  label: string;
  value: string;
  /** False when the field no longer exists in the document. */
  known: boolean;
  /** Name of the CRM field the answer is mapped to, when it is. */
  mapped?: string;
};

export type AnswerWords = { yes: string; no: string; removed: string };

export type CsvCell = string | number | boolean | null | undefined;

/** The most rows one export will pull, so a huge inbox cannot hang the tab. */
export const CSV_EXPORT_LIMIT = 5000;
export const CSV_PAGE_SIZE = 100;

export function formatAnswer(value: unknown, words: AnswerWords): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? words.yes : words.no;
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}

/** Answers in form order first, then any keys the form no longer has. */
export function describeAnswers(
  data: Record<string, unknown>,
  defs: readonly AnswerDef[] | undefined,
  words: AnswerWords,
): AnswerRow[] {
  const rows: AnswerRow[] = [];
  const seen = new Set<string>();
  for (const def of defs ?? []) {
    if (!Object.hasOwn(data, def.id)) continue;
    seen.add(def.id);
    rows.push({
      id: def.id,
      label: def.label,
      value: formatAnswer(data[def.id], words),
      known: true,
      ...(def.mapped ? { mapped: def.mapped } : {}),
    });
  }
  for (const [id, value] of Object.entries(data)) {
    if (seen.has(id)) continue;
    rows.push({
      id,
      label: words.removed,
      value: formatAnswer(value, words),
      known: false,
    });
  }
  return rows;
}

/** One line for a table cell: filled answers only, with a remainder count. */
export function summarizeAnswers(
  rows: readonly AnswerRow[],
  limit = 3,
): { shown: AnswerRow[]; more: number } {
  const filled = rows.filter((row) => row.value.trim() !== "");
  return {
    shown: filled.slice(0, limit),
    more: Math.max(0, filled.length - limit),
  };
}

/**
 * Spreadsheet apps run text that starts with these as a formula, so a
 * visitor-supplied answer could execute in the owner's Excel. Prefix them.
 */
function guardFormula(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

export function csvCell(cell: CsvCell): string {
  if (cell === null || cell === undefined) return "";
  const text =
    typeof cell === "number" || typeof cell === "boolean"
      ? String(cell)
      : guardFormula(cell);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** RFC 4180 rows, CRLF separated, with a BOM so Excel reads UTF-8. */
export function toCsv(rows: readonly (readonly CsvCell[])[]): string {
  return `﻿${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

/** Local calendar day to an ISO instant, or undefined if not YYYY-MM-DD. */
export function dayBoundary(
  day: string,
  edge: "start" | "end",
): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return undefined;
  const [year, month, date] = [
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  ];
  const value =
    edge === "start"
      ? new Date(year, month, date, 0, 0, 0, 0)
      : new Date(year, month, date, 23, 59, 59, 999);
  if (Number.isNaN(value.getTime()) || value.getMonth() !== month) {
    return undefined;
  }
  return value.toISOString();
}

export function isRangeInverted(from: string, to: string): boolean {
  return Boolean(from && to && from > to);
}

export function csvFilename(name: string, now: Date): string {
  const slug =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "submissions";
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `${slug}-${day}.csv`;
}

export type CsvSubmission = {
  createdAt: string;
  objectId: string;
  data: Record<string, unknown>;
  score: number | null;
  resultLabel: string | null;
};

/**
 * Builds the export grid. Columns follow the form's field order (by field id,
 * labelled), then any extra keys in order of first appearance.
 */
export function buildSubmissionRows(
  items: readonly CsvSubmission[],
  defsByObject: ReadonlyMap<
    string,
    { name: string; fields: readonly AnswerDef[] }
  >,
  headers: {
    submitted: string;
    form: string;
    score: string;
    result: string;
    removed: string;
  },
  words: AnswerWords,
  includeForm: boolean,
): CsvCell[][] {
  const columns: { id: string; label: string }[] = [];
  const index = new Map<string, number>();
  const add = (id: string, label: string) => {
    if (index.has(id)) return;
    index.set(id, columns.length);
    columns.push({ id, label });
  };
  for (const item of items) {
    for (const def of defsByObject.get(item.objectId)?.fields ?? []) {
      add(def.id, def.mapped ? `${def.label} (${def.mapped})` : def.label);
    }
  }
  for (const item of items) {
    for (const id of Object.keys(item.data)) add(id, headers.removed);
  }
  const head: CsvCell[] = [
    headers.submitted,
    ...(includeForm ? [headers.form] : []),
    ...columns.map((column) => column.label),
    headers.score,
    headers.result,
  ];
  const body = items.map((item): CsvCell[] => {
    const cells: CsvCell[] = columns.map((column) => {
      if (!Object.hasOwn(item.data, column.id)) return "";
      const value = item.data[column.id];
      // Real numbers stay numbers, so a negative answer is not mistaken for
      // a formula and given a quote prefix.
      return typeof value === "number" ? value : formatAnswer(value, words);
    });
    return [
      item.createdAt,
      ...(includeForm ? [defsByObject.get(item.objectId)?.name ?? ""] : []),
      ...cells,
      item.score,
      item.resultLabel ?? "",
    ];
  });
  return [head, ...body];
}
