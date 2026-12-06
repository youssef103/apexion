"use client";

import {
  Button,
  Field,
  FieldLabel,
  Input,
  Switch,
} from "@systemcraft/design-system/components";
import { CopyIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { slugify, validatePageSlug } from "../page-builder-state";
import { PanelSection } from "./controls";
import { useBuilderActions, useBuilderView } from "./contexts";
import { useDraft } from "./use-draft";

/** Page name, address and funnel options: what the inspector shows with nothing selected. */
export function PageSettingsPanel() {
  const t = useTranslations("sites");
  const id = useId();
  const actions = useBuilderActions();
  const { active, pages, document } = useBuilderView();
  const name = useDraft(active?.name ?? "");
  const slug = useDraft(active?.slug ?? "");
  if (!active) return null;

  const problem = validatePageSlug(slug.draft, pages, active.id);
  const nameEmpty = name.draft.trim() === "";
  const suggestion = slugify(name.draft);

  return (
    <>
      <PanelSection>
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>{t("builder.pageName")}</FieldLabel>
          <Input
            id={`${id}-name`}
            value={name.draft}
            maxLength={120}
            aria-invalid={nameEmpty || undefined}
            aria-describedby={nameEmpty ? `${id}-name-error` : undefined}
            onChange={(event) => {
              name.setDraft(event.target.value);
              if (event.target.value.trim()) actions.renamePage(event.target.value);
            }}
            onBlur={name.revert}
          />
          {nameEmpty ? (
            <p id={`${id}-name-error`} role="alert" className="text-xs text-destructive">
              {t("builder.inspector.nameRequired")}
            </p>
          ) : null}
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-slug`}>{t("builder.pageAddress")}</FieldLabel>
          <Input
            id={`${id}-slug`}
            value={slug.draft}
            maxLength={120}
            spellCheck={false}
            aria-invalid={problem ? true : undefined}
            aria-describedby={`${id}-slug-note`}
            onChange={(event) => {
              const raw = event.target.value.toLowerCase();
              slug.setDraft(raw);
              if (validatePageSlug(raw, pages, active.id) === null) actions.setPageSlug(raw.trim());
            }}
            onBlur={slug.revert}
          />
          <p
            id={`${id}-slug-note`}
            role={problem ? "alert" : undefined}
            className={problem ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
          >
            {problem
              ? t(`builder.inspector.slug.${problem}`)
              : t("builder.inspector.slug.ok", { slug: slug.draft.trim() })}
          </p>
          {suggestion && suggestion !== slug.draft && validatePageSlug(suggestion, pages, active.id) === null ? (
            <Button
              size="xs"
              variant="ghost"
              className="self-start"
              onClick={() => {
                actions.setPageSlug(suggestion);
              }}
            >
              {t("builder.inspector.slug.use", { slug: suggestion })}
            </Button>
          ) : null}
        </Field>
      </PanelSection>
      {document.kind === "funnels" ? (
        <PanelSection title={t("builder.splitTest")}>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor={`${id}-split`} className="text-sm">
              {t("builder.splitTest")}
            </label>
            <Switch
              id={`${id}-split`}
              checked={document.splitTest.enabled}
              onCheckedChange={(checked) => actions.setSplitTest({ enabled: checked })}
            />
          </div>
          {document.splitTest.enabled ? (
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor={`${id}-control`}>{t("builder.control")}</FieldLabel>
                <Input
                  id={`${id}-control`}
                  value={document.splitTest.control}
                  onChange={(event) => actions.setSplitTest({ control: event.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-variation`}>{t("builder.variation")}</FieldLabel>
                <Input
                  id={`${id}-variation`}
                  value={document.splitTest.variation}
                  onChange={(event) => actions.setSplitTest({ variation: event.target.value })}
                />
              </Field>
            </div>
          ) : null}
        </PanelSection>
      ) : null}
      <PanelSection title={t("builder.inspector.actions")}>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={actions.clonePage}>
            <CopyIcon /> {t("builder.clonePage")}
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={pages.length <= 1}
            onClick={actions.deletePage}
          >
            <Trash2Icon /> {t("builder.deletePage")}
          </Button>
        </div>
      </PanelSection>
    </>
  );
}
