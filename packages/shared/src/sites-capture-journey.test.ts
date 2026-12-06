import assert from "node:assert/strict";
import test from "node:test";
import {
  scoreQuiz,
  siteFieldSchema,
  siteSlideSchema,
  type QuizTier,
} from "./schemas/sites.ts";
import {
  captureFieldFitsTarget,
  captureFieldsOnPath,
  captureMappedValues,
  captureMergeValues,
  captureResolvedSubmitMessage,
  captureTargetAccepts,
  captureTargetExists,
  captureUsesCustomValues,
  compileCaptureText,
  fillCaptureParts,
  injectCaptureCustomValues,
  injectCaptureDocumentCustomValues,
  resolveCaptureText,
  captureFinalSlide,
  captureSubmitMessage,
  captureJumpIssue,
  captureScoredAnswers,
  captureSlidePath,
  resolveCaptureJump,
  scoreCaptureDocument,
  scoreCaptureJourney,
  updateCaptureJump,
  validateCaptureJourney,
  type CaptureDocument,
} from "./sites-capture-journey.ts";

const ids = {
  a: "11111111-1111-4111-8111-111111111111",
  b: "22222222-2222-4222-8222-222222222222",
  c: "33333333-3333-4333-8333-333333333333",
  d: "44444444-4444-4444-8444-444444444444",
  missing: "99999999-9999-4999-8999-999999999999",
};

const field = (
  id: string,
  type: "text" | "email" | "number" | "select" = "text",
  extra: Record<string, unknown> = {},
) => siteFieldSchema.parse({ id, type, label: `Field ${id}`, ...extra });

const slide = (id: string, fieldIds: string[] = [], jumpTo: string | null = null) =>
  siteSlideSchema.parse({ id, title: `Slide ${id}`, fieldIds, jumpTo });

