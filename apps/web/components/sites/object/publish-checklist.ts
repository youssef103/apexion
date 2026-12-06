import type { BlogPost, SiteBlock, SiteDocument, SitePage } from "@systemcraft/shared";
import { blocksOfPage, isPageDocument, pagesOf } from "./document-helpers";
import { htmlToText } from "../blog-editor-logic";
import {
  bakedInIssue,
  pageMergeIssues,
  type MergeChecklistContext,
} from "./publish-checklist-merge";

export type IssueSeverity = "blocker" | "warning" | "info";

export type IssueCode =
  | "noPages"
  | "duplicateSlug"
  | "emptyPage"
  | "missingSeoTitle"
  | "missingSeoDescription"
  | "unlinkedStep"
  | "brokenStepLink"
  | "buttonWithoutLink"
  | "formNotSelected"
  | "formUnpublished"
  | "countdownNoTimer"
  | "imageNoUrl"
  | "splitTestIncomplete"
  | "noPublishedPosts"
  | "postEmptyContent"
  | "postMissingDescription"
  | "postDuplicateSlug"
  | "scheduledNotLive"
  | "noFields"
  | "mergeMalformed"
  | "mergeUrlOrigin"
  | "mergeNoFallback"
  | "mergeUnknown"
  | "mergeBakedIn";

export type ChecklistIssue = {
  code: IssueCode;
  severity: IssueSeverity;
  /** Page or post title for `{name}` in the message. */
  name?: string;
  /** The first offending token or span, for messages about merge fields. */
  detail?: string;
  /** Where the fix lives, so the UI can offer a jump link. */
  target?: { tab: "builder" | "seo" | "edit"; id?: string };
};

export type LinkedForm = { published: boolean };

export function linkedFormsFromRecords(
  ids: readonly string[],
  records: readonly {
    id: string;
    status: string;
    publishedVersion: number | null;
  }[],
): ReadonlyMap<string, LinkedForm> {
  const byId = new Map(records.map((record) => [record.id, record]));
  return new Map(
    ids.map((id) => {
      const record = byId.get(id);
      return [
        id,
        {
          published:
            record?.status === "published" && record.publishedVersion !== null,
        },
      ];
    }),
  );
}

export type ChecklistContext = {
  /** Linked forms by id; `null` while still loading so unknown is not reported. */
  forms: ReadonlyMap<string, LinkedForm> | null;
  /** The workspace's merge fields; without it only structural merge problems are reported. */
  merge?: MergeChecklistContext;
};

export type ChecklistResult = {
  issues: ChecklistIssue[];
  blockers: ChecklistIssue[];
  warnings: ChecklistIssue[];
  /** Notes that never need a fix, such as custom values being copied in at publish. */
  infos: ChecklistIssue[];
};

export function canPublishChecklist(input: {
  publishing: boolean;
  formsLoading: boolean;
  formsFailed: boolean;
  blockers: number;
}): boolean {
  return (
    !input.publishing &&
    !input.formsLoading &&
    !input.formsFailed &&
    input.blockers === 0
  );
}

const URL_BUTTON = /^https?:\/\/\S+\s+\S/;
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function issue(
  code: IssueCode,
  severity: IssueSeverity,
  extra: Pick<ChecklistIssue, "name" | "target"> = {},
): ChecklistIssue {
  return { code, severity, ...extra };
}

/** Form ids referenced by form blocks, for the caller to look up. */
export function linkedFormIds(document: SiteDocument): string[] {
  if (!isPageDocument(document)) return [];
  const ids = new Set<string>();
  for (const page of pagesOf(document)) {
    for (const block of blocksOfPage(page)) {
      const formId = block.type === "form" ? block.settings["formId"] : undefined;
      if (formId && UUID.test(formId)) ids.add(formId);
    }
  }
  return [...ids];
}

function pageBlockIssues(
  page: SitePage,
  pageIds: Set<string>,
  isLastStep: boolean,
  isFunnel: boolean,
  context: ChecklistContext,
): ChecklistIssue[] {
  const name = page.name;
  const target = { tab: "builder", id: page.id } as const;
  const issues: ChecklistIssue[] = [];
  const blocks: SiteBlock[] = blocksOfPage(page);
  if (blocks.length === 0) {
    issues.push(issue("emptyPage", "warning", { name, target }));
    return issues;
  }
  let linksOut = false;
  for (const block of blocks) {
    if (block.type === "button") {
      const stepId = block.settings["stepId"];
      if (stepId) {
        if (!pageIds.has(stepId)) {
          issues.push(issue("brokenStepLink", "warning", { name, target }));
        } else if (stepId !== page.id) linksOut = true;
      } else if (URL_BUTTON.test(block.content)) {
        linksOut = true;
      } else {
        issues.push(issue("buttonWithoutLink", "warning", { name, target }));
      }
    } else if (block.type === "form") {
      const formId = block.settings["formId"];
      if (!formId) {
        issues.push(issue("formNotSelected", "warning", { name, target }));
      } else if (context.forms) {
        const form = context.forms.get(formId);
        if (!form || !form.published) {
          issues.push(issue("formUnpublished", "warning", { name, target }));
        }
      }
    } else if (block.type === "countdown" && !block.settings["timerId"]) {
      issues.push(issue("countdownNoTimer", "warning", { name, target }));
    } else if (block.type === "image" && !block.settings["url"]) {
      issues.push(issue("imageNoUrl", "warning", { name, target }));
    }
  }
  if (isFunnel && !isLastStep && !linksOut) {
    issues.push(issue("unlinkedStep", "warning", { name, target }));
  }
  return issues;
}

