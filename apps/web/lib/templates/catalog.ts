import "server-only";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  TEMPLATE_AREAS,
  TEMPLATE_MAX_BYTES,
  emailThumb,
  parseTemplateFile,
  siteThumb,
  snippetThumb,
  workflowThumb,
  type TemplateArea,
  type EmailTemplateFile,
  type MarketingTemplateFile,
  type SiteTemplateFile,
  type TemplateResult,
  type TemplateSummary,
  type TemplateThumb,
  type WorkflowTemplateFile,
} from "@systemcraft/shared";
import { env } from "@/platform/config/env";

/**
 * Predefined templates are plain JSON files in a `templates/` folder that is
 * read at request time. They are not imported anywhere, so they never enter a
 * bundle: add or edit a file and the next request sees it.
 *
 * Files are treated as untrusted input. A file is only ever opened from a
 * directory listing (a caller's id is matched against names, never joined into
 * a path), must be a regular file under the size cap, and is parsed with the
 * shared schemas and safety scan. A bad file is skipped and logged by name.
 */

const SITE_KINDS = ["funnels", "websites", "forms", "stores"] as const;

let cachedRoot: string | null | undefined;

function templatesRoot(): string | null {
  const configured = env.TEMPLATES_DIR?.trim();
  if (configured) {
    return fs.existsSync(configured) ? fs.realpathSync(configured) : null;
  }
  if (cachedRoot !== undefined) return cachedRoot;
  // The app runs from `apps/web` (or the repo root): look upwards for the folder.
  let dir = process.cwd();
  for (let depth = 0; depth < 5; depth += 1) {
    const candidate = path.join(dir, "templates");
    if (fs.existsSync(path.join(candidate, "email"))) {
      cachedRoot = fs.realpathSync(candidate);
      return cachedRoot;
    }
    dir = path.dirname(dir);
  }
  cachedRoot = null;
  return null;
}

type Entry = { dir: string; file: string; kind?: string };

function entries(area: TemplateArea, root: string): Entry[] {
  const dirs =
    area === "sites"
      ? SITE_KINDS.map((kind) => ({ dir: path.join(root, "sites", kind), kind }))
      : [{ dir: path.join(root, area), kind: undefined }];
  return dirs.flatMap(({ dir, kind }) => {
    let names: string[];
    try {
      names = fs.readdirSync(dir);
    } catch {
      return [];
    }
    return names
      .filter((name) => /^[a-z0-9-]+\.json$/.test(name))
      .map((file) => ({ dir, file, kind }));
  });
}

function readEntry(entry: Entry): unknown {
  const full = path.join(entry.dir, entry.file);
  const stat = fs.lstatSync(full);
  if (!stat.isFile() || stat.size > TEMPLATE_MAX_BYTES) {
    throw new Error("not a regular file within the size limit");
  }
  return JSON.parse(fs.readFileSync(full, "utf8"));
}

function load(area: TemplateArea, entry: Entry) {
  try {
    const parsed = parseTemplateFile(area, readEntry(entry), randomUUID);
    if (`${parsed.id}.json` !== entry.file) throw new Error("id does not match file name");
    return parsed;
  } catch (error) {
    console.warn("templates: skipped", area, entry.file, error instanceof Error ? error.name : "error");
    return null;
  }
}

function thumbFor(area: TemplateArea, template: unknown): TemplateThumb {
  switch (area) {
    case "email":
      return emailThumb(template as EmailTemplateFile);
    case "workflow":
      return workflowThumb(template as WorkflowTemplateFile);
    case "marketing":
      return snippetThumb(template as MarketingTemplateFile);
    case "sites":
      return siteThumb(template as SiteTemplateFile);
  }
}

export function listTemplates(area: TemplateArea): TemplateSummary[] {
  const root = templatesRoot();
  if (!root) return [];
  return entries(area, root).flatMap((entry) => {
    const t = load(area, entry);
    if (!t) return [];
    const kind =
      area === "sites"
        ? (t as { kind: string }).kind
        : area === "marketing"
          ? (t as { type: string }).type
          : undefined;
    return [
      {
        area,
        id: t.id,
        name: t.name,
        description: t.description,
        tier: t.tier,
        category: t.category,
        locale: t.locale,
        ...(kind ? { kind } : {}),
        thumb: thumbFor(area, t),
      },
    ];
  });
}

/** One template with fresh ids, or null when it does not exist or is invalid. */
export function getTemplate(area: TemplateArea, id: string): TemplateResult | null {
  const root = templatesRoot();
  if (!root || !TEMPLATE_AREAS.includes(area)) return null;
  const entry = entries(area, root).find((item) => item.file === `${id}.json`);
  if (!entry) return null;
  const template = load(area, entry);
  return template ? ({ area, template } as TemplateResult) : null;
}
