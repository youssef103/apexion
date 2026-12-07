"use client";

import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useWatch } from "react-hook-form";
import { Link } from "@/i18n/navigation";
import { Checkbox } from "@systemcraft/design-system/ui/checkbox";
import { FieldError } from "@systemcraft/design-system/components";
import { failureMessage } from "@/features/knowledge/helpers";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { routes } from "@/lib/routes";
import { orpc } from "@/lib/orpc/client";
import type { WidgetSettingsForm } from "./form";

/**
 * The agent answers from every knowledge base by default. An empty list keeps
 * new knowledge bases included automatically; picking a subset stores explicit
 * ids and always keeps at least one selected.
 *
 */
export function KnowledgeSection({ form }: { form: WidgetSettingsForm }) {
  const t = useTranslations("widget");
  const bases = useQuery(orpc.knowledgeParity.listBases.queryOptions());
  const selected = useWatch({
    control: form.control,
    name: "knowledgeBaseIds",
  });
  const all = bases.data ?? [];
  const allIds = all.map((base) => base.id);
  const explicit = selected ?? [];
  const effective =
    explicit.length > 0 ? explicit.filter((id) => allIds.includes(id)) : allIds;

  function setSelection(next: string[]) {
    const everythingSelected =
      next.length === allIds.length &&
      allIds.every((item) => next.includes(item));
    form.setValue("knowledgeBaseIds", everythingSelected ? [] : next, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }

  function toggle(id: string) {
    const next = effective.includes(id)
      ? effective.filter((item) => item !== id)
      : [...effective, id];
    setSelection(next);
  }

  return (
    <SettingsSection
      id="knowledge"
      title={t("settings.knowledge.title")}
      description={t("settings.knowledge.description")}
    >
      <SettingsRow
        label={t("settings.knowledge.used")}
        description={t("settings.knowledge.usedHint")}
      >
        {bases.isError ? (
          <FieldError>
            {failureMessage(bases.error, t("settings.knowledge.loadFailed"))}
          </FieldError>
        ) : bases.isPending ? (
          <LoadingRegion
            label={t("settings.knowledge.loading")}
            className="w-full"
          >
            <SkeletonRows rows={3} />
          </LoadingRegion>
        ) : all.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("settings.knowledge.empty")}{" "}
            <Link
              href={routes.knowledge}
              className="underline-offset-4 hover:underline"
            >
              {t("settings.knowledge.addOne")}
            </Link>
            .
          </p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg ring-1 ring-foreground/10">
            {all.map((base) => (
              <li key={base.id} className="flex items-center gap-3 px-3 py-2.5">
                <Checkbox
                  id={`knowledge-base-${base.id}`}
                  checked={effective.includes(base.id)}
                  disabled={
                    effective.length === 1 && effective.includes(base.id)
                  }
                  title={
                    effective.length === 1 && effective.includes(base.id)
                      ? t("settings.knowledge.keepOne")
                      : undefined
                  }
                  onCheckedChange={() => toggle(base.id)}
                  aria-label={t("settings.knowledge.use", { name: base.name })}
                />
                <label
                  htmlFor={`knowledge-base-${base.id}`}
                  className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5"
                >
                  <span className="truncate text-sm font-medium">
                    {base.name}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {base.description || t("settings.knowledge.noDescription")}{" "}
                    ·{" "}
                    {t("settings.knowledge.questions", {
                      count: base.suggestedQuestions.length,
                    })}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </SettingsRow>
    </SettingsSection>
  );
}
