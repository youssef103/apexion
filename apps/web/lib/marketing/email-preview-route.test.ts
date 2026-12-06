import assert from "node:assert/strict";
import test from "node:test";
import {
  encodeEmailTemplateDocument,
  renderEmailTemplateBlocks,
  type EmailTemplateDocument,
  type MergeContext,
} from "@systemcraft/shared";
import {
  handleEmailPreviewRequest,
  parseSample,
  type EmailPreviewDeps,
  type EmailPreviewTemplate,
} from "./email-preview-route.ts";

const WS_A = "00000000-0000-4000-8000-0000000000a1";
const WS_B = "00000000-0000-4000-8000-0000000000b2";
const T_A = "00000000-0000-4000-8000-000000000001";
const T_B = "00000000-0000-4000-8000-000000000002";
const T_LEGACY = "00000000-0000-4000-8000-000000000003";
const CONTACT = "00000000-0000-4000-8000-0000000000c1";

const document: EmailTemplateDocument = {
  version: 1,
  blocks: [
    {
      id: "b1",
      type: "text",
      text: "Hello {{contact.full_name | there}}",
      align: "left",
      color: null,
    },
  ],
} as unknown as EmailTemplateDocument;

const templates: EmailPreviewTemplate[] = [
  {
    id: T_A,
    workspaceId: WS_A,
    name: "Welcome",
    subject: "Hi {{contact.full_name | friend}}",
    html: encodeEmailTemplateDocument(
      renderEmailTemplateBlocks(document),
      document,
    ),
  },
  {
    id: T_B,
    workspaceId: WS_B,
    name: "Secret",
    subject: "Other",
    html: "<p>other workspace</p>",
  },
  {
    id: T_LEGACY,
    workspaceId: WS_A,
    name: "Legacy",
    subject: "Legacy",
    html: '<p>ok</p><script>alert(1)</script><img src=x onerror="alert(1)"><a href="javascript:alert(1)">x</a>',
  },
];

function deps(overrides: Partial<EmailPreviewDeps> = {}) {
  const calls = {
    template: [] as string[],
    merge: [] as (string | undefined)[],
    rate: [] as string[],
  };
  const value: EmailPreviewDeps = {
    getSessionUser: async () => ({ id: "user-1" }),
    resolveWorkspaceId: async () => WS_A,
    getFeatures: async () => ({ marketingEmails: true }),
    rateLimitedMessage: async () => "Too many previews.",
    checkRateLimit: async ({ workspaceId }) => {
      calls.rate.push(workspaceId);
      return { allowed: true, retryAfterMs: 0 };
    },
    getTemplate: async (workspaceId, id) => {
      calls.template.push(`${workspaceId}:${id}`);
      return (
        templates.find(
          (item) => item.id === id && item.workspaceId === workspaceId,
        ) ?? null
      );
    },
    loadMergeContext: async ({ sampleContactId }): Promise<MergeContext> => {
      calls.merge.push(sampleContactId);
      return {
        contact: { name: sampleContactId ? "Real <Person>" : "Alex Morgan" },
      };
    },
    chrome: async ({ sampleName }) => ({
      title: "Email preview",
      label: "Preview",
      note: sampleName ? `Filled with ${sampleName}` : "Sample data",
      dir: "ltr",
    }),
    ...overrides,
  };
  return Object.assign(value, { calls });
}

const get = (id: string, query = "") =>
  new Request(`https://app.test/api/marketing/email-preview/${id}${query}`);

test("signed-out callers get 401 and nothing is loaded", async () => {
  const d = deps({ getSessionUser: async () => null });
  const res = await handleEmailPreviewRequest(get(T_A), T_A, d);
  assert.equal(res.status, 401);
  assert.deepEqual(d.calls.template, []);
  assert.deepEqual(d.calls.rate, []);
});

test("only valid, authorized previews consume rate-limit budget", async () => {
  const d = deps({
    checkRateLimit: async ({ workspaceId }) => {
      d.calls.rate.push(workspaceId);
      return { allowed: false, retryAfterMs: 1_500 };
    },
  });
  const malformed = await handleEmailPreviewRequest(get("nope"), "nope", d);
  const denied = await handleEmailPreviewRequest(get(T_A), T_A, d);
  assert.equal(malformed.status, 404);
  assert.equal(denied.status, 429);
  assert.equal(denied.headers.get("retry-after"), "2");
  assert.deepEqual(d.calls.rate, [WS_A]);
});

