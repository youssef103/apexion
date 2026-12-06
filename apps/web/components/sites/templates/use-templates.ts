"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";
import type {
  SiteTemplate,
  SiteTemplatePagePayload,
  SiteTemplateSection,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import {
  BUILTIN_PAGE_TEMPLATES,
  BUILTIN_SECTION_TEMPLATES,
  type BuildContext,
} from "./builtin-data";

const SAVED_PAGE_SIZE = 50;

/** One template as the gallery and the create flow list it. */
export type TemplateEntry =
  | {
      key: string;
      source: "builtin" | "saved";
      kind: "section";
      id: string;
      name: string;
      description: string | null;
      /** Built-ins carry a category; saved templates a site kind hint. */
      category: string | null;
      payload: SiteTemplateSection;
    }
  | {
      key: string;
      source: "builtin" | "saved";
      kind: "page";
      id: string;
      name: string;
      description: string | null;
      category: string | null;
      payload: SiteTemplatePagePayload;
    };

/** Fresh ids from the platform uuid generator. */
export const newTemplateId = () => globalThis.crypto.randomUUID();

/**
 * Built-in templates resolved for the current locale. `entries` is stable per
 * locale (used for previews and filtering); `build` re-resolves a template so
 * each insert starts from freshly minted ids.
 */
export function useBuiltinTemplates() {
  const t = useTranslations("sites");

  const context = useCallback(
    (): BuildContext => ({
      text: (key) => t(`templates.content.${key}`),
      id: newTemplateId,
    }),
    [t],
  );

  const sections = useMemo(
    () =>
      BUILTIN_SECTION_TEMPLATES.filter((template) => template.gallery).map(
        (template): TemplateEntry => ({
          key: `builtin:section:${template.id}`,
          source: "builtin",
          kind: "section",
          id: template.id,
          name: t(`templates.content.${template.id}.name`),
          description: t(`templates.content.${template.id}.description`),
          category: template.category,
          payload: template.build(context()),
        }),
      ),
    [t, context],
  );

  const pages = useMemo(
    () =>
      BUILTIN_PAGE_TEMPLATES.map((template): TemplateEntry => ({
        key: `builtin:page:${template.id}`,
        source: "builtin",
        kind: "page",
        id: template.id,
        name: t(`templates.content.${template.id}.name`),
        description: t(`templates.content.${template.id}.description`),
        category: template.category,
        payload: template.build(context()),
      })),
    [t, context],
  );

  const build = useCallback(
    (kind: "section" | "page", id: string): TemplateEntry["payload"] | null => {
      const list: readonly {
        id: string;
        build: (ctx: BuildContext) => unknown;
      }[] =
        kind === "section" ? BUILTIN_SECTION_TEMPLATES : BUILTIN_PAGE_TEMPLATES;
      const template = list.find((candidate) => candidate.id === id);
      return template
        ? (template.build(context()) as TemplateEntry["payload"])
        : null;
    },
    [context],
  );

  return { sections, pages, build };
}

export function savedToEntry(template: SiteTemplate): TemplateEntry {
  return template.kind === "section"
    ? {
        key: `saved:${template.id}`,
        source: "saved",
        kind: "section",
        id: template.id,
        name: template.name,
        description: template.description,
        category: template.siteKind,
        payload: template.payload,
      }
    : {
        key: `saved:${template.id}`,
        source: "saved",
        kind: "page",
        id: template.id,
        name: template.name,
        description: template.description,
        category: template.siteKind,
        payload: template.payload,
      };
}

/** Saved templates of one kind, page by page. Nothing is fetched until `enabled`. */
export function useSavedTemplates(kind: "section" | "page", enabled: boolean) {
  const query = useInfiniteQuery({
    ...orpc.sites.listTemplates.infiniteOptions({
      input: (page: number) => ({ kind, page, pageSize: SAVED_PAGE_SIZE }),
      initialPageParam: 1,
      getNextPageParam: (last, pages) =>
        pages.length * SAVED_PAGE_SIZE < last.total ? last.page + 1 : undefined,
    }),
    enabled,
    retry: false,
  });
  const entries = useMemo(() => {
    const seen = new Set<string>();
    const out: TemplateEntry[] = [];
    for (const page of query.data?.pages ?? []) {
      for (const item of page.items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        out.push(savedToEntry(item));
      }
    }
    return out;
  }, [query.data]);
  return { query, entries };
}

/** Workspace-wide saved template count and cap, for the limit meter. */
export function useTemplateUsage(enabled: boolean) {
  const query = useQuery({
    ...orpc.sites.listTemplates.queryOptions({
      input: { page: 1, pageSize: 1 },
    }),
    enabled,
    retry: false,
  });
  return {
    total: query.data?.total ?? null,
    limit: query.data?.limit ?? null,
  };
}

/** The `code` of an oRPC error, when it has one. */
export function errorCode(error: unknown): string | null {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}

/** A user-facing message for a templates request that failed. */
export function useTemplateErrorMessage() {
  const t = useTranslations("sites");
  return useCallback(
    (error: unknown): string => {
      switch (errorCode(error)) {
        case "SITE_TEMPLATE_LIMIT": {
          const data = (error as { data?: { limit?: unknown } }).data;
          const limit = typeof data?.limit === "number" ? data.limit : 200;
          return t("templates.error.limit", { limit });
        }
        case "FEATURE_DISABLED":
          return t("templates.error.featureDisabled");
        case "NOT_FOUND":
          return t("templates.error.notFound");
        case "FORBIDDEN":
        case "UNAUTHORIZED":
          return t("templates.error.forbidden");
        default:
          return t("templates.error.generic");
      }
    },
    [t],
  );
}
