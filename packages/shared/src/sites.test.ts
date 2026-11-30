import assert from "node:assert/strict";
import test from "node:test";
import {
  siteDocumentSchema,
  sanitizeVisitorValue,
  sanitizeVisitorData,
  scoreQuiz,
  siteSubmitDataSchema,
  siteFieldSchema,
  validateSiteAnswers,
  slugifySiteName,
  SITE_AREAS,
  type QuizTier,
} from "./schemas/sites.ts";
import {
  canPublishVersion,
  nextAvailableSiteSlug,
  publishedSitePath,
} from "./sites-publish.ts";
import { featureFlagSchema } from "./schemas/features.ts";

const tier = (label: string, min: number, max: number): QuizTier => ({
  label,
  min,
  max,
  message: "",
});

test("capture answers use configured field IDs and ignore undeclared answers", () => {
  const email = siteFieldSchema.parse({
    id: crypto.randomUUID(),
    type: "email",
    label: "Email",
    required: true,
  });
  const number = siteFieldSchema.parse({
    id: crypto.randomUUID(),
    type: "number",
    label: "Points",
  });
  const hidden = siteFieldSchema.parse({
    id: crypto.randomUUID(),
    type: "text",
    label: "Campaign",
    hidden: true,
    required: true,
  });
  const fields = [email, number, hidden];
  assert.equal(validateSiteAnswers(fields, { [email.id]: "invalid" }), null);
  assert.equal(
    validateSiteAnswers(fields, {
      [email.id]: "visitor@example.test",
      [number.id]: "NaN",
    }),
    null,
  );
  const result = validateSiteAnswers(fields, {
    [email.id]: "visitor@example.test",
    [number.id]: "4",
    email: "other@example.test",
    undeclared: 90,
  });
  assert.deepEqual(result, {
    data: { [email.id]: "visitor@example.test", [number.id]: 4 },
    email: "visitor@example.test",
  });
  assert.deepEqual(scoreQuiz(result!.data, [tier("High", 75, 100)]), {
    score: 4,
    label: null,
  });
  assert.equal(scoreQuiz({ [number.id]: 4.5 }, []).score, 5);
});

test("public site paths use workspace, kind and slug", () => {
  assert.equal(
    publishedSitePath("workspace", "blogs", "company"),
    "/s/workspace/blogs/company",
  );
});

test("generated page addresses avoid duplicates and fit the slug limit", () => {
  assert.equal(
    nextAvailableSiteSlug("step-2", [{ slug: "step-2" }, { slug: "step-2-2" }]),
    "step-2-3",
  );
  const base = "a".repeat(120);
  assert.equal(
    nextAvailableSiteSlug(`${base}-copy`, [{ slug: base }]),
    `${"a".repeat(118)}-2`,
  );
});

test("the 13 Sites flags are part of the workspace feature flags", () => {
  assert.equal(SITE_AREAS.length, 13);
  for (const area of SITE_AREAS) {
    assert.equal(featureFlagSchema.safeParse(area.flag).success, true);
  }
  assert.equal(featureFlagSchema.safeParse("notAFlag").success, false);
});

test("slugify produces stable lowercase slugs", () => {
  assert.equal(slugifySiteName("My Funnel 2026!"), "my-funnel-2026");
  assert.equal(slugifySiteName("  Über Sites  "), "uber-sites");
  assert.equal(slugifySiteName("!!!"), "item");
});

test("documents are discriminated by kind and reject a wrong version", () => {
  const document = {
    kind: "forms",
    version: 1,
    fields: [],
    slides: [],
    integrations: {
      embedType: "standard",
      cookieConsent: false,
      connections: [],
    },
    styles: {},
  };
  assert.equal(siteDocumentSchema.safeParse(document).success, true);
  assert.equal(
    siteDocumentSchema.safeParse({ ...document, version: 2 }).success,
    false,
  );
  assert.equal(
    siteDocumentSchema.safeParse({ ...document, kind: "unknown" }).success,
    false,
  );
});

test("visitor HTML is stripped before it is stored", () => {
  assert.equal(
    sanitizeVisitorValue(
      '<img src=x onerror="alert(1)">Hello &amp; <b>world</b>',
    ),
    "Hello & world",
  );
  assert.equal(sanitizeVisitorValue('A<script>alert("x")</script>B'), "AB");
  assert.equal(
    sanitizeVisitorValue("&lt;script&gt;alert(1)&lt;/script&gt;safe"),
    "safe",
  );
  assert.deepEqual(
    sanitizeVisitorData({ a: "<b>yes</b>", b: 3, c: true, d: null }),
    { a: "yes", b: 3, c: true, d: null },
  );
});

test("public submit data is bounded", () => {
  assert.equal(
    siteSubmitDataSchema.safeParse({ email: "a@b.test" }).success,
    true,
  );
  const tooMany: Record<string, string> = {};
  for (let index = 0; index < 101; index += 1) tooMany[`f${index}`] = "x";
  assert.equal(siteSubmitDataSchema.safeParse(tooMany).success, false);
  assert.equal(
    siteSubmitDataSchema.safeParse({ nested: { bad: true } }).success,
    false,
  );
});

test("quiz answers are scored into the matching tier", () => {
  const tiers = [
    tier("Low", 0, 39),
    tier("Medium", 40, 70),
    tier("High", 71, 100),
  ];
  assert.deepEqual(scoreQuiz({ q1: "25", q2: 10 }, tiers), {
    score: 35,
    label: "Low",
  });
  assert.deepEqual(scoreQuiz({ q1: 50 }, tiers), {
    score: 50,
    label: "Medium",
  });
  assert.deepEqual(scoreQuiz({ q1: 90 }, tiers), { score: 90, label: "High" });
  assert.deepEqual(scoreQuiz({ q1: 500 }, tiers), {
    score: 100,
    label: "High",
  });
});

test("publish only proceeds for the exact expected version", () => {
  assert.equal(canPublishVersion(3, 3), true);
  assert.equal(canPublishVersion(4, 3), false);
  assert.equal(canPublishVersion(3, 2.5), false);
});