test("a template of another workspace looks exactly like a missing one", async () => {
  const d = deps();
  const foreign = await handleEmailPreviewRequest(get(T_B), T_B, d);
  const missing = await handleEmailPreviewRequest(
    get("00000000-0000-4000-8000-0000000000ff"),
    "00000000-0000-4000-8000-0000000000ff",
    d,
  );
  const malformed = await handleEmailPreviewRequest(get("nope"), "nope", d);
  for (const res of [foreign, missing, malformed]) {
    assert.equal(res.status, 404);
    assert.equal(await res.clone().text(), "Not found");
  }
  assert.deepEqual(
    [...foreign.headers].sort(),
    [...missing.headers].sort(),
  );
  // The lookup is always scoped to the session's workspace.
  assert.ok(d.calls.template.every((entry) => entry.startsWith(`${WS_A}:`)));
});

test("a workspace id in the query string is ignored", async () => {
  const d = deps();
  const res = await handleEmailPreviewRequest(
    get(T_B, `?workspaceId=${WS_B}&workspace=${WS_B}`),
    T_B,
    d,
  );
  assert.equal(res.status, 404);
});

test("no workspace, or the email area switched off, is a plain 404", async () => {
  const none = await handleEmailPreviewRequest(
    get(T_A),
    T_A,
    deps({ resolveWorkspaceId: async () => null }),
  );
  const off = await handleEmailPreviewRequest(
    get(T_A),
    T_A,
    deps({ getFeatures: async () => ({ marketingEmails: false }) }),
  );
  assert.equal(none.status, 404);
  assert.equal(off.status, 404);
});

test("serves private, uncacheable, scriptless HTML", async () => {
  const res = await handleEmailPreviewRequest(get(T_A), T_A, deps());
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /^text\/html/);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.match(res.headers.get("x-robots-tag") ?? "", /noindex/);
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  const csp = res.headers.get("content-security-policy") ?? "";
  assert.match(csp, /default-src 'none'/);
  assert.ok(!/script-src|unsafe-eval/.test(csp));
  assert.match(csp, /sandbox allow-popups allow-popups-to-escape-sandbox/);
  assert.ok(!/allow-scripts|allow-same-origin/.test(csp));
});

test("renders the stored design with merge fields filled and a banner outside the email", async () => {
  const res = await handleEmailPreviewRequest(get(T_A), T_A, deps());
  const html = await res.text();
  assert.match(html, /Hello Alex Morgan/);
  assert.ok(!html.includes("{{"));
  assert.match(html, /<title>Hi Alex Morgan<\/title>/);
  assert.ok(html.indexOf("sc-pv-bar") < html.indexOf("Hello Alex Morgan"));
  assert.ok(!html.includes("systemcraft-blocks"));
});

test("a chosen sample contact is loaded through the workspace-scoped loader and escaped", async () => {
  const d = deps();
  const res = await handleEmailPreviewRequest(
    get(T_A, `?sample=${CONTACT}`),
    T_A,
    d,
  );
  assert.deepEqual(d.calls.merge, [CONTACT]);
  const html = await res.text();
  assert.match(html, /Hello Real &lt;Person&gt;/);
  assert.match(html, /Filled with Real &lt;Person&gt;/);
});

test("the sample parameter is validated", async () => {
  assert.deepEqual(parseSample(null), { ok: true });
  assert.deepEqual(parseSample("generic"), { ok: true });
  assert.deepEqual(parseSample(CONTACT), { ok: true, contactId: CONTACT });
  for (const bad of ["1", "../x", `${CONTACT}x`, "<script>", "GENERIC "]) {
    assert.deepEqual(parseSample(bad), { ok: false });
  }
  const d = deps();
  const res = await handleEmailPreviewRequest(get(T_A, "?sample=1%27"), T_A, d);
  assert.equal(res.status, 400);
  assert.deepEqual(d.calls.merge, []);
});

test("stored HTML is sanitized before it is served", async () => {
  const res = await handleEmailPreviewRequest(get(T_LEGACY), T_LEGACY, deps());
  const html = await res.text();
  assert.match(html, /<p>ok<\/p>/);
  assert.ok(!/<script|onerror|javascript:/i.test(html));
});
