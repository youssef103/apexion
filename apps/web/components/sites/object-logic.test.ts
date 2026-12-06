import assert from "node:assert/strict";
import test from "node:test";
import type { BlogPost, SiteDocument } from "@systemcraft/shared";
import {
  countWords,
  duplicateBlogPost,
  htmlToText,
  matchesPostQuery,
  postStats,
  readingMinutes,
  retitlePost,
  uniquePostSlug,
} from "./blog-editor-logic";
import { createPage, pagesOf, setPageSeo, withPages } from "./object/document-helpers";
import {
  buildPublishChecklist,
  canPublishChecklist,
  linkedFormIds,
  linkedFormsFromRecords,
} from "./object/publish-checklist";
import {
  deriveSaveIndicator,
  isVersionConflict,
  shouldAutosave,
} from "./object/save-state";
import {
  seoCoverage,
  seoDescriptionState,
  seoTitleState,
  serpPreview,
} from "./object/seo-helpers";

import { isTextEditingTarget, resolveShortcut } from "./object/shortcuts";

import {
  isHttpUrl,
  isValidTimezone,
  webinarIssues,
  webinarStartMs,
  type WebinarDocument,
} from "./object/webinar-logic";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let counter = 0;
const id = () => uuid(++counter);

function post(over: Partial<BlogPost> = {}): BlogPost {
  return {
    id: id(),
    title: "Hello World",
    slug: "hello-world",
    content: "<p>Body text</p>",
    description: "A description",
    status: "draft",
    category: "General",
    author: "",
    keywords: [],
    coverImageKey: null,
    scheduledAt: null,
    seo: { title: "", description: "" },
    updatedAt: new Date(0).toISOString(),
    ...over,
  };
}

test("blog text helpers count words across scripts and compute reading time", () => {
  assert.equal(htmlToText("<p>One&nbsp;two</p><p>three &amp; four</p>"), "One two three & four");
  assert.equal(countWords("Don't stop-me now"), 3);
  assert.equal(countWords("مرحبا بالعالم الجميل"), 3);
  assert.equal(readingMinutes(0), 0);
  assert.equal(readingMinutes(1), 1);
  assert.equal(readingMinutes(401), 3);
  assert.deepEqual(postStats({ content: "<h2>Title</h2><p>a b c</p>" }), { words: 4, minutes: 1 });
});

test("post slugs stay unique and follow the title only while untouched", () => {
  const a = post({ id: id(), title: "Launch", slug: "launch" });
  const b = post({ id: id(), title: "Launch", slug: "launch-2" });
  assert.equal(uniquePostSlug("Launch", [a], b.id), "launch-2");
  assert.equal(uniquePostSlug("Launch", [a, b]), "launch-3");
  assert.equal(uniquePostSlug("!!!", []), "post");
  const followed = retitlePost(b, "Launch day", [a, b]);
  assert.equal(followed.slug, "launch-day");
  const manual = post({ title: "Launch", slug: "custom" });
  assert.equal(retitlePost(manual, "Other", [manual]).slug, "custom");
  const live = post({ title: "Launch", slug: "launch", status: "published" });
  assert.equal(retitlePost(live, "Other", [live]).slug, "launch");
});

test("duplicating a post makes a unique draft", () => {
  const original = post({ status: "published", title: "Hi", slug: "hi" });
  const copy = duplicateBlogPost(original, "(copy)", [original]);
  assert.notEqual(copy.id, original.id);
  assert.equal(copy.status, "draft");
  assert.equal(copy.slug, "hi-copy");
  assert.equal(matchesPostQuery(copy, "COPY"), true);
  assert.equal(matchesPostQuery(copy, "zzz"), false);
});

function funnel(steps: ReturnType<typeof createPage>[]): SiteDocument {
  return {
    kind: "funnels",
    version: 1,
    steps,
    splitTest: { enabled: false, control: "", variation: "" },
    settings: {},
  };
}

test("publish checklist flags blockers and warnings on funnels", () => {
  const empty = buildPublishChecklist(funnel([]));
  assert.deepEqual(empty.blockers.map((entry) => entry.code), ["noPages"]);

  const first = createPage("Landing", "landing", id);
  const second = createPage("Thanks", "landing", id);
  first.blocks.push(
    { id: id(), type: "button", content: "Go", settings: {} },
    { id: id(), type: "form", content: "", settings: {} },
  );
  const result = buildPublishChecklist(funnel([first, second]));
  const codes = result.issues.map((entry) => entry.code);
  assert.ok(result.blockers.some((entry) => entry.code === "duplicateSlug"));
  assert.ok(codes.includes("buttonWithoutLink"));
  assert.ok(codes.includes("formNotSelected"));
  assert.ok(codes.includes("unlinkedStep"));
  assert.ok(codes.includes("missingSeoTitle"));
  assert.equal(codes.filter((code) => code === "missingSeoDescription").length, 2);
  // the final step needs no outbound link
  assert.equal(
    result.issues.some((entry) => entry.code === "unlinkedStep" && entry.name === "Thanks"),
    false,
  );
});

