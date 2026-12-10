import assert from "node:assert/strict";
import test from "node:test";
import type { SiteObjectRecord } from "@systemcraft/db";
import { siteDocumentSchema } from "@systemcraft/shared";

type Mock = { mock: { module: (name: string, options: object) => unknown } };

const workspaceId = "00000000-0000-4000-8000-000000000001";
const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function makeObject(kind: SiteObjectRecord["kind"]): SiteObjectRecord {
  return {
    id: uuid(2),
    workspaceId,
    kind,
    name: "Test site",
    slug: "test-site",
    folderId: null,
    status: "draft",
    document: null,
    version: 1,
    publishedVersion: null,
    revision: 1,
    submitTokenHash: "test",
    createdAt: "2026-12-04T00:00:00Z",
    updatedAt: "2026-12-04T00:00:00Z",
    stepCount: 1,
  } as SiteObjectRecord;
}

// `snapshot.ts` is imported once and keeps the first mock's functions, so every
// mock reads its data from this shared state instead of closing over a test.
const db: {
  board: unknown;
  timer: unknown;
  /** Colours `findCountdownBrandColors` returns, with the board id it was asked for. */
  brandColors: unknown;
  brandColorCalls: (string | null)[];
  forms: Record<string, { record: unknown; document: unknown }>;
  customValues: {
    key: string;
    name: string;
    value: string;
    folderName: string | null;
  }[];
  customValueReads: number;
  widgets: string[];
} = {
  board: null,
  timer: null,
  brandColors: null,
  brandColorCalls: [],
  forms: {},
  customValues: [],
  customValueReads: 0,
  widgets: [],
};

function mockDb(t: Mock, state: Partial<typeof db> = {}) {
  db.board = state.board ?? null;
  db.timer = state.timer ?? null;
  db.brandColors = state.brandColors ?? null;
  db.brandColorCalls = [];
  db.forms = state.forms ?? {};
  db.customValues = state.customValues ?? [];
  db.customValueReads = 0;
  db.widgets = state.widgets ?? [];
  t.mock.module("@systemcraft/db", {
    namedExports: {
      getBrandBoard: () => db.board,
      getCalendarWidget: (_ws: string, id: string) =>
        db.widgets.includes(id) ? { id } : null,
      getCountdownTimer: () => db.timer,
      findCountdownBrandColors: (_ws: string, boardId: string | null) => {
        db.brandColorCalls.push(boardId);
        return db.brandColors;
      },
      getPublishedSiteDocument: (_ws: string, id: string) =>
        db.forms[id]?.document ?? null,
      getSiteObject: (_ws: string, id: string) => db.forms[id]?.record ?? null,
      listCustomValues: () => {
        db.customValueReads += 1;
        return db.customValues;
      },
    },
  });
}

/** Renders a document with an empty database, returning the page snapshots. */
async function publish(
  t: Mock,
  input: unknown,
  state: Partial<typeof db> = {},
) {
  mockDb(t, state);
  const { renderSnapshots } = await import("./snapshot.ts");
  const document = siteDocumentSchema.parse(input);
  return renderSnapshots(
    workspaceId,
    makeObject(document.kind === "funnels" ? "funnels" : "websites"),
    document,
  );
}

function websiteWith(blocks: object[], settings: Record<string, string> = {}) {
  return {
    kind: "websites",
    version: 1,
    settings,
    pages: [{ id: uuid(1), name: "Home", slug: "home", blocks }],
  };
}

function styleBlock(html: string): string {
  const match = /<style>([\s\S]*?)<\/style>/.exec(html);
  assert.ok(match, "page has a style block");
  return match[1]!;
}

