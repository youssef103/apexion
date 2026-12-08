import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createSiteTemplateSchema,
  isStylePropId,
  parseStyleKey,
  reidSiteTemplate,
  sanitizeStyleValue,
  siteDocumentSchema,
  siteTemplatePagePayloadSchema,
  siteTemplateSectionSchema,
  type SiteTemplatePagePayload,
  type SiteTemplateSection,
} from "@systemcraft/shared";
import {
  BUILTIN_PAGE_TEMPLATES,
  BUILTIN_SECTION_TEMPLATES,
  type BuildContext,
} from "./templates/builtin-data";
import { documentFromPageTemplate } from "./templates/create-document";
import { mergeBuilderExtensions } from "./templates/merge-extensions";
import {
  checkTemplateInput,
  freshPayload,
  isPageEmpty,
  matchesSearch,
  pagePayloadFromPage,
  payloadAsSections,
  replacePageContent,
  sectionInsertIndex,
  stripSectionReferences,
  stripTotal,
} from "./templates/template-logic";
import { wirePage, wireSection } from "./templates/wireframe";

type Messages = Record<string, unknown>;
const load = (locale: string) =>
  (
    JSON.parse(
      readFileSync(
        new URL(`../../i18n/messages/${locale}/sites.json`, import.meta.url),
        "utf8",
      ),
    ) as { sites: { templates: { content: Messages } } }
  ).sites.templates.content;
const en = load("en");
const ar = load("ar");

function lookup(messages: Messages, key: string): string | undefined {
  const value = key
    .split(".")
    .reduce<unknown>(
      (node, part) => (node as Messages | undefined)?.[part],
      messages,
    );
  return typeof value === "string" ? value : undefined;
}

const realContext = (messages: Messages): BuildContext => ({
  text: (key) => lookup(messages, key) ?? `MISSING:${key}`,
  id: () => crypto.randomUUID(),
});

/** Builds with a context that records every key the template reads. */
function usedKeys(build: (ctx: BuildContext) => unknown): string[] {
  const keys = new Set<string>();
  build({
    text: (key) => {
      keys.add(key);
      return key;
    },
    id: () => crypto.randomUUID(),
  });
  return [...keys];
}

const NON_STYLE_SETTINGS = new Set([
  "author",
  "role",
  "avatar",
  "urls",
  "formId",
  "timerId",
  "stepId",
  "url",
  "title",
  "message",
  "layerName",
  "locked",
]);

function allIds(
  value: SiteTemplateSection | SiteTemplatePagePayload,
): string[] {
  const sections = "columns" in value ? [value] : (value.sections ?? []);
  const ids: string[] = [];
  const blocks = "columns" in value ? [] : value.blocks;
  for (const block of blocks) ids.push(block.id);
  for (const section of sections) {
    ids.push(section.id);
    for (const column of section.columns) {
      ids.push(column.id);
      for (const block of column.blocks) ids.push(block.id);
    }
  }
  return ids;
}

test("every built-in section and page validates against the shared schemas, in both locales", () => {
  for (const messages of [en, ar]) {
    const ctx = realContext(messages);
    for (const template of BUILTIN_SECTION_TEMPLATES) {
      const built = template.build(ctx);
      assert.equal(
        siteTemplateSectionSchema.safeParse(built).success,
        true,
        template.id,
      );
      const saved = createSiteTemplateSchema.safeParse({
        kind: "section",
        name: template.id,
        payload: built,
      });
      assert.equal(saved.success, true, `${template.id} can be saved`);
    }
    for (const template of BUILTIN_PAGE_TEMPLATES) {
      const built = template.build(ctx);
      assert.equal(
        siteTemplatePagePayloadSchema.safeParse(built).success,
        true,
        template.id,
      );
      assert.ok(
        (built.sections?.length ?? 0) > 0,
        `${template.id} has sections`,
      );
    }
  }
});

test("built-in style settings use only known, valid style values", () => {
  const ctx = realContext(en);
  const sections = [
    ...BUILTIN_SECTION_TEMPLATES.map((template) => template.build(ctx)),
  ];
  for (const section of sections) {
    for (const [key, value] of Object.entries(section.settings ?? {})) {
      const parsed = parseStyleKey(key);
      assert.ok(parsed, `${section.name}: section key ${key}`);
      assert.notEqual(
        sanitizeStyleValue(parsed.prop, value),
        null,
        `${section.name}: ${key}=${value}`,
      );
    }
    for (const column of section.columns) {
      for (const block of column.blocks) {
        for (const [key, value] of Object.entries(block.settings)) {
          if (NON_STYLE_SETTINGS.has(key)) continue;
          const parsed = parseStyleKey(key);
          assert.ok(
            parsed && isStylePropId(parsed.prop),
            `${section.name}/${block.type}: key ${key}`,
          );
          assert.notEqual(
            sanitizeStyleValue(parsed.prop, value),
            null,
            `${section.name}/${block.type}: ${key}=${value}`,
          );
        }
      }
    }
  }
});

