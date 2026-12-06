import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { renderCapture, captureSelectOptions } from "./capture-render.ts";
import {
  captureCopyFor,
  CAPTURE_COPY_AR,
  CAPTURE_COPY_EN,
} from "./capture-copy.ts";
import { jsonForScript } from "./capture-runtime.ts";
import type { CaptureDocument } from "@systemcraft/shared";

const ID = {
  a: "11111111-1111-4111-8111-111111111111",
  b: "22222222-2222-4222-8222-222222222222",
  c: "33333333-3333-4333-8333-333333333333",
  s1: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  s2: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  s3: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
};

const field = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  type: "text",
  label: "Field",
  placeholder: "",
  shortLabel: "",
  queryKey: "",
  width: 100,
  required: false,
  hidden: false,
  options: [],
  alignment: "left",
  validation: "none",
  ...extra,
});

const slide = (
  id: string,
  fieldIds: string[],
  title = "Step",
  jumpTo: string | null = null,
) => ({
  id,
  title,
  fieldIds,
  jumpTo,
  submitMessage: "Done <b>now</b>",
});

const doc = (
  fields: unknown[],
  slides: unknown[],
  kind = "forms",
): CaptureDocument =>
  ({
    kind,
    version: 1,
    fields,
    slides,
    integrations: {
      embedType: "standard",
      cookieConsent: false,
      connections: [],
    },
    styles: {},
    ...(kind === "quizzes"
      ? {
          categories: [],
          tiers: [{ label: "Top", min: 0, max: 100, message: "</script><b>x" }],
          resultPages: [],
          settings: {},
        }
      : {}),
  }) as unknown as CaptureDocument;

test("every owner string is escaped in markup and the script cannot be closed early", () => {
  const evil = `"><img src=x onerror=alert(1)></script><script>alert(2)</script>`;
  const html = renderCapture({
    id: "obj",
    token: "tok</script>",
    document: doc(
      [
        field(ID.a, {
          label: evil,
          placeholder: evil,
          type: "select",
          options: [evil, evil, ""],
        }),
        field(ID.b, { label: evil, type: "checkbox", required: true }),
      ],
      [slide(ID.s1, [ID.a, ID.b], evil)],
      "quizzes",
    ),
  });
  assert.equal(html.includes("<img src=x"), false);
  assert.equal(html.includes("onerror=alert(1)>"), false);
  const scripts = html.match(/<script\b/g) ?? [];
  assert.equal(scripts.length, 1);
  assert.equal((html.match(/<\/script>/g) ?? []).length, 1);
  const body = html.slice(html.indexOf("<script"));
  assert.equal(body.slice(8).includes("</script><script"), false);
  assert.equal(jsonForScript({ x: "</script>" }).includes("<"), false);
});

test("the runtime script is valid JavaScript for forms, quizzes and previews", () => {
  for (const token of ["tok", undefined]) {
    for (const kind of ["forms", "quizzes"]) {
      const html = renderCapture({
        id: "obj",
        token,
        locale: "ar",
        document: doc(
          [field(ID.a, { required: true })],
          [slide(ID.s1, [ID.a])],
          kind,
        ),
      });
      const match = /<script nonce="__SC_NONCE__">([\s\S]*)<\/script>/.exec(
        html,
      );
      assert.ok(match);
      assert.doesNotThrow(() => new vm.Script(match![1]!));
    }
  }
});

test("labels point at their controls and errors are wired for assistive tech", () => {
  const html = renderCapture({
    id: "obj",
    document: doc(
      [
        field(ID.a, { label: "Name", required: true }),
        field(ID.b, { label: "Agree", type: "checkbox" }),
      ],
      [slide(ID.s1, [ID.a, ID.b])],
    ),
  });
  const controlId = `sc-capture-obj-c-${ID.a}`;
  assert.ok(html.includes(`<label for="${controlId}">Name`));
  assert.ok(html.includes(`id="${controlId}"`));
  assert.ok(html.includes(`aria-describedby="${controlId}-err"`));
  assert.ok(html.includes(`id="${controlId}-err"`));
  assert.ok(html.includes(`aria-required="true"`));
  assert.ok(html.includes('<form class="sc-form" novalidate>'));
  assert.ok(html.includes(`role="group" aria-labelledby="sc-capture-obj-t0"`));
  assert.ok(html.includes(`<h2 id="sc-capture-obj-t0" tabindex="-1">`));
  assert.ok(html.includes(`class="sc-field sc-check"`));
  assert.equal(
    html.includes(" required>"),
    false,
    "native required would block hidden slides",
  );
});