test("step links, urls and form publication are understood", () => {
  const first = createPage("A", "a", id);
  const second = createPage("B", "b", id);
  const formId = id();
  first.blocks.push(
    { id: id(), type: "button", content: "Next", settings: { stepId: second.id } },
    { id: id(), type: "button", content: "Gone", settings: { stepId: uuid(999) } },
    { id: id(), type: "form", content: "", settings: { formId } },
  );
  let document = funnel([first, second]);
  document = setPageSeo(document as never, first.id, { title: "T", description: "D" });
  document = setPageSeo(document as never, second.id, { title: "T", description: "D" });
  assert.deepEqual(linkedFormIds(document), [formId]);
  const unknown = buildPublishChecklist(document, { forms: null });
  assert.equal(unknown.issues.some((entry) => entry.code === "formUnpublished"), false);
  const draftForm = buildPublishChecklist(document, {
    forms: new Map([[formId, { published: false }]]),
  });
  const codes = draftForm.issues.map((entry) => entry.code);
  assert.ok(codes.includes("formUnpublished"));
  assert.ok(codes.includes("brokenStepLink"));
  assert.equal(codes.includes("unlinkedStep"), false);
  const ready = buildPublishChecklist(document, {
    forms: new Map([[formId, { published: true }]]),
  });
  assert.deepEqual(ready.issues.map((entry) => entry.code), ["brokenStepLink"]);
});

test("linked form lookup treats missing or failed records as unpublished", () => {
  const statuses = linkedFormsFromRecords(
    ["published", "draft", "failed"],
    [
      { id: "published", status: "published", publishedVersion: 2 },
      { id: "draft", status: "draft", publishedVersion: null },
    ],
  );
  assert.deepEqual([...statuses], [
    ["published", { published: true }],
    ["draft", { published: false }],
    ["failed", { published: false }],
  ]);
});

test("publishing waits for linked form verification and blocks failed checks", () => {
  assert.equal(canPublishChecklist({ publishing: false, formsLoading: true, formsFailed: false, blockers: 0 }), false);
  assert.equal(canPublishChecklist({ publishing: false, formsLoading: false, formsFailed: true, blockers: 0 }), false);
  assert.equal(canPublishChecklist({ publishing: true, formsLoading: false, formsFailed: false, blockers: 0 }), false);
  assert.equal(canPublishChecklist({ publishing: false, formsLoading: false, formsFailed: false, blockers: 0 }), true);
});

test("blog checklist covers empty, duplicate and scheduled posts", () => {
  const one = post({ status: "published", content: "", description: "" });
  const two = post({ status: "published", slug: one.slug });
  const scheduled = post({ status: "scheduled", slug: "later" });
  const document: SiteDocument = {
    kind: "blogs",
    version: 1,
    domain: "",
    slug: "",
    metaDescription: "",
    posts: [one, two, scheduled],
  };
  const codes = buildPublishChecklist(document).issues.map((entry) => entry.code);
  assert.ok(codes.includes("postEmptyContent"));
  assert.ok(codes.includes("postMissingDescription"));
  assert.ok(codes.includes("postDuplicateSlug"));
  assert.ok(codes.includes("scheduledNotLive"));
  const none = buildPublishChecklist({ ...document, posts: [] } as SiteDocument);
  assert.deepEqual(none.issues.map((entry) => entry.code), ["noPublishedPosts"]);
});

test("page helpers keep documents immutable", () => {
  const page = createPage("Home", "home", id);
  const document = withPages(funnel([page]) as never, [page]);
  const next = setPageSeo(document, page.id, { title: "Hi" });
  assert.equal(pagesOf(next)[0]!.seo.title, "Hi");
  assert.equal(pagesOf(document)[0]!.seo.title, "");
});