test("built-ins use the new block types and responsive overrides", () => {
  const ctx = realContext(en);
  const types = new Set<string>();
  let phoneKeys = 0;
  for (const template of BUILTIN_SECTION_TEMPLATES) {
    const section = template.build(ctx);
    phoneKeys += Object.keys(section.settings ?? {}).filter((key) =>
      key.startsWith("phone."),
    ).length;
    for (const block of section.columns.flatMap((column) => column.blocks))
      types.add(block.type);
  }
  for (const type of [
    "testimonial",
    "faq",
    "logos",
    "heading",
    "text",
    "button",
    "form",
  ]) {
    assert.ok(types.has(type), `uses ${type}`);
  }
  assert.ok(phoneKeys > 0);
});

test("built-in button templates never link to the placeholder example domain", () => {
  for (const template of BUILTIN_PAGE_TEMPLATES) {
    const page = template.build(realContext(en));
    const blocks = (page.sections ?? []).flatMap((section) =>
      section.columns.flatMap((column) => column.blocks),
    );
    assert.ok(
      blocks
        .filter((block) => block.type === "button")
        .every((block) => !block.content.includes("example.com")),
      template.id,
    );
  }
});

test("every message key a built-in reads exists in English and Arabic, and Arabic is translated", () => {
  const builders = [
    ...BUILTIN_SECTION_TEMPLATES.map((template) => ({
      id: template.id,
      build: template.build,
    })),
    ...BUILTIN_PAGE_TEMPLATES.map((template) => ({
      id: template.id,
      build: template.build,
    })),
  ];
  const keys = new Set<string>();
  for (const { id, build } of builders) {
    keys.add(`${id}.name`);
    for (const key of usedKeys(build)) keys.add(key);
  }
  for (const template of [
    ...BUILTIN_SECTION_TEMPLATES.filter((item) => item.gallery),
    ...BUILTIN_PAGE_TEMPLATES,
  ]) {
    keys.add(`${template.id}.description`);
  }
  for (const key of keys) {
    const english = lookup(en, key);
    const arabic = lookup(ar, key);
    assert.ok(english, `en ${key}`);
    assert.ok(arabic, `ar ${key}`);
    if (/[A-Za-z]{3,}/.test(english) && !/@/.test(english)) {
      assert.match(arabic, /[؀-ۿ]/, `ar ${key} is Arabic`);
    }
  }
});

test("each build mints fresh ids and a re-id'd copy shares none with the original", () => {
  const ctx = realContext(en);
  for (const template of [
    ...BUILTIN_SECTION_TEMPLATES,
    ...BUILTIN_PAGE_TEMPLATES,
  ]) {
    const first = template.build(ctx);
    const second = template.build(ctx);
    const firstIds = allIds(first);
    assert.equal(
      new Set(firstIds).size,
      firstIds.length,
      `${template.id} ids unique`,
    );
    const overlap = allIds(second).filter((id) => firstIds.includes(id));
    assert.deepEqual(overlap, [], `${template.id} second build`);
    const copy = reidSiteTemplate({
      kind: template.kind,
      payload: first,
    } as never) as typeof first;
    assert.deepEqual(
      allIds(copy).filter((id) => firstIds.includes(id)),
      [],
      `${template.id} re-id`,
    );
    assert.equal(allIds(copy).length, firstIds.length);
  }
});

test("freshPayload keeps content and replaces every id", () => {
  const section = BUILTIN_SECTION_TEMPLATES[0]!.build(realContext(en));
  const copy = freshPayload("section", section);
  assert.equal(copy.name, section.name);
  assert.deepEqual(
    allIds(copy).filter((id) => allIds(section).includes(id)),
    [],
  );
});