test("a field assigned to two slides renders once and a honeypot is present", () => {
  const html = renderCapture({
    id: "obj",
    document: doc(
      [field(ID.a), field(ID.b, { type: "number" })],
      [slide(ID.s1, [ID.a]), slide(ID.s2, [ID.a, ID.b])],
    ),
  });
  assert.equal((html.match(new RegExp(`name="${ID.a}"`, "g")) ?? []).length, 1);
  assert.equal((html.match(new RegExp(`name="${ID.b}"`, "g")) ?? []).length, 1);
  assert.ok(html.includes("data-hp"));
  assert.ok(html.includes(`type="number"`));
});

test("a field also assigned to a skipped slide renders on its first visited slide", () => {
  const html = renderCapture({
    id: "obj",
    document: doc(
      [field(ID.a, { required: true })],
      [
        slide(ID.s1, [], "Start", ID.s3),
        slide(ID.s2, [ID.a], "Skipped"),
        slide(ID.s3, [ID.a], "Visited"),
      ],
    ),
  });
  const skippedStart = html.indexOf(`data-slide-id="${ID.s2}"`);
  const visitedStart = html.indexOf(`data-slide-id="${ID.s3}"`);
  const control = html.indexOf(`name="${ID.a}"`);
  assert.ok(skippedStart >= 0 && visitedStart > skippedStart);
  assert.ok(control > visitedStart);
});

test("hidden query fields travel on the first slide and select options are unique", () => {
  const html = renderCapture({
    id: "obj",
    document: doc(
      [
        field(ID.a, { hidden: true, queryKey: "utm_source" }),
        field(ID.b, { type: "select", options: ["x", "x", "", "y"] }),
      ],
      [slide(ID.s1, [ID.b]), slide(ID.s2, [])],
    ),
  });
  assert.ok(
    html.includes(`type="hidden" name="${ID.a}" data-query-key="utm_source"`),
  );
  const select = html.slice(html.indexOf("<select"), html.indexOf("</select>"));
  assert.equal((select.match(/<option value="x">/g) ?? []).length, 1);
  assert.equal(select.includes(`<option value="">x`), false);
  assert.deepEqual(captureSelectOptions(["x", "x", "", "y"]), ["x", "y"]);
});

test("width, alignment and direction are validated and localized", () => {
  const html = renderCapture({
    id: "obj",
    locale: "ar",
    document: doc(
      [
        field(ID.a, { width: 9999, alignment: "right" }),
        field(ID.b, { width: Number.NaN }),
      ],
      [slide(ID.s1, [ID.a, ID.b])],
    ),
  });
  assert.ok(html.includes(`dir="rtl" lang="ar"`));
  assert.ok(html.includes("--sc-w:100%;text-align:end"));
  assert.equal(html.includes("NaN"), false);
  assert.ok(html.includes(CAPTURE_COPY_AR.next));
  assert.equal(captureCopyFor("fr"), CAPTURE_COPY_EN);
  assert.deepEqual(Object.keys(CAPTURE_COPY_AR), Object.keys(CAPTURE_COPY_EN));
});

test("a document with no slides renders a plain notice without crashing", () => {
  const html = renderCapture({ id: "obj", document: doc([], []) });
  assert.ok(html.includes(CAPTURE_COPY_EN.noSlides));
});

function runtimeConfig(html: string): {
  finalMessage: unknown[];
  tiers: { label: string; message: string }[];
  tierMessages: unknown[][];
  fields: { id: string; crm: string | null; label: string }[];
} {
  const match = /var config = (\{[\s\S]*?\});\n  var scoreCaptureJourney/.exec(
    html,
  );
  assert.ok(match, "the runtime config is embedded");
  return JSON.parse(match![1]!);
}

