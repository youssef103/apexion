"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
  Textarea,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { useId, useMemo, useState, type SyntheticEvent } from "react";
import type {
  CreateSiteTemplateInput,
  SiteTemplatePagePayload,
  SiteTemplateSection,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import {
  checkTemplateInput,
  stripTotal,
  TEMPLATE_NAME_MAX,
  type StripReport,
} from "./template-logic";
import { useTemplateErrorMessage } from "./use-templates";

export type SaveTemplateSource =
  | { kind: "section"; payload: SiteTemplateSection; report: StripReport }
  | { kind: "page"; payload: SiteTemplatePagePayload; report: StripReport };

/** Stops clicks, pointer and key events leaving the dialog through the React tree (it is rendered inside the canvas toolbar). */
const isolate = {
  onClick: (event: SyntheticEvent) => event.stopPropagation(),
  onPointerDown: (event: SyntheticEvent) => event.stopPropagation(),
  onKeyDown: (event: SyntheticEvent) => event.stopPropagation(),
};

function StripSummary({ report }: { report: StripReport }) {
  const t = useTranslations("sites");
  const parts = (
    [
      ["form", report.form],
      ["timer", report.timer],
      ["stepLink", report.stepLink],
      ["booking", report.booking],
    ] as const
  ).filter(([, count]) => count > 0);
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-muted/40 p-3 text-xs">
      <p className="font-medium">{t("templates.save.keptTitle")}</p>
      <p className="text-muted-foreground">{t("templates.save.kept")}</p>
      {stripTotal(report) > 0 ? (
        <>
          <p className="mt-1 font-medium">
            {t("templates.save.strippedTitle")}
          </p>
          <ul className="list-disc ps-4 text-muted-foreground">
            {parts.map(([kind, count]) => (
              <li key={kind}>
                {t(`templates.save.stripped.${kind}`, { count })}
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            {t("templates.save.strippedWhy")}
          </p>
        </>
      ) : (
        <p className="text-muted-foreground">
          {t("templates.save.nothingStripped")}
        </p>
      )}
    </div>
  );
}

/**
 * Name-and-save dialog for a section or a page. The source is computed by the
 * caller when the dialog opens, so what the dialog says it strips is what it
 * saves.
 */
export function SaveTemplateDialog({
  open,
  onOpenChange,
  source,
  defaultName,
  siteKind,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: SaveTemplateSource;
  defaultName: string;
  siteKind?: string;
  onSaved?: () => void;
}) {
  const t = useTranslations("sites");
  const errorMessage = useTemplateErrorMessage();
  const queryClient = useQueryClient();
  const nameId = useId();
  const descriptionId = useId();
  const [name, setName] = useState(defaultName);
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  const input = useMemo(
    () =>
      ({
        kind: source.kind,
        name: name.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(siteKind ? { siteKind } : {}),
        payload: source.payload,
      }) as CreateSiteTemplateInput,
    [source, name, description, siteKind],
  );
  const problem = name.trim() ? checkTemplateInput(input) : null;

  const save = useMutation({
    mutationFn: () => client.sites.createTemplate(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.sites.listTemplates.key(),
      });
      onOpenChange(false);
      onSaved?.();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!name.trim() || problem || save.isPending) return;
    setError(null);
    save.mutate();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && save.isPending) return;
        onOpenChange(next);
      }}
    >
      <DialogContent {...isolate}>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>
              {t(
                source.kind === "section"
                  ? "templates.save.sectionTitle"
                  : "templates.save.pageTitle",
              )}
            </DialogTitle>
            <DialogDescription>
              {t("templates.save.description")}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor={nameId}>{t("common.name")}</FieldLabel>
            <Input
              id={nameId}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={TEMPLATE_NAME_MAX}
              autoFocus
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={descriptionId}>
              {t("templates.save.descriptionLabel")}
            </FieldLabel>
            <Textarea
              id={descriptionId}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
              maxLength={500}
            />
          </Field>
          <StripSummary report={source.report} />
          {problem ? (
            <p className="text-sm text-destructive" role="alert">
              {t(`templates.save.problem.${problem}`)}
            </p>
          ) : null}
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={save.isPending}
              onClick={() => onOpenChange(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={!name.trim() || Boolean(problem) || save.isPending}
            >
              {save.isPending ? t("common.saving") : t("templates.save.action")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