const withRefs = (): SiteTemplateSection => {
  const id = () => crypto.randomUUID();
  return {
    id: id(),
    name: "Offer",
    settings: { background: "#ffffff" },
    columns: [
      {
        id: id(),
        blocks: [
          {
            id: id(),
            type: "form",
            content: "Sign up",
            settings: { formId: id(), padding: "8px" },
          },
          {
            id: id(),
            type: "countdown",
            content: "Timer",
            settings: { timerId: id() },
          },
          {
            id: id(),
            type: "button",
            content: "https://example.com Next",
            settings: { stepId: id(), background: "#2563eb" },
          },
          {
            id: id(),
            type: "image",
            content: "Hero",
            settings: { url: "https://cdn.example.com/a.png" },
          },
        ],
      },
    ],
  };
};

test("saving strips form, timer and step references and keeps styling and media", () => {
  const source = withRefs();
  const { section, report } = stripSectionReferences(source);
  assert.deepEqual(report, { form: 1, timer: 1, stepLink: 1, booking: 0 });
  assert.equal(stripTotal(report), 3);
  const [form, timer, button, image] = section.columns[0]!.blocks;
  assert.equal("formId" in form!.settings, false);
  assert.equal(form!.settings["padding"], "8px");
  assert.equal("timerId" in timer!.settings, false);
  assert.equal("stepId" in button!.settings, false);
  assert.equal(button!.settings["background"], "#2563eb");
  assert.equal(image!.settings["url"], "https://cdn.example.com/a.png");
  // The original is untouched.
  assert.ok(source.columns[0]!.blocks[0]!.settings["formId"]);
  assert.equal(siteTemplateSectionSchema.safeParse(section).success, true);
});

test("a page payload prefers sections over a stale flat list and is stripped too", () => {
  const section = withRefs();
  const flat = withRefs().columns[0]!.blocks;
  const sectioned = pagePayloadFromPage({ blocks: flat, sections: [section] });
  assert.deepEqual(sectioned.payload.blocks, []);
  assert.equal(sectioned.payload.sections!.length, 1);
  assert.deepEqual(sectioned.report, {
    form: 1,
    timer: 1,
    stepLink: 1,
    booking: 0,
  });
  const flatOnly = pagePayloadFromPage({ blocks: flat });
  assert.equal(flatOnly.payload.blocks.length, 4);
  assert.equal(flatOnly.payload.sections, undefined);
  assert.equal(flatOnly.report.form, 1);
  assert.equal(
    siteTemplatePagePayloadSchema.safeParse(flatOnly.payload).success,
    true,
  );
});

test("checkTemplateInput reports oversized and invalid templates", () => {
  const section = withRefs();
  assert.equal(
    checkTemplateInput({ kind: "section", name: "Ok", payload: section }),
    null,
  );
  assert.equal(
    checkTemplateInput({
      kind: "section",
      name: "x".repeat(500),
      payload: section,
    }),
    "invalid",
  );
  const huge = {
    ...section,
    columns: [
      {
        ...section.columns[0]!,
        blocks: Array.from({ length: 30 }, () => ({
          id: crypto.randomUUID(),
          type: "text" as const,
          content: "x".repeat(19_000),
          settings: {},
        })),
      },
    ],
  };
  assert.equal(
    checkTemplateInput({ kind: "section", name: "Big", payload: huge }),
    "tooLarge",
  );
});

test("sectionInsertIndex lands after the section holding the selection, else at the end", () => {
  const first = withRefs();
  const second = withRefs();
  const page = { blocks: [], sections: [first, second] };
  assert.equal(sectionInsertIndex(page, null), undefined);
  assert.equal(sectionInsertIndex(page, { kind: "section", id: first.id }), 1);
  assert.equal(sectionInsertIndex(page, { kind: "section", id: second.id }), 2);
  assert.equal(
    sectionInsertIndex(page, {
      kind: "column",
      sectionId: first.id,
      id: first.columns[0]!.id,
    }),
    1,
  );
  assert.equal(
    sectionInsertIndex(page, {
      kind: "block",
      id: second.columns[0]!.blocks[0]!.id,
    }),
    2,
  );
  assert.equal(
    sectionInsertIndex(page, { kind: "section", id: "missing" }),
    undefined,
  );
  assert.equal(
    sectionInsertIndex({ blocks: [] }, { kind: "section", id: first.id }),
    undefined,
  );
});