function pageDocumentIssues(
  document: Extract<SiteDocument, { kind: "funnels" | "websites" }>,
  context: ChecklistContext,
): ChecklistIssue[] {
  const pages = pagesOf(document);
  if (pages.length === 0) return [issue("noPages", "blocker")];
  const issues: ChecklistIssue[] = [];
  const pageIds = new Set(pages.map((page) => page.id));
  const seen = new Set<string>();
  const isFunnel = document.kind === "funnels";
  pages.forEach((page, index) => {
    if (seen.has(page.slug)) {
      issues.push(
        issue("duplicateSlug", "blocker", {
          name: page.name,
          target: { tab: "seo", id: page.id },
        }),
      );
    }
    seen.add(page.slug);
    issues.push(
      ...pageBlockIssues(
        page,
        pageIds,
        index === pages.length - 1,
        isFunnel,
        context,
      ),
      ...pageMergeIssues(page, context.merge ?? { catalog: null }),
    );
    if (!page.seo.title.trim()) {
      issues.push(
        issue("missingSeoTitle", "warning", {
          name: page.name,
          target: { tab: "seo", id: page.id },
        }),
      );
    }
    if (!page.seo.description.trim()) {
      issues.push(
        issue("missingSeoDescription", "warning", {
          name: page.name,
          target: { tab: "seo", id: page.id },
        }),
      );
    }
  });
  if (
    document.kind === "funnels" &&
    document.splitTest.enabled &&
    (!document.splitTest.control || !document.splitTest.variation)
  ) {
    issues.push(issue("splitTestIncomplete", "warning"));
  }
  issues.push(...bakedInIssue(pages));
  return issues;
}

export function blogPostIssues(
  post: BlogPost,
  posts: readonly BlogPost[],
): ChecklistIssue[] {
  const name = post.title;
  const target = { tab: "edit", id: post.id } as const;
  const issues: ChecklistIssue[] = [];
  if (!htmlToText(post.content)) {
    issues.push(issue("postEmptyContent", "warning", { name, target }));
  }
  if (!post.description.trim()) {
    issues.push(issue("postMissingDescription", "warning", { name, target }));
  }
  if (posts.some((other) => other.id !== post.id && other.slug === post.slug)) {
    issues.push(issue("postDuplicateSlug", "blocker", { name, target }));
  }
  return issues;
}

function blogIssues(
  document: Extract<SiteDocument, { kind: "blogs" }>,
): ChecklistIssue[] {
  const issues: ChecklistIssue[] = [];
  const published = document.posts.filter((post) => post.status === "published");
  if (published.length === 0) {
    issues.push(issue("noPublishedPosts", "warning", { target: { tab: "edit" } }));
  }
  for (const post of published) {
    issues.push(...blogPostIssues(post, published));
  }
  for (const post of document.posts) {
    if (post.status === "scheduled") {
      issues.push(
        issue("scheduledNotLive", "warning", {
          name: post.title,
          target: { tab: "edit", id: post.id },
        }),
      );
    }
  }
  return issues;
}

/** What to fix before publishing. Blockers would make the publish fail or produce a broken address. */
export function buildPublishChecklist(
  document: SiteDocument,
  context: ChecklistContext = { forms: null },
): ChecklistResult {
  let issues: ChecklistIssue[] = [];
  if (isPageDocument(document)) {
    issues = pageDocumentIssues(document, context);
  } else if (document.kind === "blogs") {
    issues = blogIssues(document);
  } else if (
    (document.kind === "forms" ||
      document.kind === "surveys" ||
      document.kind === "quizzes") &&
    document.fields.length === 0
  ) {
    issues = [issue("noFields", "warning", { target: { tab: "edit" } })];
  }
  return {
    issues,
    blockers: issues.filter((entry) => entry.severity === "blocker"),
    warnings: issues.filter((entry) => entry.severity === "warning"),
    infos: issues.filter((entry) => entry.severity === "info"),
  };
}
