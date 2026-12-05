import assert from "node:assert/strict";
import test from "node:test";
import {
  scoreQuiz,
  siteFieldSchema,
  siteSlideSchema,
  type QuizTier,
} from "./schemas/sites.ts";
import {
  captureFieldsOnPath,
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