test("applying a page template: empty check, replace and append", () => {
  const payload = BUILTIN_PAGE_TEMPLATES[0]!.build(realContext(en));
  const page = {
    id: crypto.randomUUID(),
    name: "Home",
    slug: "home",
    blocks: [],
    seo: { title: "t", description: "d" },
  };
  assert.equal(isPageEmpty(page), true);
  assert.equal(
    isPageEmpty({
      ...page,
      sections: [
        { ...withRefs(), columns: [{ id: crypto.randomUUID(), blocks: [] }] },
      ],
    }),
    true,
  );
  assert.equal(isPageEmpty({ ...page, sections: [withRefs()] }), false);
  const replaced = replacePageContent(
    { ...page, sections: [withRefs()] },
    payload,
  );
  assert.equal(replaced.sections!.length, payload.sections!.length);
  assert.equal(replaced.name, "Home");
  assert.deepEqual(replaced.seo, page.seo);
  const flat = replacePageContent(
    { ...page, sections: [withRefs()] },
    { blocks: withRefs().columns[0]!.blocks },
  );
  assert.equal("sections" in flat, false);
  assert.equal(flat.blocks.length, 4);
  assert.equal(
    payloadAsSections(payload, "Page").length,
    payload.sections!.length,
  );
  const wrapped = payloadAsSections({ blocks: flat.blocks }, "Imported");
  assert.equal(wrapped.length, 1);
  assert.equal(wrapped[0]!.name, "Imported");
  assert.deepEqual(payloadAsSections({ blocks: [] }, "Empty"), []);
});

test("create documents: funnels put the template in the first step, websites in the first page", () => {
  const payload = BUILTIN_PAGE_TEMPLATES[1]!.build(realContext(en));
  const funnel = documentFromPageTemplate("funnels", payload);
  assert.ok(funnel && funnel.kind === "funnels");
  assert.equal(funnel.steps.length, 1);
  assert.equal(funnel.steps[0]!.sections!.length, payload.sections!.length);
  assert.deepEqual(funnel.steps[0]!.blocks, []);
  assert.equal(siteDocumentSchema.safeParse(funnel).success, true);

  const website = documentFromPageTemplate("websites", payload);
  assert.ok(website && website.kind === "websites");
  assert.equal(website.pages[0]!.sections!.length, payload.sections!.length);
  assert.equal(website.pages[0]!.slug, "home");
  assert.equal(siteDocumentSchema.safeParse(website).success, true);

  for (const template of BUILTIN_PAGE_TEMPLATES) {
    for (const kind of ["funnels", "websites"] as const) {
      const doc = documentFromPageTemplate(
        kind,
        template.build(realContext(ar)),
      );
      assert.equal(
        siteDocumentSchema.safeParse(doc).success,
        true,
        `${template.id} as ${kind}`,
      );
    }
  }
  assert.equal(documentFromPageTemplate("stores", payload), null);
  assert.equal(documentFromPageTemplate("forms", payload), null);
});

test("matchesSearch ignores case and searches every field", () => {
  assert.equal(matchesSearch("", "x"), true);
  assert.equal(matchesSearch("HERO", "Centered hero", null), true);
  assert.equal(matchesSearch("pricing", "Hero", "A pricing table"), true);
  assert.equal(matchesSearch("zzz", "Hero", null), false);
});

test("wireframes describe every built-in without throwing", () => {
  const ctx = realContext(en);
  for (const template of BUILTIN_SECTION_TEMPLATES) {
    const wire = wireSection(template.build(ctx));
    assert.ok(wire.columns.length >= 1);
    assert.ok(
      wire.columns.every((column) => column.length > 0),
      template.id,
    );
  }
  for (const template of BUILTIN_PAGE_TEMPLATES) {
    assert.ok(wirePage(template.build(ctx)).length > 0);
  }
  const hero = wireSection(BUILTIN_SECTION_TEMPLATES[0]!.build(ctx));
  assert.equal(hero.background, "#0f172a");
});

test("mergeBuilderExtensions concatenates tabs and composes renderers", () => {
  const tab = (id: string) => ({
    id,
    label: id,
    icon: null,
    render: () => null,
  });
  const a = {
    leftTabs: [tab("templates")],
    sectionToolbar: () => "a",
  };
  const b = {
    leftTabs: [tab("ai"), tab("templates")],
    sectionToolbar: () => "b",
    insertMenu: () => "menu",
  };
  const merged = mergeBuilderExtensions(a, undefined, b);
  assert.deepEqual(
    merged.leftTabs!.map((item) => item.id),
    ["templates", "ai"],
  );
  assert.equal(merged.blockToolbar, undefined);
  assert.equal(merged.insertMenu, b.insertMenu);
  const rendered = merged.sectionToolbar!({} as never, {} as never) as {
    props: { children: string[] };
  };
  assert.deepEqual(rendered.props.children, ["a", "b"]);
  assert.deepEqual(mergeBuilderExtensions(), {});
  assert.equal(mergeBuilderExtensions(a).sectionToolbar, a.sectionToolbar);
});
