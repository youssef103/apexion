import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  TEMPLATE_AREAS,
  TEMPLATE_MAX_BYTES,
  isSimpleSafeHtml,
  mintTemplateIds,
  parseTemplateFile,
  templateSafetyIssues,
  type TemplateArea,
} from "./templates.ts";
import { emailThumb, siteThumb, snippetThumb, templateThumbSchema, workflowThumb } from "./templates-thumb.ts";
import { parseMergeTokens } from "./merge-fields.ts";
import { renderEmailTemplateBlocks, emailTemplatePlainText } from "./schemas/marketing.ts";
import { buildDraftDocument, workflowDraftCatalog } from "./workflow-draft.ts";

const ROOT = path.resolve(import.meta.dirname, "../../../templates");

function files(area: TemplateArea): { file: string; raw: unknown }[] {
  const dirs = area === "sites" ? fs.readdirSync(path.join(ROOT, "sites")).map((d) => path.join("sites", d)) : [area];
  return dirs.flatMap((dir) =>
    fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith(".json")).map((f) => {
      const full = path.join(ROOT, dir, f);
      assert.ok(fs.statSync(full).size <= TEMPLATE_MAX_BYTES, `${f} is too large`);
      return { file: f, raw: JSON.parse(fs.readFileSync(full, "utf8")) as unknown };
    }),
  );
}