test("save state helpers", () => {
  assert.equal(deriveSaveIndicator({ phase: "idle", dirty: false }), "saved");
  assert.equal(deriveSaveIndicator({ phase: "idle", dirty: true }), "unsaved");
  assert.equal(deriveSaveIndicator({ phase: "saving", dirty: true }), "saving");
  assert.equal(deriveSaveIndicator({ phase: "conflict", dirty: true }), "conflict");
  assert.equal(isVersionConflict({ code: "SITE_VERSION_CONFLICT" }), true);
  assert.equal(isVersionConflict(new Error("x")), false);
  const base = { enabled: true, dirty: true, phase: "idle" as const, nameValid: true, failedSnapshot: false };
  assert.equal(shouldAutosave(base), true);
  assert.equal(shouldAutosave({ ...base, phase: "conflict" }), false);
  assert.equal(shouldAutosave({ ...base, failedSnapshot: true }), false);
  assert.equal(shouldAutosave({ ...base, nameValid: false }), false);
  assert.equal(shouldAutosave({ ...base, enabled: false }), false);
});

test("seo helpers grade lengths and preview like a search result", () => {
  assert.equal(seoTitleState(""), "empty");
  assert.equal(seoTitleState("A solid page title"), "good");
  assert.equal(seoTitleState("x".repeat(80)), "long");
  assert.equal(seoDescriptionState("short one"), "short");
  const preview = serpPreview({ title: "", fallbackTitle: "Home", description: "d".repeat(200) });
  assert.equal(preview.title, "Home");
  assert.equal(preview.description.length, 160);
  assert.deepEqual(
    seoCoverage([
      { seo: { title: "a", description: "" } },
      { seo: { title: "", description: "b" } },
    ]),
    { total: 2, withTitle: 1, withDescription: 1 },
  );
});

test("keyboard shortcuts resolve and respect text fields", () => {
  const key = (k: string, extra: Partial<{ metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({
    key: k,
    metaKey: false,
    ctrlKey: true,
    shiftKey: false,
    altKey: false,
    ...extra,
  });
  assert.equal(resolveShortcut(key("s"), true), "save");
  assert.equal(resolveShortcut(key("S", { ctrlKey: false, metaKey: true }), false), "save");
  assert.equal(resolveShortcut(key("z"), false), "undo");
  assert.equal(resolveShortcut(key("z"), true), null);
  assert.equal(resolveShortcut(key("Z", { shiftKey: true }), false), "redo");
  assert.equal(resolveShortcut(key("y"), false), "redo");
  assert.equal(resolveShortcut(key("s", { ctrlKey: false }), false), null);
  assert.equal(resolveShortcut(key("s", { altKey: true }), false), null);
  assert.equal(isTextEditingTarget({ tagName: "input" }), true);
  assert.equal(isTextEditingTarget({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(isTextEditingTarget({ tagName: "BUTTON" }), false);
  assert.equal(isTextEditingTarget({ tagName: "DIV", isInDialog: true }), true);
  assert.equal(isTextEditingTarget(null), false);
});

const webinar = (over: Partial<WebinarDocument> = {}): WebinarDocument => ({
  kind: "webinars",
  version: 1,
  mode: "live",
  name: "Launch",
  timezone: "UTC",
  startsAt: "2030-01-01T10:00",
  recurring: false,
  registrationFormId: uuid(1),
  liveLink: "https://example.com/room",
  videoKey: null,
  template: "",
  ...over,
});

test("webinar timezone math and validation", () => {
  assert.equal(webinarStartMs("2030-01-01T10:00", "UTC"), Date.UTC(2030, 0, 1, 10));
  assert.equal(webinarStartMs("2030-01-01T10:00", "Asia/Tokyo"), Date.UTC(2030, 0, 1, 1));
  assert.equal(webinarStartMs("2030-07-01T10:00", "America/New_York"), Date.UTC(2030, 6, 1, 14));
  assert.equal(webinarStartMs("nope", "UTC"), null);
  assert.equal(webinarStartMs(null, "UTC"), null);
  assert.equal(isValidTimezone("Mars/Base"), false);
  assert.equal(isValidTimezone("Europe/Paris"), true);
  assert.equal(isHttpUrl("javascript:alert(1)"), false);
  assert.equal(isHttpUrl("https://zoom.us/j/1"), true);
});

test("webinar issues depend on mode", () => {
  const now = Date.UTC(2031, 0, 1);
  assert.deepEqual(webinarIssues(webinar(), 0), []);
  assert.deepEqual(webinarIssues(webinar(), now), ["startsAtPast"]);
  assert.deepEqual(
    webinarIssues(webinar({ startsAt: null, liveLink: "ftp://x", registrationFormId: null, name: "" }), 0),
    ["nameMissing", "startsAtMissing", "liveLinkInvalid", "registrationFormMissing"],
  );
  assert.deepEqual(webinarIssues(webinar({ mode: "on_demand", startsAt: null, liveLink: "" }), 0), []);
});
