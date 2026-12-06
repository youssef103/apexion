import assert from "node:assert/strict";
import test from "node:test";
import { buildMergeCatalog } from "@systemcraft/shared";
import {
  addCaptureField,
  addQuizTier,
  captureIssues,
  captureSlideFields,
  captureTargetOptions,
  setCaptureFieldTarget,
  changeCaptureFieldType,
  createCaptureField,
  resolveCaptureFieldPreview,
  deleteCaptureSlide,
  duplicateCaptureField,
  duplicateCaptureSlide,
  materializeAssignments,
  moveCaptureField,
  moveCaptureFieldToSlide,
  moveCaptureSlide,
  parseOptionLines,
  quizScoringSummary,
  quizTierCoverage,
  removeCaptureField,
  sanitizeQueryKey,
  setCaptureSlideJump,
  slideIdOfField,
  type CaptureDocument,
} from "./capture-editor-logic.ts";

const slide = (
  id: string,
  fieldIds: string[] = [],
  jumpTo: string | null = null,
) => ({
  id,
  title: `Slide ${id}`,
  fieldIds,
  jumpTo,
  submitMessage: "Thanks",
});

const form = (
  fields: ReturnType<typeof createCaptureField>[],
  slides: ReturnType<typeof slide>[],
): CaptureDocument =>
  ({
    kind: "forms",
    version: 1,
    fields,
    slides,
    integrations: {
      embedType: "standard",
      cookieConsent: false,
      connections: [],
    },
    styles: {},
  }) as CaptureDocument;

const quiz = (
  fields: ReturnType<typeof createCaptureField>[],
  tiers: { label: string; min: number; max: number; message: string }[],
): CaptureDocument =>
  ({
    kind: "quizzes",
    version: 1,
    fields,
    slides: [
      slide(
        "s1",
        fields.map((f) => f.id),
      ),
    ],
    categories: [],
    tiers,
    resultPages: [],
    settings: {},
  }) as unknown as CaptureDocument;

let counter = 0;
const makeId = () => `gen-${(counter += 1)}`;
const f = (
  id: string,
  type: Parameters<typeof createCaptureField>[1] = "text",
) => createCaptureField(id, type, `Field ${id}`);

test("legacy documents show every field on the first slide and materialize on edit", () => {
  const doc = form([f("a"), f("b")], [slide("s1"), slide("s2")]);
  assert.deepEqual(
    captureSlideFields(doc, "s1").map((x) => x.id),
    ["a", "b"],
  );
  assert.deepEqual(captureSlideFields(doc, "s2"), []);
  const next = materializeAssignments(doc);
  assert.deepEqual(next.slides[0]!.fieldIds, ["a", "b"]);
  assert.equal(materializeAssignments(next), next);
});

test("adding a field creates a first slide when none exists and assigns the field", () => {
  const doc = quiz([], []);
  const next = addCaptureField(doc, f("a", "select"), null, () => slide("s1"));
  assert.equal(next.slides.length, 1);
  assert.deepEqual(next.slides[0]!.fieldIds, ["a"]);
  assert.equal(slideIdOfField(next, "a"), "s1");
});

test("new fields land on the chosen slide, not the first, once assigned", () => {
  const doc = form([f("a")], [slide("s1", ["a"]), slide("s2")]);
  const next = addCaptureField(doc, f("b"), "s2", () => slide("x"));
  assert.deepEqual(next.slides[0]!.fieldIds, ["a"]);
  assert.deepEqual(next.slides[1]!.fieldIds, ["b"]);
  assert.deepEqual(
    captureSlideFields(next, "s2").map((x) => x.id),
    ["b"],
  );
});

test("removing a field clears every slide reference", () => {
  const doc = form([f("a"), f("b")], [slide("s1", ["a", "b"])]);
  const next = removeCaptureField(doc, "a");
  assert.deepEqual(
    next.fields.map((x) => x.id),
    ["b"],
  );
  assert.deepEqual(next.slides[0]!.fieldIds, ["b"]);
});