const parsed = Object.fromEntries(
  TEMPLATE_AREAS.map((area) => [
    area,
    files(area).map(({ file, raw }) => ({ file, value: parseTemplateFile(area, raw, randomUUID) })),
  ]),
  // The tests read fields of every template shape (email, text, site), so
  // one loose type is clearer than a union that would need narrowing everywhere.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ) as Record<TemplateArea, { file: string; value: any }[]>;

test("each area ships a focused set with both tiers, unique ids matching file names", () => {
  for (const area of TEMPLATE_AREAS) {
    const all = parsed[area];
    const list = all.filter((t) => t.value.locale === "en");
    const arabic = all.filter((t) => t.value.locale === "ar");
    assert.ok(list.length >= 8 && list.length <= 14, `${area}: ${list.length}`);
    assert.equal(new Set(all.map((t) => t.value.id)).size, all.length, `${area} ids`);
    // Every English template has an Arabic twin with the same tier and category.
    assert.equal(arabic.length, list.length, `${area} arabic count`);
    for (const en of list) {
      const twin = arabic.find((t) => t.value.id === `${en.value.id}-ar`);
      assert.ok(twin, `${en.value.id} has no Arabic twin`);
      assert.equal(twin.value.tier, en.value.tier);
      assert.equal(twin.value.category, en.value.category);
      assert.notEqual(twin.value.name, en.value.name);
    }
    for (const { file, value } of all) assert.equal(`${value.id}.json`, file);
    assert.ok(list.some((t) => t.value.tier === "free"), `${area} free`);
    assert.ok(list.some((t) => t.value.tier === "pro"), `${area} pro`);
  }
});

test("no template contains scripts, event handlers or plain http links", () => {
  for (const area of TEMPLATE_AREAS) {
    for (const { file } of parsed[area]) void file;
    for (const { file, raw } of files(area)) {
      assert.deepEqual(templateSafetyIssues(raw), [], file);
    }
  }
  assert.ok(templateSafetyIssues({ a: "<script>x</script>" }).length > 0);
  assert.ok(templateSafetyIssues({ a: "http://x.example" }).length > 0);
  assert.ok(templateSafetyIssues({ a: '<img onerror="x">' }).length > 0);
});

test("placeholders become consistent fresh uuids on every use", () => {
  const a = mintTemplateIds({ id: "~x", ref: "~x", other: "~y" }, randomUUID);
  assert.equal(a.id, a.ref);
  assert.notEqual(a.id, a.other);
  const b = mintTemplateIds({ id: "~x" }, randomUUID);
  assert.notEqual(a.id, b.id);
});

test("email templates render clean, safe HTML with working links and merge fields", () => {
  for (const { value } of parsed.email) {
    const html = renderEmailTemplateBlocks(value.document);
    assert.doesNotMatch(html, /href="#"/, `${value.id} has a dead link`);
    assert.doesNotMatch(html, /<script|javascript:/i, value.id);
    assert.ok(emailTemplatePlainText(value.document).length > 40, value.id);
    for (const text of [value.subject, value.preheader]) {
      for (const token of parseMergeTokens(text)) assert.ok(token.raw.startsWith("{{"));
    }
    const buttons = JSON.stringify(value.document).match(/"type":"button"/g) ?? [];
    assert.ok(buttons.length >= 1, `${value.id} needs a call to action`);
  }
});

test("workflow templates only use real steps and settings, and build without errors", () => {
  const catalog = new Map(workflowDraftCatalog().map((item) => [`${item.type}:${item.kind}`, item]));
  for (const { value } of parsed.workflow) {
    assert.ok(catalog.has(`trigger:${value.steps[0].kind}`), `${value.id} starts with a trigger`);
    for (const step of value.steps.slice(1)) {
      assert.ok(catalog.has(`action:${step.kind}`), `${value.id}: ${step.kind}`);
    }
    for (const [index, step] of value.steps.entries()) {
      const keys = new Set(catalog.get(`${index === 0 ? "trigger" : "action"}:${step.kind}`)!.fields.map((f) => f.key));
      for (const setting of step.settings) {
        assert.ok(keys.has(setting.key), `${value.id}: ${step.kind}.${setting.key}`);
        for (const token of parseMergeTokens(setting.value)) assert.ok(token.raw);
      }
      const body = step.settings.find((s: { key: string }) => s.key === "body")?.value;
      if (step.kind === "sendEmail" && body) assert.ok(isSimpleSafeHtml(body), value.id);
    }
    const refs = new Set(value.steps.map((s: { ref?: string }) => s.ref).filter(Boolean));
    for (const step of value.steps) if (step.after) assert.ok(refs.has(step.after), `${value.id}: after ${step.after}`);
    const { document, errorCount } = buildDraftDocument(value.steps, randomUUID);
    assert.equal(errorCount, 0, `${value.id} has steps that still need input`);
    assert.equal(document.nodes.length, value.steps.length, value.id);
  }
});

test("marketing templates: text is plain, email bodies use simple safe HTML", () => {
  for (const { value } of parsed.marketing) {
    if (value.type === "email") {
      assert.ok(value.subject, `${value.id} needs a subject`);
      assert.ok(isSimpleSafeHtml(value.body), value.id);
    } else {
      assert.equal(value.subject, null);
      assert.doesNotMatch(value.body, /[<>]/, value.id);
    }
  }
  assert.equal(isSimpleSafeHtml('<p>Hi <a href="https://x.example/a">x</a></p>'), true);
  assert.equal(isSimpleSafeHtml('<p onclick="x">Hi</p>'), false);
  assert.equal(isSimpleSafeHtml('<a href="javascript:x">x</a>'), false);
});

test("site templates are complete: unique slugs, https buttons, forms that reference real fields", () => {
  const kinds = new Set(parsed.sites.map((t) => t.value.kind));
  assert.deepEqual([...kinds].sort(), ["forms", "funnels", "stores", "websites"]);
  for (const { value } of parsed.sites) {
    const doc = value.document;
    assert.equal(doc.kind, value.kind);
    const pages = doc.steps ?? doc.pages;
    if (pages) {
      assert.equal(new Set(pages.map((p: { slug: string }) => p.slug)).size, pages.length, value.id);
      for (const page of pages) {
        assert.ok(page.sections.length >= 1, `${value.id}/${page.slug}`);
        assert.ok(page.seo.title && page.seo.description, `${value.id}/${page.slug} needs SEO text`);
        for (const section of page.sections) {
          for (const column of section.columns) {
            for (const block of column.blocks) {
              if (block.type === "button") assert.match(block.content, /^https:\/\/\S+ .+/, value.id);
              if (block.type === "image" || block.type === "video") assert.equal(block.settings.url ?? "", "", value.id);
            }
          }
        }
      }
    }
    if (doc.kind === "forms") {
      const fieldIds = new Set(doc.fields.map((f: { id: string }) => f.id));
      const used = doc.slides.flatMap((s: { fieldIds: string[] }) => s.fieldIds);
      assert.equal(new Set(used).size, used.length, `${value.id} field used twice`);
      for (const id of used) assert.ok(fieldIds.has(id), value.id);
      assert.equal(used.length, fieldIds.size, `${value.id} has unplaced fields`);
      assert.ok(doc.fields.some((f: { crmField?: string }) => f.crmField === "contact.email" || f.crmField), `${value.id} should save a contact`);
    }
    if (doc.kind === "stores") assert.ok(doc.products.length >= 3);
  }
});

test("every template produces a valid thumbnail description", () => {
  for (const area of ["email", "workflow", "marketing", "sites"] as const) {
    for (const { file, raw } of files(area)) {
      const parsed = parseTemplateFile(area, raw, () => randomUUID());
      const thumb =
        area === "email"
          ? emailThumb(parsed as never)
          : area === "workflow"
            ? workflowThumb(parsed as never)
            : area === "marketing"
              ? snippetThumb(parsed as never)
              : siteThumb(parsed as never);
      const result = templateThumbSchema.safeParse(thumb);
      assert.ok(result.success, `${file}: ${result.success ? "" : result.error.message}`);
    }
  }
});
