"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Badge } from "@systemcraft/design-system/components";
import type {
  TemplateArea,
  TemplateResult,
  TemplateSummary,
} from "@systemcraft/shared";
import { useLocale, useTranslations } from "next-intl";
import { client, orpc } from "@/lib/orpc/client";
import { TemplateThumb } from "./template-thumb";

/**
 * The predefined templates for one area. They are read from JSON files at
 * runtime (see `lib/templates/catalog.ts`); picking one fetches it with fresh
 * ids and hands it to `onPick`.
 */
export function TemplateLibrary({
  area,
  kind,
  onPick,
  disabled = false,
}: {
  area: TemplateArea;
  /** Narrows the list: a site kind (forms, funnels...) or a snippet type. */
  kind?: string;
  onPick: (template: TemplateResult) => void | Promise<void>;
  disabled?: boolean;
}) {
  const t = useTranslations("common.templateLibrary");
  const locale = useLocale();
  const list = useQuery({
    ...orpc.templates.list.queryOptions({ input: { area } }),
    staleTime: 5 * 60_000,
  });
  const pick = useMutation({
    mutationFn: async (summary: TemplateSummary) => {
      const result = await client.templates.get({ area, id: summary.id });
      await onPick(result);
    },
  });
  const ofKind = (list.data ?? []).filter((item) => !kind || item.kind === kind);
  // Show the templates written in the interface language; fall back to all
  // of them when none exist in it.
  const inLocale = ofKind.filter((item) => item.locale === locale);
  const items = inLocale.length > 0 ? inLocale : ofKind;

  if (list.isPending) {
    return <p className="text-sm text-muted-foreground">{t("loading")}</p>;
  }
  if (list.isError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {t("failed")}
      </p>
    );
  }
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("empty")}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      {pick.isError ? (
        <p role="alert" className="text-xs text-destructive">
          {pick.error instanceof Error && pick.error.message
            ? pick.error.message
            : t("pickFailed")}
        </p>
      ) : null}
      <ul className="grid gap-2 sm:grid-cols-2">
        {[...items]
          .sort((a, b) => Number(a.tier === "pro") - Number(b.tier === "pro"))
          .map((item) => (
            <li key={`${item.area}-${item.id}`}>
              <button
                type="button"
                disabled={disabled || pick.isPending}
                onClick={() => pick.mutate(item)}
                className="group flex h-full w-full flex-col gap-2.5 rounded-xl border bg-card p-2.5 text-start transition-all duration-150 outline-none hover:-translate-y-0.5 hover:border-foreground/25 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <TemplateThumb thumb={item.thumb} />
                <span className="min-w-0 px-0.5 pb-0.5">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">
                      {item.name}
                    </span>
                    <Badge
                      variant={item.tier === "pro" ? "default" : "secondary"}
                    >
                      {item.tier === "pro" ? t("pro") : t("free")}
                    </Badge>
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {item.description}
                  </span>
                </span>
              </button>
            </li>
          ))}
      </ul>
    </div>
  );
}