test("duplicating a field keeps order, clears the query key and uses a new id", () => {
  const source = { ...f("a"), queryKey: "utm_source", options: ["x"] };
  const doc = form([source, f("b")], [slide("s1", ["a", "b"])]);
  const next = duplicateCaptureField(
    doc,
    "a",
    "a2",
    (label) => `${label} copy`,
  );
  assert.deepEqual(
    next.fields.map((x) => x.id),
    ["a", "a2", "b"],
  );
  assert.deepEqual(next.slides[0]!.fieldIds, ["a", "a2", "b"]);
  const copy = next.fields[1]!;
  assert.equal(copy.queryKey, "");
  assert.equal(copy.label, "Field a copy");
  assert.notEqual(copy.options, source.options);
});

test("moving a field reorders both the slide list and the field list", () => {
  const doc = form([f("a"), f("b"), f("c")], [slide("s1")]);
  const down = moveCaptureField(doc, "a", 1);
  assert.deepEqual(down.slides[0]!.fieldIds, ["b", "a", "c"]);
  assert.deepEqual(
    down.fields.map((x) => x.id),
    ["b", "a", "c"],
  );
  assert.equal(moveCaptureField(down, "b", -1), down);
  assert.equal(moveCaptureField(down, "c", 1), down);
});

test("moving a field to another slide appends it there only", () => {
  const doc = form([f("a"), f("b")], [slide("s1", ["a", "b"]), slide("s2")]);
  const next = moveCaptureFieldToSlide(doc, "a", "s2");
  assert.deepEqual(next.slides[0]!.fieldIds, ["b"]);
  assert.deepEqual(next.slides[1]!.fieldIds, ["a"]);
  assert.equal(moveCaptureFieldToSlide(doc, "a", "nope"), doc);
});

test("deleting a slide hands its fields to a neighbour and clears jumps into it", () => {
  const doc = form(
    [f("a"), f("b"), f("c")],
    [slide("s1", ["a"], "s3"), slide("s2", ["b"]), slide("s3", ["c"])],
  );
  const next = deleteCaptureSlide(doc, "s3");
  assert.deepEqual(
    next.slides.map((s) => s.id),
    ["s1", "s2"],
  );
  assert.equal(next.slides[0]!.jumpTo, null);
  assert.deepEqual(next.slides[1]!.fieldIds, ["b", "c"]);
  const first = deleteCaptureSlide(doc, "s1");
  assert.deepEqual(first.slides[0]!.fieldIds, ["b", "a"]);
  const only = form([f("a")], [slide("s1")]);
  assert.equal(deleteCaptureSlide(only, "s1"), only);
});

test("duplicating a slide copies visible fields with new ids and no jump", () => {
  const hidden = { ...f("h"), hidden: true };
  const doc = form(
    [f("a"), hidden],
    [slide("s1", ["a", "h"], null), slide("s2")],
  );
  const next = duplicateCaptureSlide(doc, "s1", makeId, (t) => `${t} copy`);
  assert.equal(next.slides.length, 3);
  const copy = next.slides[1]!;
  assert.equal(copy.jumpTo, null);
  assert.equal(copy.fieldIds.length, 1);
  assert.equal(next.fields.length, 3);
  assert.equal(
    next.fields.some((x) => x.id === copy.fieldIds[0] && x.id !== "a"),
    true,
  );
  assert.equal(new Set(next.fields.map((x) => x.id)).size, 3);
});

test("reordering slides re-validates jumps so none point backward", () => {
  const doc = form(
    [f("a")],
    [slide("s1", ["a"], "s3"), slide("s2"), slide("s3")],
  );
  const moved = moveCaptureSlide(doc, "s3", -1);
  assert.deepEqual(
    moved.slides.map((s) => s.id),
    ["s1", "s3", "s2"],
  );
  assert.equal(moved.slides[0]!.jumpTo, "s3");
  const backward = moveCaptureSlide(doc, "s1", 1);
  assert.equal(backward.slides.find((s) => s.id === "s1")!.jumpTo, "s3");
  const cleared = moveCaptureSlide(
    form([f("a")], [slide("s1"), slide("s2", [], "s3"), slide("s3")]),
    "s3",
    -1,
  );
  assert.equal(cleared.slides.find((s) => s.id === "s2")!.jumpTo, null);
});

