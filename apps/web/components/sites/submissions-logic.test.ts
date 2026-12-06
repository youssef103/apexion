import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSubmissionRows,
  csvCell,
  csvFilename,
  dayBoundary,
  describeAnswers,
  formatAnswer,
  isRangeInverted,
  summarizeAnswers,
  toCsv,
} from "./submissions-logic.ts";

const words = { yes: "Yes", no: "No", removed: "Removed field" };

test("answers follow form order, then removed fields, with readable values", () => {
  const rows = describeAnswers(
    { b: true, a: "Ada", gone: 7, c: null },
    [
      { id: "a", label: "Name" },
      { id: "b", label: "Agree" },
      { id: "c", label: "Notes" },
      { id: "missing", label: "Never answered" },
    ],
    words,
  );
  assert.deepEqual(
    rows.map((row) => [row.label, row.value, row.known]),
    [
      ["Name", "Ada", true],
      ["Agree", "Yes", true],
      ["Notes", "", true],
      ["Removed field", "7", false],
    ],
  );
  assert.equal(formatAnswer(false, words), "No");
  assert.equal(formatAnswer({ a: 1 }, words), '{"a":1}');
  assert.deepEqual(
    describeAnswers({ x: "1" }, undefined, words).map((r) => r.known),
    [false],
  );
});

test("summaries skip empty answers and count the rest", () => {
  const rows = describeAnswers(
    { a: "1", b: "", c: "3", d: "4", e: "5" },
    ["a", "b", "c", "d", "e"].map((id) => ({ id, label: id })),
    words,
  );
  const summary = summarizeAnswers(rows, 3);
  assert.deepEqual(
    summary.shown.map((r) => r.id),
    ["a", "c", "d"],
  );
  assert.equal(summary.more, 1);
});

test("csv cells are quoted and spreadsheet formulas are neutralised", () => {
  assert.equal(csvCell('say "hi", ok'), '"say ""hi"", ok"');
  assert.equal(csvCell("line\nbreak"), '"line\nbreak"');
  assert.equal(
    csvCell('=HYPERLINK("http://x")'),
    `"'=HYPERLINK(""http://x"")"`,
  );
  assert.equal(csvCell("+1 555"), "'+1 555");
  assert.equal(csvCell("-2"), "'-2");
  assert.equal(csvCell("@cmd"), "'@cmd");
  assert.equal(csvCell(-5), "-5");
  assert.equal(csvCell(null), "");
  assert.equal(csvCell("plain"), "plain");
  const csv = toCsv([
    ["a", "b"],
    [1, "x,y"],
  ]);
  assert.equal(csv, '﻿a,b\r\n1,"x,y"\r\n');
});

test("date boundaries cover the whole local day and reject nonsense", () => {
  const start = new Date(dayBoundary("2026-03-05", "start")!);
  const end = new Date(dayBoundary("2026-03-05", "end")!);
  assert.equal(start.getHours(), 0);
  assert.equal(end.getHours(), 23);
  assert.equal(end.getMinutes(), 59);
  assert.equal(start.getDate(), 5);
  assert.equal(dayBoundary("2026-02-31", "start"), undefined);
  assert.equal(dayBoundary("", "end"), undefined);
  assert.equal(dayBoundary("05/03/2026", "end"), undefined);
  assert.equal(isRangeInverted("2026-03-06", "2026-03-05"), true);
  assert.equal(isRangeInverted("", "2026-03-05"), false);
});

test("export file names are safe and dated", () => {
  assert.equal(
    csvFilename("Contact us / Q&A", new Date(2026, 0, 9)),
    "contact-us-q-a-2026-01-09.csv",
  );
  assert.equal(
    csvFilename("   ", new Date(2026, 11, 31)),
    "submissions-2026-12-31.csv",
  );
  assert.equal(
    csvFilename("../../etc", new Date(2026, 0, 1)).includes("/"),
    false,
  );
});

test("the export grid uses form labels, keeps extra keys and optional form column", () => {
  const defs = new Map([
    [
      "o1",
      {
        name: "Lead form",
        fields: [
          { id: "a", label: "Name" },
          { id: "b", label: "Agree" },
        ],
      },
    ],
  ]);
  const rows = buildSubmissionRows(
    [
      {
        createdAt: "2026-01-01T00:00:00Z",
        objectId: "o1",
        data: { a: "=SUM(1)", b: true },
        score: 4,
        resultLabel: "High",
      },
      {
        createdAt: "2026-01-02T00:00:00Z",
        objectId: "o1",
        data: { a: "Bo", old: "x" },
        score: null,
        resultLabel: null,
      },
    ],
    defs,
    {
      submitted: "Submitted",
      form: "Form",
      score: "Score",
      result: "Result",
      removed: "Removed field",
    },
    words,
    true,
  );
  assert.deepEqual(rows[0], [
    "Submitted",
    "Form",
    "Name",
    "Agree",
    "Removed field",
    "Score",
    "Result",
  ]);
  assert.deepEqual(rows[1], [
    "2026-01-01T00:00:00Z",
    "Lead form",
    "=SUM(1)",
    "Yes",
    "",
    4,
    "High",
  ]);
  assert.deepEqual(rows[2], [
    "2026-01-02T00:00:00Z",
    "Lead form",
    "Bo",
    "",
    "x",
    null,
    "",
  ]);
  assert.match(toCsv(rows), /'=SUM\(1\)/);
});

test("a mapped answer shows its CRM field in the detail rows and the CSV header", () => {
  const defs = [
    { id: "a", label: "Phone number", mapped: "CRM: Phone" },
    { id: "b", label: "Notes" },
  ];
  const words = { yes: "Yes", no: "No", removed: "Removed" };
  const rows = describeAnswers({ a: "+1 555 0100", b: "hi" }, defs, words);
  assert.equal(rows[0]!.mapped, "CRM: Phone");
  assert.equal("mapped" in rows[1]!, false);
  const grid = buildSubmissionRows(
    [
      {
        createdAt: "2025-01-01",
        objectId: "o",
        data: { a: "+1 555 0100", b: "hi" },
        score: null,
        resultLabel: null,
      },
    ],
    new Map([["o", { name: "F", fields: defs }]]),
    { submitted: "S", form: "F", score: "Sc", result: "R", removed: "X" },
    words,
    false,
  );
  assert.deepEqual(grid[0]!.slice(1, 3), ["Phone number (CRM: Phone)", "Notes"]);
});