const form = (
  fields: ReturnType<typeof field>[],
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

test("a jump skips named slides, clearing it restores the linear path", () => {
  const slides = [slide(ids.a), slide(ids.b), slide(ids.c), slide(ids.d)];
  const jumped = [slide(ids.a, [], ids.c), slides[1]!, slides[2]!, slides[3]!];
  assert.deepEqual(captureSlidePath(jumped), [ids.a, ids.c, ids.d]);
  assert.equal(resolveCaptureJump(jumped, 0), 2);
  assert.equal(captureJumpIssue(jumped, 0), null);

  const cleared = updateCaptureJump(jumped, ids.a, null);
  assert.equal(cleared[0]!.jumpTo, null);
  assert.deepEqual(captureSlidePath(cleared), [ids.a, ids.b, ids.c, ids.d]);
  assert.equal(cleared.slice(1).every((item) => item.jumpTo === null), true);
});

test("backward, self and missing jumps fall forward and can be cleared", () => {
  const slides = [slide(ids.a), slide(ids.b), slide(ids.c)];
  const backward = updateCaptureJump(slides, ids.c, ids.a);
  assert.equal(backward[2]!.jumpTo, null);
  assert.equal(captureJumpIssue([slide(ids.a), slide(ids.b), slide(ids.c, [], ids.a)], 2), "notForward");
  assert.deepEqual(captureSlidePath([slide(ids.a), slide(ids.b), slide(ids.c, [], ids.a)]), [
    ids.a,
    ids.b,
    ids.c,
  ]);

  const self = updateCaptureJump(slides, ids.a, ids.a);
  assert.equal(self[0]!.jumpTo, null);
  const missing = [slide(ids.a, [], ids.missing), slides[1]!, slides[2]!];
  assert.equal(captureJumpIssue(missing, 0), "missing");
  assert.equal(resolveCaptureJump(missing, 0), null);
  assert.deepEqual(captureSlidePath(missing), [ids.a, ids.b, ids.c]);
  assert.equal(updateCaptureJump(slides, ids.missing, ids.c).length, 3);
});

test("next and back walk the same path without revisiting skipped slides", () => {
  const path = captureSlidePath([
    slide(ids.a, [], ids.c),
    slide(ids.b),
    slide(ids.c),
    slide(ids.d),
  ]);
  let position = 0;
  const next = () => {
    if (position < path.length - 1) position += 1;
  };
  const back = () => {
    if (position > 0) position -= 1;
  };
  next();
  assert.equal(path[position], ids.c);
  back();
  assert.equal(path[position], ids.a);
  next();
  next();
  assert.equal(path[position], ids.d);
  next();
  assert.equal(path[position], ids.d);
});

test("validation only requires fields on the visited path", () => {
  const first = field(ids.a, "email", { required: true });
  const skipped = field(ids.b, "text", { required: true });
  const last = field(ids.c, "number");
  const hidden = field(ids.d, "text", { hidden: true, required: true, queryKey: "campaign" });
  const document = form(
    [first, skipped, last, hidden],
    [
      slide(ids.a, [ids.a], ids.c),
      slide(ids.b, [ids.b]),
      slide(ids.c, [ids.c]),
    ],
  );
  const onPath = captureFieldsOnPath(document);
  assert.deepEqual(onPath.map((item) => item.id), [ids.a, ids.c, ids.d]);
  assert.equal(
    validateCaptureJourney(document, {
      [ids.a]: "visitor@example.test",
      [ids.c]: "4",
      [ids.d]: "spring",
    })?.data[ids.d],
    "spring",
  );
  assert.equal(validateCaptureJourney(document, { [ids.a]: "bad" }), null);
});

test("a required field on a skipped slide does not fail a submission", () => {
  const document = form(
    [
      field(ids.a, "text", { required: true }),
      field(ids.b, "text", { required: true }),
      field(ids.c, "text", { required: true }),
    ],
    [
      slide(ids.a, [ids.a], ids.c),
      slide(ids.b, [ids.b]),
      slide(ids.c, [ids.c]),
    ],
  );
  const ok = validateCaptureJourney(document, { [ids.a]: "x", [ids.c]: "y" });
  assert.deepEqual(ok?.data, { [ids.a]: "x", [ids.c]: "y" });
  // Answers for a skipped field are dropped, not stored.
  const extra = validateCaptureJourney(document, {
    [ids.a]: "x",
    [ids.b]: "skipped",
    [ids.c]: "y",
  });
  assert.equal(extra?.data[ids.b], undefined);
  // A required field on the path is still enforced.
  assert.equal(validateCaptureJourney(document, { [ids.a]: "x" }), null);
});

test("the submit message is the final slide's message on the visitor's path", () => {
  const withMessage = (id: string, message: string, jumpTo: string | null = null) =>
    siteSlideSchema.parse({
      id,
      title: `Slide ${id}`,
      fieldIds: [],
      jumpTo,
      submitMessage: message,
    });
  const document = form(
    [],
    [
      withMessage(ids.a, "first", ids.c),
      withMessage(ids.b, "skipped"),
      withMessage(ids.c, "third"),
      withMessage(ids.d, "last"),
    ],
  );
  assert.equal(captureFinalSlide(document)?.id, ids.d);
  assert.equal(captureSubmitMessage(document), "last");

  const jumpToEnd = form(
    [],
    [withMessage(ids.a, "first", ids.c), withMessage(ids.b, "skipped"), withMessage(ids.c, "end")],
  );
  assert.equal(captureSubmitMessage(jumpToEnd), "end");

  const emptyMessage = form([], [withMessage(ids.a, "first"), withMessage(ids.b, "")]);
  assert.equal(captureSubmitMessage(emptyMessage), "Thanks for your response.");
  assert.equal(captureSubmitMessage(form([], [])), "Thanks for your response.");
});

test("legacy documents without slide assignments still validate every field", () => {
  const document = form(
    [field(ids.a, "text", { required: true }), field(ids.b, "text")],
    [slide(ids.a), slide(ids.b)],
  );
  assert.deepEqual(
    captureFieldsOnPath(document).map((item) => item.id),
    [ids.a, ids.b],
  );
  assert.equal(validateCaptureJourney(document, {}), null);
});

const tiers: QuizTier[] = [
  { label: "Low", min: 0, max: 49, message: "Start with the basics." },
  { label: "High", min: 50, max: 100, message: "You are ready." },
];

test("capture scoring matches the shared quiz scorer and carries tier copy", () => {
  const data = {
    [ids.a]: 30,
    [ids.b]: "25",
    [ids.c]: "ignore me",
    [ids.d]: true,
  };
  const fields = [
    field(ids.a, "number"),
    field(ids.b, "select"),
    field(ids.c, "text"),
  ];
  const local = scoreCaptureJourney(data, fields, tiers);
  const server = scoreQuiz(captureScoredAnswers(form(fields, []), data), tiers);
  assert.deepEqual({ score: local.score, label: local.label }, server);
  assert.deepEqual(local, {
    score: 55,
    label: "High",
    message: "You are ready.",
  });
  assert.deepEqual(
    scoreCaptureJourney({ [ids.a]: 1000 }, fields, tiers),
    { score: 100, label: "High", message: "You are ready." },
  );
  assert.deepEqual(scoreCaptureJourney({ [ids.a]: -8 }, fields, tiers), {
    score: 0,
    label: "Low",
    message: "Start with the basics.",
  });
});

test("non-quiz documents have no scored result", () => {
  assert.deepEqual(scoreCaptureDocument(form([], []), {}), {
    score: null,
    label: null,
    message: "",
  });
  const quiz = {
    ...form([], []),
    kind: "quizzes",
    categories: [],
    tiers,
    resultPages: [],
    settings: {
      generatePdf: false,
      stickyContact: false,
      saveProgress: false,
      timezone: "UTC",
      gdprFont: false,
    },
  } as CaptureDocument;
  assert.deepEqual(scoreCaptureDocument(quiz, { [ids.a]: 60 }), {
    score: 0,
    label: "Low",
    message: "Start with the basics.",
  });
});

// ---------------------------------------------------------------------------
// Merge tokens and CRM field mapping

const baseField = {
  placeholder: "",
  shortLabel: "",
  queryKey: "",
  width: 100,
  required: false,
  hidden: false,
  options: [] as string[],
  alignment: "left",
  validation: "none",
};

test("old field and slide documents without the new keys keep parsing", () => {
  const field = siteFieldSchema.parse({
    id: ids.a,
    type: "text",
    label: "Name",
  });
  assert.equal("crmField" in field, false);
  assert.equal("helpText" in field, false);
  const slide = siteSlideSchema.parse({ id: ids.a, title: "One" });
  assert.equal("description" in slide, false);
  assert.equal(slide.submitMessage, "Thanks for your response.");
});

test("a field accepts a CRM target and help text, and stays strict", () => {
  const ok = siteFieldSchema.safeParse({
    id: ids.a,
    type: "email",
    label: "Email",
    crmField: "contact.email",
    helpText: "We never share it",
  });
  assert.equal(ok.success, true);
  for (const crmField of [
    "contact.source",
    "contact.Email",
    "custom_fields.",
    "custom_fields.Bad Slug",
    "custom_values.key",
    "email",
    "contact.email\n",
  ]) {
    assert.equal(
      siteFieldSchema.safeParse({ id: ids.a, type: "text", label: "x", crmField })
        .success,
      false,
      crmField,
    );
  }
  assert.equal(
    siteFieldSchema.safeParse({ id: ids.a, type: "text", label: "x", extra: 1 })
      .success,
    false,
  );
  assert.equal(
    siteFieldSchema.safeParse({
      id: ids.a,
      type: "text",
      label: "x",
      crmField: "custom_fields.company-size",
    }).success,
    true,
  );
});

test("compile resolves custom values now and leaves personal tokens pending", () => {
  const parts = compileCaptureText(
    "Hi {{contact.First_Name | there}}, {{custom_values.brand}} {{custom_fields.plan}} {{custom_values.gone | x}}{{nope.key | z}}{{contact.bogus}}",
    { brand: " Acme " },
  );
  assert.deepEqual(parts, [
    "Hi ",
    ["contact.first_name", "there"],
    ", Acme ",
    ["custom_fields.plan", null],
    " xz",
  ]);
  assert.equal(compileCaptureText("plain").length, 1);
  assert.deepEqual(compileCaptureText(""), []);
});

test("a custom value cannot inject a token into a later pass", () => {
  const out = resolveCaptureText(
    "{{custom_values.v}} {{contact.first_name | none}}",
    { v: "{{contact.first_name}} <b>" },
    { "contact.first_name": "Sam" },
  );
  assert.equal(out.includes("{{"), false);
  assert.ok(out.endsWith("Sam"));
  assert.equal(
    injectCaptureCustomValues("{{custom_values.v}}", { v: "{{x.y}}" }).includes(
      "{{",
    ),
    false,
  );
});

test("injecting custom values keeps contact and custom field tokens", () => {
  assert.equal(
    injectCaptureCustomValues(
      "{{custom_values.a}}|{{contact.email}}|{{custom_fields.s | f}}|{{custom_values.m | fb}}",
      { a: "A" },
    ),
    "A|{{contact.email}}|{{custom_fields.s | f}}|fb",
  );
});

test("fillCaptureParts prefers the answer, then the fallback, then nothing", () => {
  const parts = compileCaptureText(
    "{{contact.first_name | there}}/{{contact.last_name}}/{{custom_fields.x | f}}",
  );
  assert.equal(
    fillCaptureParts(parts, { "contact.first_name": "Sam" }),
    "Sam//f",
  );
  assert.equal(fillCaptureParts(parts, {}), "there//f");
  // Inherited properties are not values.
  assert.equal(fillCaptureParts(parts, Object.create({ "contact.first_name": "x" })), "there//f");
  // The embedded runtime copy behaves the same.
  const copy = new Function(`return ${fillCaptureParts.toString()}`)();
  assert.equal(copy(parts, { "contact.last_name": "Lee" }), "there/Lee/f");
});

test("mapped values come from the submitter's own answers, first field wins", () => {
  const fields = [
    { id: "a", crm: "contact.full_name" },
    { id: "b", crm: "contact.email" },
    { id: "c", crm: "contact.email" },
    { id: "d", crm: null },
    { id: "e", crm: "contact.phone" },
  ];
  const values = captureMergeValues(
    {
      a: "  Sam   van\u0000 Dyke ",
      b: "",
      c: "second@example.com",
      d: "ignored",
      e: true,
    },
    fields,
  );
  assert.deepEqual(values, {
    "contact.full_name": "Sam van Dyke",
    "contact.email": "second@example.com",
    "contact.first_name": "Sam",
    "contact.last_name": "van Dyke",
  });
  assert.deepEqual(
    captureMergeValues({ a: "Sam", b: "Lee" }, [
      { id: "a", crm: "contact.first_name" },
      { id: "b", crm: "contact.last_name" },
    ])["contact.full_name"],
    "Sam Lee",
  );
  assert.equal(
    captureMergeValues({ a: "x".repeat(500) }, [{ id: "a", crm: "contact.company" }])[
      "contact.company"
    ]!.length,
    200,
  );
  assert.equal(
    Object.hasOwn(
      captureMergeValues({ constructor: "x" }, [{ id: "constructor", crm: null }]),
      "constructor",
    ),
    false,
  );
});

const customFields = [
  { slug: "plan", type: "select", options: ["free", "pro"] },
  { slug: "seats", type: "number" },
  { slug: "since", type: "date" },
  { slug: "notes", type: "text" },
  { slug: "old", type: "text", archivedAt: "2025-01-01" },
];

test("mapping targets are checked against the real CRM fields", () => {
  assert.equal(captureTargetExists("contact.email", []), true);
  assert.equal(captureTargetExists("contact.source", []), false);
  assert.equal(captureTargetExists("custom_fields.plan", customFields), true);
  assert.equal(captureTargetExists("custom_fields.plan", []), false);
  assert.equal(captureTargetExists("custom_fields.old", customFields), false);
  assert.equal(captureTargetExists("custom_fields.nope", customFields), false);
  assert.equal(captureTargetAccepts("contact.email", "a@b.co", []), true);
  assert.equal(captureTargetAccepts("contact.email", "nope", []), false);
  assert.equal(captureTargetAccepts("contact.phone", "+1 (555) 010-0100", []), true);
  assert.equal(captureTargetAccepts("contact.phone", "call me", []), false);
  assert.equal(captureTargetAccepts("contact.date_of_birth", "1990-02-30", []), false);
  assert.equal(captureTargetAccepts("contact.date_of_birth", "1990-02-28", []), true);
  assert.equal(captureTargetAccepts("custom_fields.plan", "pro", customFields), true);
  assert.equal(captureTargetAccepts("custom_fields.plan", "gold", customFields), false);
  assert.equal(captureTargetAccepts("custom_fields.seats", "12", customFields), true);
  assert.equal(captureTargetAccepts("custom_fields.seats", "many", customFields), false);
  assert.equal(captureTargetAccepts("custom_fields.since", "2025-13-01", customFields), false);
  assert.equal(captureTargetAccepts("custom_fields.notes", "anything", customFields), true);
});

test("a mapping that fails server validation is dropped, not trusted", () => {
  const document = {
    kind: "forms",
    version: 1,
    fields: [
      { ...baseField, id: ids.a, type: "text", label: "N", crmField: "contact.first_name" },
      { ...baseField, id: ids.b, type: "text", label: "E", crmField: "contact.email" },
      { ...baseField, id: ids.c, type: "text", label: "P", crmField: "custom_fields.old" },
      { ...baseField, id: ids.d, type: "text", label: "S", crmField: "custom_fields.seats" },
    ],
    slides: [],
  } as unknown as CaptureDocument;
  assert.deepEqual(
    captureMappedValues(
      document,
      { [ids.a]: "Sam", [ids.b]: "not an email", [ids.c]: "x", [ids.d]: "lots" },
      customFields,
    ),
    {
      "contact.first_name": "Sam",
      "contact.full_name": "Sam",
    },
  );
});

test("the submit message resolves from workspace values and the submitter's answers only", () => {
  const document = {
    kind: "forms",
    version: 1,
    fields: [
      { ...baseField, id: ids.a, type: "text", label: "N", crmField: "contact.first_name" },
    ],
    slides: [
      {
        id: ids.b,
        title: "t",
        fieldIds: [ids.a],
        jumpTo: null,
        submitMessage:
          "Thanks {{contact.first_name | friend}} from {{custom_values.brand}}. {{contact.email | no email}}",
      },
    ],
  } as unknown as CaptureDocument;
  const mapped = captureMappedValues(document, { [ids.a]: "<b>Sam</b>" }, []);
  assert.equal(
    captureResolvedSubmitMessage(document, { brand: "Acme" }, mapped),
    "Thanks <b>Sam</b> from Acme. no email",
  );
  assert.equal(
    captureResolvedSubmitMessage(document, {}, {}),
    "Thanks friend from . no email",
  );
});

test("hidden mapped fields cannot flow into a capture confirmation message", () => {
  const document = {
    kind: "forms",
    version: 1,
    fields: [
      { ...baseField, id: ids.c, type: "text", label: "Internal", hidden: true, crmField: "contact.first_name" },
    ],
    slides: [
      { id: ids.d, title: "t", fieldIds: [ids.c], jumpTo: null, submitMessage: "Hello {{contact.first_name | friend}}" },
    ],
  } as unknown as CaptureDocument;
  const mapped = captureMappedValues(document, { [ids.c]: "Spoofed" }, []);
  assert.equal(captureResolvedSubmitMessage(document, {}, mapped), "Hello friend");
});

test("field types are matched to the CRM field they fill", () => {
  assert.equal(captureFieldFitsTarget("email", "contact.email", []), true);
  assert.equal(captureFieldFitsTarget("number", "contact.email", []), false);
  assert.equal(captureFieldFitsTarget("date", "contact.date_of_birth", []), true);
  assert.equal(captureFieldFitsTarget("text", "contact.date_of_birth", []), false);
  assert.equal(captureFieldFitsTarget("checkbox", "contact.company", []), false);
  assert.equal(captureFieldFitsTarget("number", "custom_fields.seats", customFields), true);
  assert.equal(captureFieldFitsTarget("date", "custom_fields.seats", customFields), false);
  assert.equal(captureFieldFitsTarget("select", "custom_fields.plan", customFields), true);
});

test("custom values are injected into every owner text, contact tokens stay", () => {
  const document = {
    kind: "quizzes",
    version: 1,
    fields: [{ ...baseField, id: ids.a, type: "text", label: "{{custom_values.brand}}?", helpText: "{{custom_values.brand}}" }],
    slides: [
      {
        id: ids.b,
        title: "{{custom_values.brand}}",
        fieldIds: [ids.a],
        jumpTo: null,
        submitMessage: "{{contact.first_name}}",
        description: "d {{custom_values.brand}}",
      },
    ],
    tiers: [{ label: "L", min: 0, max: 100, message: "{{custom_values.brand}} {{contact.email}}" }],
    categories: [],
    resultPages: [],
    settings: {},
  } as unknown as CaptureDocument;
  assert.equal(captureUsesCustomValues(document), true);
  const out = injectCaptureDocumentCustomValues(document, { brand: "Acme" });
  assert.equal(out.fields[0]!.label, "Acme?");
  assert.equal(out.fields[0]!.helpText, "Acme");
  assert.equal(out.slides[0]!.title, "Acme");
  assert.equal(out.slides[0]!.description, "d Acme");
  assert.equal(out.slides[0]!.submitMessage, "{{contact.first_name}}");
  assert.equal((out as { tiers: { message: string }[] }).tiers[0]!.message, "Acme {{contact.email}}");
  // The input is not mutated, and optional keys are not invented.
  assert.equal(document.slides[0]!.title, "{{custom_values.brand}}");
  const plain = {
    ...document,
    fields: [{ ...baseField, id: ids.a, type: "text", label: "x" }],
    slides: [{ id: ids.b, title: "t", fieldIds: [], jumpTo: null, submitMessage: "m" }],
    tiers: [],
  } as unknown as CaptureDocument;
  assert.equal(captureUsesCustomValues(plain), false);
  assert.equal("helpText" in injectCaptureDocumentCustomValues(plain, {}).fields[0]!, false);
});