test("setting a backward jump stores a cleared jump", () => {
  const doc = form([f("a")], [slide("s1"), slide("s2")]);
  assert.equal(setCaptureSlideJump(doc, "s2", "s1").slides[1]!.jumpTo, null);
  assert.equal(setCaptureSlideJump(doc, "s1", "s2").slides[0]!.jumpTo, "s2");
});

test("type changes keep validation and options coherent", () => {
  const email = changeCaptureFieldType(f("a", "text"), "email");
  assert.equal(email.validation, "email");
  const back = changeCaptureFieldType(email, "text");
  assert.equal(back.validation, "none");
  const select = changeCaptureFieldType(
    { ...f("a"), options: ["x"] },
    "select",
  );
  assert.deepEqual(select.options, ["x"]);
  assert.deepEqual(changeCaptureFieldType(select, "number").options, []);
  const kept = changeCaptureFieldType(
    { ...f("a", "textarea"), validation: "phone" },
    "text",
  );
  assert.equal(kept.validation, "phone");
});

test("option text is trimmed, de-duplicated and capped", () => {
  assert.deepEqual(parseOptionLines(" a \n\n b\r\na\n  \n"), ["a", "b"]);
  assert.equal(parseOptionLines("x".repeat(300))[0]!.length, 120);
  assert.equal(
    parseOptionLines(Array.from({ length: 150 }, (_, i) => `o${i}`).join("\n"))
      .length,
    100,
  );
  assert.equal(sanitizeQueryKey("utm source!"), "utmsource");
});

test("issues report empty selects, orphan fields, bad jumps and skipped required fields", () => {
  const select = f("s", "select");
  const required = { ...f("r"), required: true };
  const doc = form(
    [select, required, f("o")],
    [slide("s1", ["s"], "s3"), slide("s2", ["r"]), slide("s3", [])],
  );
  const codes = captureIssues(doc).map((i) => i.code);
  assert.ok(codes.includes("selectNoOptions"));
  assert.ok(codes.includes("orphanField"));
  assert.ok(codes.includes("skippedRequired"));
  assert.ok(codes.includes("emptySlide"));
  assert.equal(codes.includes("jumpMissing"), false);
  const missing = captureIssues(form([f("a")], [slide("s1", ["a"], "gone")]));
  assert.ok(
    missing.some((i) => i.code === "jumpMissing" && i.severity === "error"),
  );
  assert.deepEqual(
    captureIssues(form([], [])).map((i) => i.code),
    ["noSlides", "noFields"],
  );
});

test("hidden fields need a query key and keys must be unique and valid", () => {
  const hidden = { ...f("h"), hidden: true };
  const a = { ...f("a"), queryKey: "ref", hidden: true };
  const b = { ...f("b"), queryKey: "ref", hidden: true };
  const bad = { ...f("c"), queryKey: "9 bad" };
  const codes = captureIssues(form([hidden, a, b, bad], [slide("s1")])).map(
    (i) => i.code,
  );
  assert.ok(codes.includes("hiddenNoKey"));
  assert.ok(codes.includes("duplicateKey"));
  assert.ok(codes.includes("invalidKey"));
});