test("custom values resolve in titles, labels and help text, always escaped", () => {
  const html = renderCapture({
    id: "obj",
    customValues: {
      brand: `Acme <script>alert(1)</script> "&"`,
      loop: "{{custom_values.brand}}",
    },
    document: doc(
      [
        field(ID.a, {
          label: "Email for {{custom_values.brand}}",
          helpText: "Call {{custom_values.missing | our team}} or {{custom_values.loop}}",
        }),
      ],
      [
        {
          ...slide(ID.s1, [ID.a], "Join {{custom_values.brand}}"),
          description: "Hi {{contact.first_name | friend}}, welcome.",
        },
      ],
    ),
  });
  assert.equal(html.includes("<script>alert(1)"), false);
  assert.ok(html.includes("Join Acme &lt;script&gt;alert(1)&lt;/script&gt; &quot;&amp;&quot;"));
  assert.ok(html.includes("Email for Acme"));
  assert.ok(html.includes("Call our team or "));
  // A value is never scanned for tokens again.
  assert.equal(html.includes("{{custom_values.brand}}"), false);
  assert.ok(html.includes("Hi friend, welcome."));
  assert.ok(html.includes(`aria-describedby="sc-capture-obj-c-${ID.a}-help sc-capture-obj-c-${ID.a}-err"`));
});

test("contact tokens never resolve on the page: they wait for the visitor's answers", () => {
  const html = renderCapture({
    id: "obj",
    token: "tok",
    document: doc(
      [field(ID.a, { crmField: "contact.first_name" })],
      [
        {
          ...slide(ID.s1, [ID.a], "Hello {{contact.first_name | there}}"),
          submitMessage:
            "Thanks {{contact.first_name | friend}} {{custom_values.nope}}{{bogus.x | ?}}",
        },
      ],
      "quizzes",
    ),
  });
  assert.ok(html.includes(">Hello there</h2>"));
  const config = runtimeConfig(html);
  assert.deepEqual(config.finalMessage, [
    "Thanks ",
    ["contact.first_name", "friend"],
    " ?",
  ]);
  assert.equal(config.fields[0]!.crm, "contact.first_name");
  // Tier messages travel as parts, never as raw text.
  assert.equal(config.tiers[0]!.message, "");
  assert.deepEqual(config.tierMessages[0], ["</script><b>x"]);
});

test("the embedded runtime fills a message from the visitor's own mapped answers as text", () => {
  const html = renderCapture({
    id: "obj",
    token: "tok",
    document: doc(
      [
        field(ID.a, { crmField: "contact.first_name" }),
        field(ID.b, { crmField: "custom_fields.plan" }),
      ],
      [
        {
          ...slide(ID.s1, [ID.a, ID.b]),
          submitMessage:
            "Hi {{contact.first_name | there}}, plan {{custom_fields.plan | none}}, {{contact.email | n/a}}",
        },
      ],
    ),
  });
  const script = /<script nonce="__SC_NONCE__">([\s\S]*)<\/script>/.exec(html)![1]!;
  const fill = /var fillCaptureParts = (function[\s\S]*?\n\});\n  var captureMergeValues/.exec(script);
  const merge = /var captureMergeValues = (function[\s\S]*?\n\});\n  var root/.exec(script);
  assert.ok(fill && merge);
  const fillCaptureParts = new Function(`return ${fill![1]}`)();
  const captureMergeValues = new Function(`return ${merge![1]}`)();
  const config = runtimeConfig(html);
  const values = captureMergeValues(
    { [ID.a]: `  <img src=x onerror=1> Sam\n`, [ID.b]: "pro" },
    config.fields.map((item) => ({ id: item.id, crm: item.crm })),
    null,
  );
  // Plain text out: the page assigns it with textContent, never innerHTML.
  assert.equal(
    fillCaptureParts(config.finalMessage, values),
    "Hi <img src=x onerror=1> Sam, plan pro, n/a",
  );
  assert.equal(script.includes("innerHTML"), false);
  assert.equal(
    fillCaptureParts(config.finalMessage, {}),
    "Hi there, plan none, n/a",
  );
});

test("documents without the new optional keys render exactly as before", () => {
  const html = renderCapture({
    id: "obj",
    document: doc(
      [field(ID.a, { label: "Plain label" })],
      [slide(ID.s1, [ID.a], "Plain title")],
    ),
  });
  assert.ok(html.includes(">Plain title</h2>"));
  assert.equal(html.includes("sc-help\""), false);
  assert.equal(html.includes('class="sc-desc"'), false);
  assert.ok(html.includes(`aria-describedby="sc-capture-obj-c-${ID.a}-err"`));
});
