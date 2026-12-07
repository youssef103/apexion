"use client";
import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";
import { Button, ScrollArea } from "@systemcraft/design-system/components";
import type { CrmImportObject, CrmImportRun } from "@systemcraft/shared";
import { routes, type AppRoute } from "@/lib/routes";
import {
  ImportStatusBadge,
  importModeLabel,
  importObjectLabel,
} from "@/components/ui/crm-import-run-badges";

/** Where an imported object's records show up. */
function resultLink(
  object: CrmImportObject,
  t: (key: string) => string,
): {
  href: AppRoute;
  label: string;
} {
  switch (object) {
    case "contact":
      return { href: routes.crm, label: t("viewInContacts") };
    case "company":
      return { href: routes.crmCompanies, label: t("viewInCompanies") };
    case "opportunity":
      return { href: routes.crmPipeline, label: t("viewInPipeline") };
    default: {
      const unhandled: never = object;
      throw new Error(`Unhandled object: ${String(unhandled)}`);
    }
  }
}

/** The done screen: the run's outcome and where to see it. */
export function DoneStep({
  result,
  object,
  onImportAnother,
}: {
  result: CrmImportRun;
  object: CrmImportObject;
  onImportAnother: () => void;
}) {
  const t = useTranslations("crm");
  const link = resultLink(object, t);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium">
            {importObjectLabel(result.object, t)} ·{" "}
            {importModeLabel(result.mode, t)}
          </p>
          <ImportStatusBadge status={result.status} />
        </div>
        <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          <li>{result.createdCount} created</li>
          <li>{result.updatedCount} updated</li>
          <li>{result.skippedCount} skipped</li>
          <li>{result.failedCount} failed</li>
        </ul>
        {result.errors.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{t("failedRows")}</p>
            <ScrollArea className="max-h-56">
              <ul className="flex flex-col gap-1 pe-2">
                {result.errors.map((error) => (
                  <li key={error.row} className="text-[13px] text-destructive">
                    Row {error.row}: {error.message}
                  </li>
                ))}
              </ul>
            </ScrollArea>
            {result.failedCount > result.errors.length ? (
              <p className="text-[13px] text-muted-foreground">
                Showing the first {result.errors.length} of {result.failedCount}{" "}
                failed rows.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          nativeButton={false}
          render={<Link href={link.href} />}
        >
          {link.label}
        </Button>
        <Button type="button" variant="outline" onClick={onImportAnother}>
          {t("importAnotherFile")}
        </Button>
      </div>
    </div>
  );
}