test("tier coverage finds gaps, overlaps and inverted ranges", () => {
  const ok = quizTierCoverage([
    { label: "L", min: 0, max: 39, message: "" },
    { label: "M", min: 40, max: 70, message: "" },
    { label: "H", min: 71, max: 100, message: "" },
  ]);
  assert.deepEqual(ok, { gaps: [], overlaps: [], invalid: [] });
  const messy = quizTierCoverage([
    { label: "L", min: 0, max: 30, message: "" },
    { label: "M", min: 25, max: 50, message: "" },
    { label: "bad", min: 90, max: 10, message: "" },
  ]);
  assert.deepEqual(messy.gaps, [[51, 100]]);
  assert.deepEqual(messy.overlaps, [[25, 30]]);
  assert.deepEqual(messy.invalid, [2]);
  assert.deepEqual(
    addQuizTier([{ label: "L", min: 0, max: 39, message: "" }])[1],
    {
      label: "",
      min: 40,
      max: 100,
      message: "",
    },
  );
});

test("quiz summary explains which options carry points", () => {
  const dropdown = { ...f("q", "select"), options: ["0", "2", "5", "Maybe"] };
  const doc = quiz([dropdown, f("n", "number")], []);
  const summary = quizScoringSummary(doc);
  assert.deepEqual(summary, {
    selectFields: 1,
    numberFields: 1,
    scoredOptions: 3,
    unscoredOptions: 1,
    selectMax: 5,
  });
  const codes = captureIssues(
    quiz(
      [{ ...f("q", "select"), options: ["Yes", "No"] }],
      [{ label: "", min: 0, max: 100, message: "" }],
    ),
  ).map((i) => i.code);
  assert.ok(codes.includes("quizUnscoredOptions"));
  assert.ok(codes.includes("quizTierLabel"));
  assert.ok(
    captureIssues(quiz([f("t")], [])).some((i) => i.code === "quizNoScoring"),
  );
});

// ---------------------------------------------------------------------------
// CRM mapping and merge token checks

const slugField = {
  id: "cf1",
  slug: "company-size",
  name: "Company size",
  type: "number",
};
const mergeCatalog = (skip: ("custom_fields" | "custom_values")[] = []) => ({
  groups: buildMergeCatalog({
    customFields: [slugField],
    customValues: [{ key: "brand", name: "Brand", value: "Acme" }],
  }),
  customFields: [slugField],
  skipNamespaces: skip,
});

test("capture editor preview resolves sample merge fields in field copy", () => {
  const field = {
    ...createCaptureField("f1", "select", "{{contact.first_name}}"),
    placeholder: "{{custom_values.brand}}",
    helpText: "{{custom_fields.plan}}",
    options: ["{{contact.email}}"],
  };
  const resolved = resolveCaptureFieldPreview(field, (value) =>
    value
      .replace("{{contact.first_name}}", "Sam")
      .replace("{{custom_values.brand}}", "Acme")
      .replace("{{custom_fields.plan}}", "Plan")
      .replace("{{contact.email}}", "sam@example.com"),
  );
  assert.equal(resolved.label, "Sam");
  assert.equal(resolved.placeholder, "Acme");
  assert.equal(resolved.helpText, "Plan");
  assert.deepEqual(resolved.options, ["sam@example.com"]);
});

test("target options are the mappable contact fields and active custom fields", () => {
  const options = captureTargetOptions(mergeCatalog().groups);
  const ids = options.map((option) => option.id);
  assert.ok(ids.includes("contact.email"));
  assert.ok(ids.includes("custom_fields.company-size"));
  assert.equal(ids.includes("contact.source"), false);
  assert.equal(options.find((o) => o.id === "contact.email")?.labelKey, "email");
  assert.equal(
    options.find((o) => o.id === "custom_fields.company-size")?.label,
    "Company size",
  );
});

test("setting and clearing a target never leaves an undefined key behind", () => {
  const base = createCaptureField("f1", "text", "Name");
  const mapped = setCaptureFieldTarget(base, "contact.first_name");
  assert.equal(mapped.crmField, "contact.first_name");
  const cleared = setCaptureFieldTarget(mapped, null);
  assert.equal("crmField" in cleared, false);
  assert.equal("crmField" in base, false);
});