test("pages publish only their blocks; retired visual markup is never rendered", async (t) => {
  const visual = {
    enabled: true,
    preset: "webpage",
    html: '<h1 id="hero">Visual page</h1>',
    css: "#hero{color:green}",
  };
  const [visualPage, blockPage] = await publish(t, {
    kind: "websites",
    version: 1,
    pages: [
      { id: uuid(3), name: "Visual", slug: "visual", visual },
      {
        id: uuid(4),
        name: "Blocks",
        slug: "blocks",
        visual: { ...visual, enabled: false },
        blocks: [{ id: uuid(5), type: "heading", content: "Block page" }],
      },
    ],
  });
  assert.ok(visualPage && blockPage);
  // The retired visual editor content never reaches a snapshot.
  assert.doesNotMatch(visualPage.html, /<iframe|srcdoc|Visual page|#hero/);
  assert.match(visualPage.html, /<h1>Visual<\/h1>/);
  assert.match(blockPage.html, /<h2>Block page<\/h2>/);
  assert.doesNotMatch(blockPage.html, /<iframe|Visual page/);
});

test("section layouts publish with their columns, styling and spacers", async (t) => {
  const [page] = await publish(t, {
    kind: "websites",
    version: 1,
    pages: [
      {
        id: uuid(101),
        name: "Home",
        slug: "home",
        // Stale flat list left over from before sections existed.
        blocks: [
          { id: uuid(102), type: "heading", content: "Stale flat block" },
        ],
        sections: [
          {
            id: uuid(103),
            name: "Hero",
            settings: {
              background: "#112233",
              paddingY: "48",
              gap: "16",
              color: "red;x",
            },
            columns: [
              {
                id: uuid(104),
                blocks: [{ id: uuid(105), type: "heading", content: "Left" }],
              },
              {
                id: uuid(106),
                blocks: [
                  { id: uuid(107), type: "spacer", settings: { height: "40" } },
                  { id: uuid(108), type: "text", content: "Right" },
                ],
              },
            ],
          },
        ],
      },
    ],
  });
  assert.ok(page);
  assert.match(page.html, /class="site-columns" style="--cols:2"/);
  assert.match(page.html, /<h2>Left<\/h2>/);
  assert.match(page.html, /<p>Right<\/p>/);
  assert.match(
    page.html,
    /<div class="sc-b-[0-9a-z]+" aria-hidden="true"><\/div>/,
  );
  assert.match(page.html, /height:40px/);
  assert.match(
    page.html,
    /\.site-content \.site-section\.sc-s-[0-9a-z]+\{background-color:#112233;padding-block:48px;--gap:16px\}/,
  );
  assert.match(page.html, /class="site-section sc-s-[0-9a-z]+ is-styled"/);
  assert.doesNotMatch(page.html, /Stale flat block/);
  // Unsafe colour values never reach the page.
  assert.doesNotMatch(page.html, /red;x/);
});

test("responsive overrides publish as media queries; hidden becomes display:none", async (t) => {
  const [page] = await publish(
    t,
    websiteWith([
      {
        id: uuid(10),
        type: "text",
        content: "Hello",
        settings: {
          color: "#112233",
          padding: "24px",
          "tablet.padding": "16px",
          "phone.padding": "8px",
          "phone.hidden": "1",
          "phone.fontSize": "14px",
        },
      },
    ]),
  );
  assert.ok(page);
  const css = styleBlock(page.html);
  const cls = /<p class="(sc-b-[0-9a-z]+)">Hello<\/p>/.exec(page.html)?.[1];
  assert.ok(cls);
  assert.doesNotMatch(page.html, /<p[^>]* style=/);
  assert.ok(css.includes(`.site-content .${cls}{color:#112233;padding:24px}`));
  assert.ok(
    css.includes(
      `@media (max-width:820px){.site-content .${cls}{padding:16px}}`,
    ),
  );
  assert.ok(
    css.includes(
      `@media (max-width:640px){.site-content .${cls}{font-size:14px;padding:8px;display:none}}`,
    ),
  );
  assert.ok(css.indexOf("max-width:820px") < css.indexOf("max-width:640px"));
});

test("invalid and hostile style values are dropped, never published", async (t) => {
  const hostile = {
    color: "red;x",
    background: "url(javascript:alert(1))",
    fontSize: "expression(alert(1))",
    padding: "1px;} body{display:none",
    margin: "</style><script>alert(1)</script>",
    radius: "999px",
    width: "500",
    align: "center;x",
    "tablet.color": "expression(alert(1))",
    "phone.background": "url(//evil.example/x)",
    "phone.hidden": "yes",
  };
  const [page] = await publish(
    t,
    websiteWith(
      [
        { id: uuid(11), type: "text", content: "A", settings: hostile },
        { id: uuid(12), type: "heading", content: "B", settings: hostile },
      ],
      { "global.accent": "red;x", "global.font": "Papyrus;}" },
    ),
  );
  assert.ok(page);
  const css = styleBlock(page.html);
  assert.doesNotMatch(css, /red;x|javascript|expression|evil|<script|Papyrus/i);
  assert.doesNotMatch(css, /body\{display:none/);
  // No styled class was emitted for blocks with no valid style.
  assert.match(page.html, /<p>A<\/p>/);
  assert.match(page.html, /<h2>B<\/h2>/);
  assert.doesNotMatch(page.html, /sc-b-/);
  assert.equal((page.html.match(/<script>alert/g) ?? []).length, 0);
});

test("section backgroundImage and minHeight publish; unsafe urls do not", async (t) => {
  const section = (n: number, settings: Record<string, string>) => ({
    id: uuid(n),
    name: "S",
    settings,
    columns: [{ id: uuid(n + 1), blocks: [] }],
  });
  const [page] = await publish(t, {
    kind: "websites",
    version: 1,
    pages: [
      {
        id: uuid(1),
        name: "Home",
        slug: "home",
        sections: [
          section(20, {
            backgroundImage: "https://cdn.example.com/hero.jpg",
            minHeight: "480",
            "phone.minHeight": "240",
          }),
          section(30, { backgroundImage: "javascript:alert(1)" }),
          section(40, {
            backgroundImage: 'https://x.example.com/a.jpg");color:red',
          }),
          section(50, { backgroundImage: "/media/local.jpg" }),
        ],
      },
    ],
  });
  assert.ok(page);
  const css = styleBlock(page.html);
  assert.match(
    css,
    /background-image:url\("https:\/\/cdn\.example\.com\/hero\.jpg"\);background-size:cover;background-position:center;min-height:480px\}/,
  );
  assert.match(css, /@media \(max-width:640px\)\{[^}]*min-height:240px/);
  assert.match(css, /background-image:url\("\/media\/local\.jpg"\)/);
  assert.doesNotMatch(css, /javascript|color:red/);
  assert.equal((css.match(/background-image/g) ?? []).length, 2);
});

test("testimonial block renders quote, author, role and a safe avatar", async (t) => {
  const [page] = await publish(
    t,
    websiteWith([
      {
        id: uuid(60),
        type: "testimonial",
        content: 'Great <b>service</b> & "fast"',
        settings: {
          author: "Ada <script>alert(1)</script>",
          role: "CTO, Acme",
          avatar: "https://cdn.example.com/ada.png",
        },
      },
      {
        id: uuid(61),
        type: "testimonial",
        content: "No avatar",
        settings: { author: "Bob", avatar: "javascript:alert(1)" },
      },
    ]),
  );
  assert.ok(page);
  assert.match(
    page.html,
    /<figure class="testimonial"><blockquote><p>Great &lt;b&gt;service&lt;\/b&gt; &amp; &quot;fast&quot;<\/p><\/blockquote><figcaption><img class="testimonial-avatar" src="https:\/\/cdn\.example\.com\/ada\.png" alt="" loading="lazy"><span><strong>Ada &lt;script&gt;alert\(1\)&lt;\/script&gt;<\/strong><span class="testimonial-role">CTO, Acme<\/span>/,
  );
  assert.doesNotMatch(page.html, /<script>alert|<b>service|javascript:/);
  assert.match(page.html, /<p>No avatar<\/p>[\s\S]*<strong>Bob<\/strong>/);
});

test("faq block renders details/summary with escaped text", async (t) => {
  const [page] = await publish(
    t,
    websiteWith([
      {
        id: uuid(62),
        type: "faq",
        content:
          "What is <this>?\nA thing.\nAnd more.\n\nSecond question?\nYes & no.\n\n\n",
        settings: { padding: "8px" },
      },
      { id: uuid(63), type: "faq", content: "  \n\n" },
    ]),
  );
  assert.ok(page);
  assert.match(
    page.html,
    /<div class="faq sc-b-[0-9a-z]+"><details><summary>What is &lt;this&gt;\?<\/summary><p>A thing\.<\/p><p>And more\.<\/p><\/details><details><summary>Second question\?<\/summary><p>Yes &amp; no\.<\/p><\/details><\/div>/,
  );
  // The empty FAQ renders nothing.
  assert.equal((page.html.match(/class="faq/g) ?? []).length, 1);
});

test("logos block renders at most eight safe images with alt text", async (t) => {
  const urls = [
    "https://cdn.example.com/acme.png Acme Inc",
    "javascript:alert(1)",
    "http://insecure.example.com/x.png",
    'https://cdn.example.com/"onerror=alert(1).png',
    "/media/local.svg",
    ...Array.from(
      { length: 10 },
      (_, i) => `https://logos.example.com/${i}.png`,
    ),
  ].join("\n");
  const [page] = await publish(
    t,
    websiteWith([
      {
        id: uuid(64),
        type: "logos",
        content: "Trusted by <teams>",
        settings: { urls },
      },
      { id: uuid(65), type: "logos", content: "", settings: { urls: "nope" } },
    ]),
  );
  assert.ok(page);
  assert.match(
    page.html,
    /<p class="logos-caption">Trusted by &lt;teams&gt;<\/p>/,
  );
  assert.match(
    page.html,
    /<li><img src="https:\/\/cdn\.example\.com\/acme\.png" alt="Acme Inc" loading="lazy"><\/li>/,
  );
  assert.match(page.html, /<img src="\/media\/local\.svg" alt="Logo 2"/);
  assert.equal((page.html.match(/<li><img/g) ?? []).length, 8);
  assert.doesNotMatch(page.html, /javascript:|insecure|onerror/);
  assert.equal((page.html.match(/class="logos[ "]/g) ?? []).length, 1);
  assert.ok(
    [...page.html.matchAll(/<img [^>]*alt="([^"]*)"/g)].every((m) => m[1]),
  );
});

test("global styles override the brand board and are validated", async (t) => {
  const [page] = await publish(
    t,
    websiteWith([{ id: uuid(70), type: "heading", content: "Hi" }], {
      brandBoardId: uuid(71),
      "global.font": "serif",
      "global.headingFont": "geometric",
      "global.accent": "#e11d48",
      "global.buttonRadius": "999",
      "global.contentWidth": "1100",
    }),
    {
      board: {
        tokens: {
          colors: [{ hex: "#123456" }],
          fontFamily: "Inter",
          styles: [],
          logoUrl: null,
        },
      },
    },
  );
  assert.ok(page);
  const css = styleBlock(page.html);
  assert.match(css, /--brand-color-1:#123456/);
  assert.match(css, /--site-accent:#e11d48/);
  assert.match(css, /--site-font:"Iowan Old Style"/);
  assert.match(css, /--site-heading-font:Avenir/);
  assert.match(css, /--site-content-width:1100px/);
  // buttonRadius 999 is out of range and dropped.
  assert.doesNotMatch(css, /--site-button-radius/);
  // Global rules come after the brand board theme so they win.
  assert.ok(
    css.indexOf("--brand-color-1:#123456") < css.indexOf("--site-accent"),
  );
  assert.ok(
    css.lastIndexOf("--brand-color-1:#e11d48") >
      css.indexOf("--brand-color-1:#123456"),
  );
});

test("global button radius and accent apply when valid", async (t) => {
  const [page] = await publish(
    t,
    websiteWith(
      [{ id: uuid(72), type: "button", content: "https://example.com Go" }],
      {
        "global.buttonRadius": "24",
        "global.accent": "#0f766e",
      },
    ),
  );
  assert.ok(page);
  const css = styleBlock(page.html);
  assert.match(css, /--site-button-radius:24px/);
  assert.match(
    css,
    /\.site-content \.button\{border-radius:var\(--site-button-radius\)\}/,
  );
  assert.match(
    css,
    /\.site-content \.button\{background:var\(--site-accent\)\}/,
  );
  assert.match(
    page.html,
    /<a class="button" href="https:\/\/example\.com">Go<\/a>/,
  );
});

test("funnel steps publish with responsive styles and sections", async (t) => {
  const [first, second] = await publish(t, {
    kind: "funnels",
    version: 1,
    steps: [
      {
        id: uuid(80),
        name: "Landing",
        slug: "landing",
        blocks: [
          {
            id: uuid(81),
            type: "text",
            content: "Step one",
            settings: { "phone.hidden": "1" },
          },
        ],
      },
      {
        id: uuid(82),
        name: "Thanks",
        slug: "thanks",
        sections: [
          {
            id: uuid(83),
            name: "S",
            settings: { background: "#000000", "tablet.paddingY": "20" },
            columns: [
              {
                id: uuid(84),
                blocks: [{ id: uuid(85), type: "heading", content: "Thanks!" }],
              },
            ],
          },
        ],
        blocks: [],
      },
    ],
    settings: { "global.accent": "#2563eb" },
  });
  assert.ok(first && second);
  assert.match(first.path, /\/landing$/);
  assert.match(
    styleBlock(first.html),
    /@media \(max-width:640px\)\{[^}]*display:none/,
  );
  assert.match(styleBlock(first.html), /--site-accent:#2563eb/);
  assert.match(second.path, /\/thanks$/);
  assert.match(
    styleBlock(second.html),
    /\.site-section\.sc-s-[0-9a-z]+\{background-color:#000000\}\n@media \(max-width:820px\)\{[^}]*padding-block:20px/,
  );
  assert.match(second.html, /<h2>Thanks!<\/h2>/);
  // Rules from one page never leak into the other.
  assert.doesNotMatch(styleBlock(second.html), /display:none\}\}$/m);
});

test("duplicate block ids on one page get distinct classes", async (t) => {
  const [page] = await publish(
    t,
    websiteWith([
      {
        id: uuid(90),
        type: "text",
        content: "One",
        settings: { color: "#111111" },
      },
      {
        id: uuid(90),
        type: "text",
        content: "Two",
        settings: { color: "#222222" },
      },
    ]),
  );
  assert.ok(page);
  const classes = [...page.html.matchAll(/<p class="(sc-b-[0-9a-z-]+)">/g)].map(
    (m) => m[1],
  );
  assert.equal(classes.length, 2);
  assert.notEqual(classes[0], classes[1]);
});

test("countdown blocks keep their markup and only gain a wrapper when styled", async (t) => {
  const [page] = await publish(
    t,
    websiteWith([
      { id: uuid(96), type: "countdown", settings: { timerId: uuid(95) } },
      {
        id: uuid(97),
        type: "countdown",
        settings: { timerId: uuid(95), align: "center" },
      },
    ]),
    {
      timer: { id: uuid(95), endsAt: "2030-01-01T00:00:00Z", template: "ring" },
    },
  );
  assert.ok(page);
  assert.match(
    page.html,
    /<\/h1><div class="countdown countdown-ring" role="timer"[^>]* data-deadline="2030-01-01T00:00:00Z"/,
  );
  assert.match(
    page.html,
    /<div class="sc-b-[0-9a-z]+"><div class="countdown countdown-ring"/,
  );
  const { runCountdowns } = await import("./countdown.ts");
  assert.ok(page.html.includes(`(${runCountdowns.toString()})(document);`));
});

test("a published form and a countdown inside a section column render with their token and deadline", async (t) => {
  const { issueSubmitToken } = await import("./capability.ts");
  const formId = uuid(110);
  const timerId = uuid(111);
  const formRecord = {
    ...makeObject("forms"),
    id: formId,
    status: "published",
    publishedVersion: 3,
    submitTokenHash: "form-secret",
  };
  const [page] = await publish(
    t,
    {
      kind: "websites",
      version: 1,
      pages: [
        {
          id: uuid(112),
          name: "Home",
          slug: "home",
          sections: [
            {
              id: uuid(113),
              name: "Signup",
              columns: [
                {
                  id: uuid(114),
                  blocks: [
                    {
                      id: uuid(115),
                      type: "form",
                      content: "Join us",
                      settings: { formId },
                    },
                  ],
                },
                {
                  id: uuid(116),
                  blocks: [
                    {
                      id: uuid(117),
                      type: "countdown",
                      settings: { timerId },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      timer: { id: timerId, endsAt: "2031-02-03T04:05:06Z", template: "ring" },
      forms: {
        [formId]: {
          record: formRecord,
          document: {
            kind: "forms",
            version: 1,
            fields: [{ id: uuid(118), type: "email", label: "Work email" }],
          },
        },
      },
    },
  );
  assert.ok(page);
  const formToken = issueSubmitToken(formId, "form-secret");
  assert.match(page.html, /<form id="site-form-[^"]+">/);
  assert.match(page.html, /<h2>Join us<\/h2>/);
  assert.match(page.html, /Work email/);
  // The form posts with its own token, not the page object's.
  assert.ok(page.html.includes(`token: ${JSON.stringify(formToken)}, data`));
  assert.ok(
    !page.html.includes(
      `token: ${JSON.stringify(issueSubmitToken(uuid(2), "test"))}, data`,
    ),
  );
  assert.match(
    page.html,
    /<div class="countdown countdown-ring"[^>]* data-deadline="2031-02-03T04:05:06Z"/,
  );
  // Both blocks live inside the section's columns: form first, countdown second.
  const columns = page.html.indexOf('class="site-columns"');
  const formAt = page.html.indexOf("<form");
  const timerAt = page.html.indexOf("data-deadline");
  assert.ok(columns > -1 && columns < formAt && formAt < timerAt);
});

test("an old document (flat blocks, sections without settings) renders as before", async (t) => {
  const [flat, sectioned] = await publish(t, {
    kind: "websites",
    version: 1,
    pages: [
      {
        id: uuid(1),
        name: "Flat",
        slug: "flat",
        blocks: [
          { id: uuid(200), type: "heading", content: "Plain" },
          {
            id: uuid(201),
            type: "text",
            content: "Styled",
            settings: {
              color: "#112233",
              background: "#ffeedd",
              align: "center",
              fontSize: "18px",
              padding: "8px 16px",
            },
          },
          { id: uuid(202), type: "divider" },
          { id: uuid(203), type: "spacer" },
          { id: uuid(204), type: "spacer", settings: { height: "900" } },
          { id: uuid(205), type: "button", content: "https://example.com Go" },
          {
            id: uuid(206),
            type: "image",
            content: "Pic",
            settings: { url: "https://cdn.example.com/p.png" },
          },
        ],
      },
      {
        id: uuid(2),
        name: "Sectioned",
        slug: "sectioned",
        sections: [
          {
            id: uuid(210),
            name: "Section",
            columns: [
              {
                id: uuid(211),
                blocks: [{ id: uuid(212), type: "text", content: "Col A" }],
              },
              {
                id: uuid(213),
                blocks: [{ id: uuid(214), type: "text", content: "Col B" }],
              },
            ],
          },
        ],
      },
    ],
  });
  assert.ok(flat && sectioned);
  assert.match(
    flat.html,
    /<h1>Flat<\/h1><h2>Plain<\/h2>\n<p class="sc-b-[0-9a-z]+">Styled<\/p>\n<hr>\n/,
  );
  const css = styleBlock(flat.html);
  // Same declarations the old inline style attribute carried.
  assert.match(
    css,
    /\.site-content \.sc-b-[0-9a-z]+\{color:#112233;background-color:#ffeedd;text-align:center;font-size:18px;padding:8px 16px\}/,
  );
  // Spacer: 32px default, capped at 400px.
  assert.match(css, /\{height:32px\}/);
  assert.match(css, /\{height:400px\}/);
  assert.match(
    flat.html,
    /<p><a class="button" href="https:\/\/example\.com">Go<\/a><\/p>/,
  );
  assert.match(
    flat.html,
    /<p><img src="https:\/\/cdn\.example\.com\/p\.png" alt="Pic" style="max-width:100%"><\/p>/,
  );
  // Sections without settings carry no style hooks at all.
  assert.match(
    sectioned.html,
    /<div class="site-section"><div class="site-columns" style="--cols:2"><div class="site-column"><p>Col A<\/p><\/div><div class="site-column"><p>Col B<\/p><\/div><\/div><\/div>/,
  );
  assert.doesNotMatch(styleBlock(sectioned.html), /sc-s-|sc-b-/);
});

test("style-src stays compatible with the inline style block the publisher emits", async () => {
  const { snapshotCsp } = await import("./csp.ts");
  const csp = snapshotCsp("abc");
  // The publisher emits a plain <style> block (no nonce) plus static style
  // attributes; both need 'unsafe-inline' for style-src and no style nonce.
  assert.match(csp, /style-src 'unsafe-inline'(;|$)/);
  assert.doesNotMatch(csp, /style-src[^;]*nonce/);
  assert.match(csp, /img-src 'self' data: https:/);
});

test("the booking widget iframe is allowed only from the app origin", async () => {
  const { snapshotCsp } = await import("./csp.ts");
  assert.match(
    snapshotCsp("abc", "https://app.example.com"),
    /frame-src https:\/\/app\.example\.com(;|$)/,
  );
  assert.doesNotMatch(snapshotCsp("abc", null), /frame-src/);
});

test("a booking block embeds the inline widget with the snapshot nonce; a bad id renders nothing", async (t) => {
  const widgetId = uuid(900);
  process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
  const [page] = await publish(
    t,
    websiteWith([
      { id: uuid(901), type: "booking", settings: { widgetId } },
      { id: uuid(902), type: "booking", settings: { widgetId: "not-a-uuid" } },
    ]),
    { widgets: [widgetId] },
  );
  assert.ok(page);
  assert.equal(
    page.html.split("data-systemcraft-calendar-inline").length - 1,
    1,
  );
  assert.match(
    page.html,
    new RegExp(`data-systemcraft-calendar-inline="${widgetId}"`),
  );
  assert.match(
    page.html,
    /<script nonce="__SC_NONCE__" src="[^"]*calendar-embed\.js" async><\/script>/,
  );
});

test("a booking block whose widget isn't this workspace's renders nothing", async (t) => {
  process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
  const [page] = await publish(
    t,
    websiteWith([
      { id: uuid(903), type: "booking", settings: { widgetId: uuid(950) } },
    ]),
    { widgets: [] },
  );
  assert.ok(page);
  assert.doesNotMatch(page.html, /data-systemcraft-calendar-inline/);
});

test("publishing a booking block needs the app origin", async (t) => {
  delete process.env.NEXT_PUBLIC_APP_URL;
  await assert.rejects(
    publish(
      t,
      websiteWith([
        { id: uuid(904), type: "booking", settings: { widgetId: uuid(951) } },
      ]),
      { widgets: [uuid(951)] },
    ),
    /NEXT_PUBLIC_APP_URL/,
  );
});

function headOf(html: string): string {
  return /<head>([\s\S]*?)<\/head>/
    .exec(html)![1]!
    .replace(/<style>[\s\S]*<\/style>/, "");
}

test("page SEO drives title, description and social tags; empty SEO adds only the basics", async (t) => {
  const [seo, plain] = await publish(t, {
    kind: "websites",
    version: 1,
    settings: { "global.lang": "ar" },
    pages: [
      {
        id: uuid(70),
        name: "Home",
        slug: "home",
        seo: {
          title: 'Best "shop" </title><script>alert(1)</script>',
          description: "Great <b>stuff</b> & more",
        },
      },
      { id: uuid(71), name: "About <us>", slug: "about" },
    ],
  });
  assert.ok(seo && plain);
  const head = headOf(seo.html);
  assert.match(
    head,
    /<title>Best &quot;shop&quot; &lt;\/title&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/title>/,
  );
  assert.match(
    head,
    /<meta name="description" content="Great &lt;b&gt;stuff&lt;\/b&gt; &amp; more">/,
  );
  assert.match(
    head,
    /<meta property="og:title" content="Best &quot;shop&quot;/,
  );
  assert.match(head, /<meta property="og:description" content="Great/);
  assert.match(head, /<meta property="og:type" content="website">/);
  assert.match(head, /<meta name="twitter:card" content="summary">/);
  assert.match(seo.html, /<html lang="ar" dir="rtl">/);
  assert.doesNotMatch(seo.html, /<script>alert|<b>stuff/);
  // The visible heading still uses the page name.
  assert.match(seo.html, /<h1>Home<\/h1>/);

  const plainHead = headOf(plain.html);
  assert.match(plainHead, /<title>About &lt;us&gt;<\/title>/);
  assert.doesNotMatch(plainHead, /name="description"|og:description/);
  // The document language applies to every page of the site.
  assert.match(plain.html, /<html lang="ar" dir="rtl">/);
});

test("html lang defaults to en without a document language", async (t) => {
  const [page] = await publish(t, websiteWith([]));
  assert.ok(page);
  assert.match(page.html, /<html lang="en"><head>/);
  assert.doesNotMatch(
    headOf(page.html),
    /name="description"|og:description|name="author"/,
  );
});

test("invalid document languages fall back to en and a long description is capped", async (t) => {
  const [page] = await publish(t, {
    kind: "websites",
    version: 1,
    settings: { "global.lang": 'en"><script>' },
    pages: [
      {
        id: uuid(72),
        name: "P",
        slug: "p",
        seo: { title: "", description: "word ".repeat(63) },
      },
    ],
  });
  assert.ok(page);
  assert.match(page.html, /<html lang="en">/);
  const description = /<meta name="description" content="([^"]*)">/.exec(
    page.html,
  )![1]!;
  assert.ok(description.length <= 300 && description.endsWith("…"));
});

test("blog posts publish sanitized content with their own title and description", async (t) => {
  mockDb(t);
  const { renderSnapshots } = await import("./snapshot.ts");
  const document = siteDocumentSchema.parse({
    kind: "blogs",
    version: 1,
    metaDescription: "Our blog",
    posts: [
      {
        id: uuid(80),
        title: "First post",
        slug: "first",
        status: "published",
        author: "Ada",
        content:
          '<h2>Hi</h2><p onclick="x">Body <a href="javascript:alert(1)">bad</a> <a href="https://ok.example/">ok</a></p><script>alert(1)</script><img src=x onerror=alert(1)><iframe src="https://evil"></iframe>',
        updatedAt: "2026-12-04T00:00:00Z",
      },
      {
        id: uuid(81),
        title: "Second",
        slug: "second",
        status: "published",
        description: "Short desc",
        seo: { title: "SEO second", description: "SEO desc" },
        content: "<p>x</p>",
        updatedAt: "2026-12-04T00:00:00Z",
      },
      {
        id: uuid(82),
        title: "Draft",
        slug: "draft",
        content: "",
        updatedAt: "2026-12-04T00:00:00Z",
      },
    ],
  });
  const pages = await renderSnapshots(
    workspaceId,
    makeObject("blogs"),
    document,
  );
  assert.equal(pages.length, 3);
  const [index, first, second] = pages;
  assert.match(
    headOf(index!.html),
    /<meta name="description" content="Our blog">/,
  );
  assert.match(headOf(first!.html), /<title>First post<\/title>/);
  // No description or SEO: the excerpt comes from the sanitized body.
  assert.match(
    headOf(first!.html),
    /<meta name="description" content="Hi Body bad ok">/,
  );
  assert.match(
    headOf(first!.html),
    /<meta property="og:type" content="article">/,
  );
  assert.match(headOf(first!.html), /<meta name="author" content="Ada">/);
  assert.match(
    first!.html,
    /<article><h1>First post<\/h1><h2>Hi<\/h2><p>Body <a rel="noopener noreferrer">bad<\/a> <a href="https:\/\/ok\.example\/" rel="noopener noreferrer">ok<\/a><\/p><\/article>/,
  );
  assert.doesNotMatch(
    first!.html,
    /onclick|onerror|javascript:|<iframe|alert\(1\)<\/script>/,
  );
  assert.match(headOf(second!.html), /<title>SEO second<\/title>/);
  assert.match(
    headOf(second!.html),
    /<meta name="description" content="SEO desc">/,
  );
  assert.match(second!.html, /<h1>Second<\/h1><p>Short desc<\/p>/);
});

test("button blocks only link safe http(s) urls", async (t) => {
  const [page] = await publish(
    t,
    websiteWith([
      {
        id: uuid(90),
        type: "button",
        content: "https://example.com/a?b=1&c=2 Go",
      },
      { id: uuid(91), type: "button", content: "http://x.example Plain" },
      { id: uuid(92), type: "button", content: "javascript:alert(1) Bad" },
    ]),
  );
  assert.ok(page);
  assert.match(
    page.html,
    /<a class="button" href="https:\/\/example\.com\/a\?b=1&amp;c=2">Go<\/a>/,
  );
  assert.match(
    page.html,
    /<a class="button" href="http:\/\/x\.example">Plain<\/a>/,
  );
  // Rejected urls fall back to the escaped text, never an href.
  assert.doesNotMatch(page.html, /href="javascript:/);
  assert.match(page.html, /<p>javascript:alert\(1\) Bad<\/p>/);
});

test("the blog index wraps the meta description in a paragraph", async (t) => {
  mockDb(t);
  const { renderSnapshots } = await import("./snapshot.ts");
  const withDescription = await renderSnapshots(
    workspaceId,
    makeObject("blogs"),
    siteDocumentSchema.parse({
      kind: "blogs",
      version: 1,
      metaDescription: "Our <blog>",
      posts: [],
    }),
  );
  assert.match(
    withDescription[0]!.html,
    /<h1>Test site<\/h1><p>Our &lt;blog&gt;<\/p><p>No published posts yet\.<\/p>/,
  );
  const without = await renderSnapshots(
    workspaceId,
    makeObject("blogs"),
    siteDocumentSchema.parse({ kind: "blogs", version: 1, posts: [] }),
  );
  assert.match(
    without[0]!.html,
    /<h1>Test site<\/h1><p>No published posts yet\./,
  );
});

const customValue = (key: string, value: string) => ({
  key,
  name: key,
  value,
  folderName: null,
});

test("custom values are baked into text with escaping, and published once per render", async (t) => {
  const pages = [
    {
      id: uuid(1),
      name: "Home",
      slug: "home",
      seo: {
        title: "{{custom_values.brand}} | Home",
        description: "By {{custom_values.brand}}",
      },
      blocks: [
        {
          id: uuid(10),
          type: "heading",
          content: "Welcome to {{custom_values.brand}}",
        },
        {
          id: uuid(11),
          type: "text",
          content:
            "Hi {{contact.first_name | friend}}, {{custom_values.slogan}}",
        },
      ],
    },
    {
      id: uuid(2),
      name: "Two",
      slug: "two",
      blocks: [
        {
          id: uuid(12),
          type: "text",
          content: "{{custom_values.brand}} again",
        },
      ],
    },
  ];
  const [home, two] = await publish(
    t,
    { kind: "websites", version: 1, settings: {}, pages },
    {
      customValues: [
        customValue("brand", 'Acme <b>"&</b>'),
        customValue("slogan", "Own {{custom_values.brand}}"),
      ],
    },
  );
  assert.ok(home && two);
  assert.match(
    home.html,
    /<h2>Welcome to Acme &lt;b&gt;&quot;&amp;&lt;\/b&gt;<\/h2>/,
  );
  // A visitor has no contact: the fallback shows, the raw token never does.
  assert.match(
    home.html,
    /<p>Hi friend, Own \{\{custom_values\.brand\}\}<\/p>/,
  );
  assert.doesNotMatch(home.html, /<b>/);
  assert.match(home.html, /<title>Acme &lt;b&gt;/);
  assert.match(home.html, /<meta name="description" content="By Acme/);
  assert.match(
    two.html,
    /<p>Acme &lt;b&gt;&quot;&amp;&lt;\/b&gt;\s*again<\/p>/,
  );
  assert.equal(db.customValueReads, 1);
});

test("a page without custom value tokens never reads the custom values", async (t) => {
  await publish(
    t,
    websiteWith([
      { id: uuid(10), type: "text", content: "{{contact.first_name}}" },
    ]),
    {
      customValues: [customValue("brand", "Acme")],
    },
  );
  assert.equal(db.customValueReads, 0);
});

test("contact and custom field tokens resolve to their fallback or nothing for visitors", async (t) => {
  const [page] = await publish(
    t,
    websiteWith([
      {
        id: uuid(10),
        type: "heading",
        content: "Hello {{contact.first_name | there}}!",
      },
      {
        id: uuid(11),
        type: "text",
        content:
          "Plan: [{{custom_fields.plan}}] [{{custom_fields.tier | free}}] [{{contact.email}}]",
      },
      {
        id: uuid(12),
        type: "text",
        content:
          "{{contact.nickname}} {{custom_values.missing}} {{first_name}}",
      },
    ]),
  );
  assert.ok(page);
  assert.match(page.html, /<h2>Hello there!<\/h2>/);
  assert.match(page.html, /<p>Plan: \[\] \[free\] \[\]<\/p>/);
  // Unknown tokens stay as written (the checklist flags them).
  assert.match(
    page.html,
    /\{\{contact\.nickname\}\} \{\{custom_values\.missing\}\} \{\{first_name\}\}/,
  );
});

test("a custom value can never inject a link scheme, host or attribute", async (t) => {
  const [page] = await publish(
    t,
    websiteWith([
      // Token in the scheme/host position: not linked at all.
      { id: uuid(10), type: "button", content: "{{custom_values.evil}} Click" },
      {
        id: uuid(11),
        type: "button",
        content: "https://{{custom_values.evil}}/x Click host",
      },
      // Token in the path: the value is percent-encoded.
      {
        id: uuid(12),
        type: "button",
        content:
          "https://example.com/{{custom_values.evil}}?q={{custom_values.quote}} Go",
      },
      // A fallback may not smuggle a scheme in either.
      {
        id: uuid(13),
        type: "button",
        content: "{{contact.company | javascript:alert(1)}} Fallback",
      },
      {
        id: uuid(14),
        type: "image",
        content: "Alt {{custom_values.quote}}",
        settings: { url: "{{custom_values.evil}}" },
      },
      {
        id: uuid(15),
        type: "image",
        content: "ok",
        settings: { url: "https://cdn.example.com/{{custom_values.evil}}.png" },
      },
      {
        id: uuid(16),
        type: "testimonial",
        content: "Q",
        settings: { avatar: "{{custom_values.evil}}" },
      },
      {
        id: uuid(17),
        type: "logos",
        content: "",
        settings: {
          urls: "{{custom_values.evil}}\nhttps://logo.example.com/{{custom_values.quote}}.svg {{custom_values.quote}}",
        },
      },
    ]),
    {
      customValues: [
        customValue("evil", "javascript:alert(1)"),
        customValue("quote", '" onerror="alert(1)'),
      ],
    },
  );
  assert.ok(page);
  assert.doesNotMatch(
    page.html,
    /href="javascript|href="https:\/\/javascript|src="javascript/i,
  );
  // No attribute was opened by a value: `onerror` never follows a closing quote.
  assert.doesNotMatch(page.html, /"\s*onerror=/i);
  // Origin tokens: plain text, no anchor.
  assert.doesNotMatch(page.html, /href="https?:\/\/[^"]*Click/);
  // (without a literal http(s) prefix the content was never a link: escaped text)
  assert.match(page.html, /<p>javascript:alert\(1\) Click<\/p>/);
  assert.match(page.html, /<p>Click host<\/p>/);
  // Path token: encoded, still a normal https link.
  assert.match(
    page.html,
    /<a class="button" href="https:\/\/example\.com\/javascript%3Aalert%281%29\?q=%22%20onerror%3D%22alert%281%29">Go<\/a>/,
  );
  assert.match(page.html, /<p>javascript:alert\(1\) Fallback<\/p>/);
  assert.doesNotMatch(page.html, /(?:href|src)="[^"]*javascript:/i);
  // Image: bad url drops to the placeholder text, alt is escaped.
  assert.match(page.html, /<p>Alt &quot; onerror=&quot;alert\(1\)<\/p>/);
  assert.match(
    page.html,
    /src="https:\/\/cdn\.example\.com\/javascript%3Aalert%281%29\.png"/,
  );
  assert.doesNotMatch(page.html, /<img class="testimonial-avatar"/);
  // Logos: the origin-token line is dropped, the path one is encoded.
  assert.match(
    page.html,
    /src="https:\/\/logo\.example\.com\/%22%20onerror%3D%22alert%281%29\.svg"/,
  );
});

test("a value holding a token is not resolved a second time, and faq text stays escaped", async (t) => {
  const [page] = await publish(
    t,
    websiteWith([
      {
        id: uuid(10),
        type: "faq",
        content:
          "Who is {{custom_values.brand}}?\nWe are {{custom_values.brand}}.\n\nGone {{contact.x | }}\nA",
      },
    ]),
    {
      customValues: [
        customValue("brand", "<i>{{custom_values.secret}}</i>"),
        customValue("secret", "TOP SECRET"),
      ],
    },
  );
  assert.ok(page);
  assert.doesNotMatch(page.html, /TOP SECRET/);
  assert.match(
    page.html,
    /<summary>Who is &lt;i&gt;\{\{custom_values\.secret\}\}&lt;\/i&gt;\?<\/summary>/,
  );
  assert.doesNotMatch(page.html, /<i>/);
});

/** One `publish` per subtest: the db module can only be mocked once per test context. */
async function publishStep(
  t: Mock & { test: (name: string, fn: (st: Mock) => Promise<void>) => Promise<unknown> },
  name: string,
  input: unknown,
  state: Partial<typeof db> = {},
) {
  let pages: Awaited<ReturnType<typeof publish>> = [];
  await t.test(name, async (st) => {
    pages = await publish(st, input, state);
  });
  return pages;
}

test("every countdown template publishes with its units; Arabic pages get Arabic labels", async (t) => {
  const templates = [
    "minimalist",
    "simple",
    "progress",
    "ring",
    "wheel",
    "deadline_dial",
    "round_grid",
    "array_view",
    "square_box",
  ];
  for (const template of templates) {
    const [page] = await publishStep(t, "step 1", websiteWith(
        [{ id: uuid(120), type: "countdown", settings: { timerId: uuid(121) } }],
        { "global.lang": "ar" },
      ),
      {
        timer: { id: uuid(121), endsAt: "2031-01-01T00:00:00Z", template, settings: {} },
        board: null,
      },
    );
    assert.ok(page);
    assert.ok(page.html.includes(`class="countdown countdown-${template}"`), template);
    assert.equal(page.html.match(/data-unit="/g)?.length, 4, template);
    assert.ok(page.html.includes(">أيام</span>"), template);
    assert.equal(page.html.includes('class="countdown-dial"'), template === "deadline_dial", template);
    assert.equal(page.html.includes('class="countdown-bar"'), template === "progress", template);
  }
});

test("countdown colours: timer first, else its board, else the site's board, else the default board", async (t) => {
  const block = { id: uuid(130), type: "countdown", settings: { timerId: uuid(131) } };
  const timer = (settings: object) => ({
    id: uuid(131),
    endsAt: "2031-01-01T00:00:00Z",
    template: "square_box",
    settings,
  });
  const siteBoard = { tokens: { colors: [{ name: "Primary", hex: "#112233" }], logoUrl: null, styles: [] } };

  // Explicit colours are inlined and no board is looked up.
  let [page] = await publishStep(t, "step 2", websiteWith([block]), {
    timer: timer({ colors: { background: "#FFFFFF", text: "#000000", accent: "#AA0000" } }),
  });
  assert.match(page!.html, /style="--cd-bg:#FFFFFF;--cd-text:#000000;--cd-accent:#AA0000;/);
  assert.deepEqual(db.brandColorCalls, []);

  // No explicit colours and no site board: the workspace default board.
  [page] = await publishStep(t, "step 3", websiteWith([block]), {
    timer: timer({}),
    brandColors: [{ name: "Brand", hex: "#0E7490" }],
  });
  assert.match(page!.html, /--cd-accent:#0E7490;/);
  assert.deepEqual(db.brandColorCalls, [null]);

  // The site has a board and the timer links none: the page's CSS variables win.
  [page] = await publishStep(t, "step 4", websiteWith([block], { brandBoardId: uuid(132) }),
    { timer: timer({}), board: siteBoard, brandColors: [{ name: "Brand", hex: "#0E7490" }] },
  );
  assert.doesNotMatch(page!.html, /--cd-accent:/);
  assert.deepEqual(db.brandColorCalls, []);

  // A timer that links its own board uses it even on a branded site.
  [page] = await publishStep(t, "step 5", websiteWith([block], { brandBoardId: uuid(132) }),
    {
      timer: timer({ brandBoardId: uuid(133) }),
      board: siteBoard,
      brandColors: [{ name: "Accent", hex: "#BE185D" }],
    },
  );
  assert.match(page!.html, /--cd-accent:#BE185D;/);
  assert.deepEqual(db.brandColorCalls, [uuid(133)]);
});

test("countdown expired actions publish their markup; unsafe images are dropped", async (t) => {
  const block = { id: uuid(140), type: "countdown", settings: { timerId: uuid(141) } };
  const timer = (settings: object) => ({
    id: uuid(141),
    endsAt: "2031-01-01T00:00:00Z",
    template: "simple",
    settings,
  });
  let [page] = await publishStep(t, "step 6", websiteWith([block]), {
    timer: timer({ expiredAction: "image", expiredImageUrl: "https://cdn.example.com/over.png", expiredText: 'Sale "over"' }),
  });
  assert.match(page!.html, /data-expired="image"/);
  assert.match(
    page!.html,
    /<div class="countdown-expired" hidden><img src="https:\/\/cdn\.example\.com\/over\.png" alt="Sale &quot;over&quot;"><\/div>/,
  );

  [page] = await publishStep(t, "step 7", websiteWith([block]), {
    timer: timer({ expiredAction: "image", expiredImageUrl: "javascript:alert(1)" }),
  });
  assert.doesNotMatch(page!.html, /javascript:/);
  assert.doesNotMatch(page!.html, /<img src=/);

  [page] = await publishStep(t, "step 8", websiteWith([block]), {
    timer: timer({ expiredAction: "text", expiredText: "<b>Gone</b>", mode: "evergreen", evergreenHours: 48 }),
  });
  assert.match(page!.html, /data-mode="evergreen" data-hours="48" data-expired="text"/);
  assert.match(page!.html, /<p>&lt;b&gt;Gone&lt;\/b&gt;<\/p>/);
});
