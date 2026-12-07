"use client";
import { useTranslations } from "next-intl";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Button,
  Field,
  FieldLabel,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import type { CrmImportMode, CrmImportObject } from "@systemcraft/shared";
import {
  importFields,
  mappingValidation,
  type ImportCompanySource,
} from "@/features/crm/import/lib/fields";
import { orpc } from "@/lib/orpc/client";
import type { ParsedFile } from "../types";

/** The mapping screen: one field per column, plus the object's policy panel. */
export function MapStep({
  object,
  file,
  mode,
  mappings,
  companySource,
  defaultStageId,
  onMappingsChange,
  onCompanySourceChange,
  onDefaultStageChange,
  onBack,
  onContinue,
}: {
  object: CrmImportObject;
  file: ParsedFile;
  mode: CrmImportMode;
  mappings: Record<string, number>;
  companySource: ImportCompanySource | null;
  defaultStageId: string | null;
  onMappingsChange: (mappings: Record<string, number>) => void;
  onCompanySourceChange: (source: ImportCompanySource | null) => void;
  onDefaultStageChange: (stageId: string) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const t = useTranslations("crm");
  const {
    data: { customFields },
  } = useSuspenseQuery(orpc.crm.listCustomFields.queryOptions());
  const {
    data: { companies },
  } = useSuspenseQuery(
    orpc.crm.listCompanies.queryOptions({ input: { filters: { groups: [] } } }),
  );
  const {
    data: { stages },
  } = useSuspenseQuery(orpc.crm.getSettings.queryOptions());

  const fields = importFields(object, customFields);
  const validation = mappingValidation(
    { object, mode, mappings, companySource, defaultStageId },
    file.rows,
    companies,
  );
  const canContinue = validation.blocking.length === 0;

  function changeMapping(column: number, fieldId: string) {
    const next: Record<string, number> = {};
    for (const [id, mappedColumn] of Object.entries(mappings)) {
      if (mappedColumn !== column) next[id] = mappedColumn;
    }
    if (fieldId !== "") next[fieldId] = column;
    onMappingsChange(next);
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          {t("back")}
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <div className="flex items-center gap-3 border-b px-4 py-2 text-[13px] text-muted-foreground">
          <span className="flex-1">
            {file.rows.length} rows · {file.headers.length} columns
          </span>
          <span className="w-56 shrink-0">{t("field")}</span>
        </div>
        {file.headers.map((header, index) => {
          const mappedFieldId =
            Object.entries(mappings).find(
              ([, column]) => column === index,
            )?.[0] ?? "";
          const preview = file.rows[0]?.[index] ?? "";
          return (
            <div
              key={index}
              className="flex items-center gap-3 border-b px-4 py-2 last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {header || t("column", { position: index + 1 })}
                </p>
                <p className="truncate text-[13px] text-muted-foreground">
                  {preview || t("noValueInTheFirstRow")}
                </p>
              </div>
              <Select
                value={mappedFieldId}
                onValueChange={(value) => {
                  if (value === null) return;
                  changeMapping(index, value);
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label={t("fieldForColumn", {
                    column: header || index + 1,
                  })}
                  className="w-56 shrink-0"
                >
                  <SelectValue>
                    {(value: unknown) =>
                      value
                        ? (fields.find((field) => field.id === value)?.label ??
                          "")
                        : t("skipColumn")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">{t("skipColumn")}</SelectItem>
                  {fields.map((field) => (
                    <SelectItem key={field.id} value={field.id}>
                      {field.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          );
        })}
      </div>

      {object !== "company" ? (
        <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <div>
            <p className="text-sm font-medium">{t("company")}</p>
            <p className="text-[13px] text-muted-foreground">
              Every imported {object === "contact" ? "contact" : "opportunity"}{" "}
              belongs to a company.
            </p>
          </div>
          <RadioGroup
            aria-label={t("whereTheCompanyComesFrom")}
            value={companySource?.kind ?? ""}
            onValueChange={(value) => {
              if (value === "column") onCompanySourceChange({ kind: "column" });
              if (value === "fixed") {
                const previous =
                  companySource?.kind === "fixed"
                    ? companySource.companyId
                    : "";
                onCompanySourceChange({
                  kind: "fixed",
                  // Preselect the workspace's first company when none was picked.
                  companyId:
                    previous !== "" && companies.some((c) => c.id === previous)
                      ? previous
                      : (companies[0]?.id ?? ""),
                });
              }
            }}
            className="gap-3"
          >
            <label className="flex cursor-pointer items-start gap-2.5">
              <RadioGroupItem value="column" />
              <span>
                <span className="block text-sm">{t("aCompanyNameColumn")}</span>
                <span className="block text-[13px] text-muted-foreground">
                  {t("mapAColumnToCompanyNameMissingNamesFailTheRow")}
                </span>
              </span>
            </label>
            <div className="flex items-start gap-2.5">
              <label className="flex cursor-pointer items-start gap-2.5">
                <RadioGroupItem value="fixed" />
                <span>
                  <span className="block text-sm">
                    {t("oneCompanyForEveryRow")}
                  </span>
                  <span className="block text-[13px] text-muted-foreground">
                    {companies.length === 0
                      ? t("addACompanyFirst")
                      : t("pickItBelow")}
                  </span>
                </span>
              </label>
              <Select
                value={
                  companySource?.kind === "fixed" ? companySource.companyId : ""
                }
                disabled={companySource?.kind !== "fixed"}
                onValueChange={(value) => {
                  if (value === null) return;
                  onCompanySourceChange({ kind: "fixed", companyId: value });
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label={t("defaultCompany")}
                  className="w-56 shrink-0"
                >
                  <span>
                    {companies.find(
                      (company) =>
                        companySource?.kind === "fixed" &&
                        company.id === companySource.companyId,
                    )?.name ?? t("pickACompany")}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {companies.map((company) => (
                    <SelectItem key={company.id} value={company.id}>
                      {company.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </RadioGroup>
        </div>
      ) : null}

      {object === "opportunity" ? (
        <Field>
          <FieldLabel htmlFor="import-default-stage">
            {t("defaultStage")}
          </FieldLabel>
          <Select
            value={defaultStageId ?? ""}
            onValueChange={(value) => {
              if (value === null) return;
              onDefaultStageChange(value);
            }}
          >
            <SelectTrigger id="import-default-stage" className="w-64">
              <span>
                {stages.find((stage) => stage.id === defaultStageId)?.name ??
                  t("pickAStage")}
              </span>
            </SelectTrigger>
            <SelectContent>
              {stages.map((stage) => (
                <SelectItem key={stage.id} value={stage.id}>
                  {stage.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-[13px] text-muted-foreground">
            {stages.length === 0
              ? t("createAPipelineStageFirst")
              : t("everyImportedOpportunityStartsInThisStage")}
          </p>
        </Field>
      ) : null}

      {validation.warnings.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {validation.warnings.map((warning) => (
            <li key={warning} className="text-[13px] text-muted-foreground">
              {warning}
            </li>
          ))}
        </ul>
      ) : null}

      {validation.blocking.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {validation.blocking.map((problem) => (
            <li key={problem} className="text-sm text-destructive">
              {problem}
            </li>
          ))}
        </ul>
      ) : null}

      <div>
        <Button type="button" onClick={onContinue} disabled={!canContinue}>
          {t("continue")}
        </Button>
      </div>
    </div>
  );
}