test("duplicating a field does not duplicate its CRM mapping", () => {
  const field = { ...createCaptureField("f1", "text", "Name"), crmField: "contact.first_name" };
  const document = form([field], [slide("s1", ["f1"])]);
  const copy = duplicateCaptureField(document, "f1", "f2", (l) => `${l} 2`);
  assert.equal("crmField" in copy.fields[1]!, false);
  assert.equal(copy.fields[0]!.crmField, "contact.first_name");
});

test("a personal token nothing fills is flagged once, a mapped one is not", () => {
  const field = createCaptureField("f1", "text", "Name");
  const slides = [
    {
      ...slide("s1", ["f1"]),
      submitMessage: "Hi {{contact.first_name | there}} {{contact.first_name}}",
    },
  ];
  const unmapped = captureIssues(form([field], slides), mergeCatalog());
  assert.equal(unmapped.filter((i) => i.code === "unmappedToken").length, 1);
  const mapped = captureIssues(
    form([{ ...field, crmField: "contact.first_name" }], slides),
    mergeCatalog(),
  );
  assert.equal(mapped.some((i) => i.code === "unmappedToken"), false);
  // A full name answer fills the first name too.
  const full = captureIssues(
    form([{ ...field, crmField: "contact.full_name" }], slides),
    mergeCatalog(),
  );
  assert.equal(full.some((i) => i.code === "unmappedToken"), false);
  // Without a catalog the unmapped check still works.
  assert.ok(captureIssues(form([field], slides)).some((i) => i.code === "unmappedToken"));
});

test("unknown and malformed tokens are reported against the catalog", () => {
  const field = createCaptureField("f1", "text", "Hi {{custom_values.nope}} {{first_name}}");
  const document = form([field], [slide("s1", ["f1"])]);
  const codes = captureIssues(document, mergeCatalog()).map((i) => i.code);
  assert.ok(codes.includes("unknownToken"));
  assert.ok(codes.includes("malformedToken"));
  // A list that could not load is not judged.
  assert.equal(
    captureIssues(document, mergeCatalog(["custom_values"])).some(
      (i) => i.code === "unknownToken",
    ),
    false,
  );
  // Known custom values are fine, and no catalog means no judgement.
  const known = form(
    [createCaptureField("f1", "text", "From {{custom_values.brand}}")],
    [slide("s1", ["f1"])],
  );
  assert.equal(captureIssues(known, mergeCatalog()).some((i) => i.code === "unknownToken"), false);
  assert.equal(captureIssues(document).some((i) => i.code === "unknownToken"), false);
});

test("mapping checks: missing custom field, duplicate target, wrong type", () => {
  const a = { ...createCaptureField("a", "text", "A"), crmField: "contact.company" };
  const b = { ...createCaptureField("b", "text", "B"), crmField: "contact.company" };
  const gone = { ...createCaptureField("c", "text", "C"), crmField: "custom_fields.deleted" };
  const wrong = { ...createCaptureField("d", "checkbox", "D"), crmField: "contact.job_title" };
  const ok = { ...createCaptureField("e", "number", "E"), crmField: "custom_fields.company-size" };
  const document = form([a, b, gone, wrong, ok], [slide("s1", ["a", "b", "c", "d", "e"])]);
  const issues = captureIssues(document, mergeCatalog());
  const of = (code: string) => issues.filter((i) => i.code === code).map((i) => i.fieldId);
  assert.deepEqual(of("mappingDuplicate"), ["a", "b"]);
  assert.deepEqual(of("mappingUnknownTarget"), ["c"]);
  assert.deepEqual(of("mappingTypeMismatch"), ["d"]);
  // Custom fields that could not load are not judged.
  const skipped = captureIssues(document, mergeCatalog(["custom_fields"]));
  assert.equal(skipped.some((i) => i.code === "mappingUnknownTarget"), false);
});

test("documents without any token or mapping get the same checks as before", () => {
  const document = form(
    [createCaptureField("f1", "text", "Name")],
    [slide("s1", ["f1"])],
  );
  assert.deepEqual(captureIssues(document, mergeCatalog()), captureIssues(document));
});
