"use client";

import { useQueries } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";
import {
  AlertTriangleIcon,
  CircleCheckIcon,
  InfoIcon,
  OctagonAlertIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import type { SiteDocument } from "@systemcraft/shared";
import { useMergeCatalog } from "@/components/ui/merge-fields";
import { orpc } from "@/lib/orpc/client";
import {
  buildPublishChecklist,
  canPublishChecklist,
  linkedFormIds,
  linkedFormsFromRecords,
  type ChecklistIssue,
  type LinkedForm,
} from "./publish-checklist";

type PublishDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: SiteDocument;
  name: string;
  dirty: boolean;
  publishing: boolean;
  error: string | null;
  formsEnabled: boolean;
  onPublish: () => void;
  onJump: (target: NonNullable<ChecklistIssue["target"]>) => void;
};

/** Pre-publish review: blockers must be fixed, warnings are advisory. */
export function PublishDialog(props: PublishDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-w-xl">
        {/* The dialog content mounts only while open, so the review's data loads on demand. */}
        <PublishReview {...props} />
      </DialogContent>
    </Dialog>
  );
}

function PublishReview({
  open,
  onOpenChange,
  document,
  name,
  dirty,
  publishing,
  error,
  formsEnabled,
  onPublish,
  onJump,
}: PublishDialogProps) {
  const t = useTranslations("sites");
  const formIds = useMemo(() => linkedFormIds(document), [document]);
  const needsForms = open && formsEnabled && formIds.length > 0;
  const formQueries = useQueries({
    queries: formIds.map((id) => ({
      ...orpc.sites.get.queryOptions({ input: { id } }),
      enabled: needsForms,
      retry: false,
    })),
  });
  const formsLoading =
    needsForms && formQueries.some((query) => query.isPending);
  const formsFailed = needsForms && formQueries.some((query) => query.isError);
  const formMap = useMemo<ReadonlyMap<string, LinkedForm> | null>(() => {
    if (!needsForms) return formIds.length === 0 ? new Map() : null;
    if (formsLoading || formsFailed) return null;
    return linkedFormsFromRecords(
      formIds,
      formQueries.flatMap((query) =>
        query.data
          ? [
              {
                id: query.data.id,
                status: query.data.status,
                publishedVersion: query.data.publishedVersion,
              },
            ]
          : [],
      ),
    );
  }, [formIds, formQueries, formsFailed, formsLoading, needsForms]);
  const mergeCatalog = useMergeCatalog();
  // Keys are judged only once the workspace's fields and values have loaded.
  const merge = useMemo(
    () => ({
      catalog: mergeCatalog.status === "loading" ? null : mergeCatalog.groups,
      skipNamespaces: mergeCatalog.skipNamespaces,
    }),
    [mergeCatalog.groups, mergeCatalog.skipNamespaces, mergeCatalog.status],
  );
  const checklist = useMemo(
    () => buildPublishChecklist(document, { forms: formMap, merge }),
    [document, formMap, merge],
  );

  const describe = (issue: ChecklistIssue) =>
    t(`editor.issue.${issue.code}`, {
      name: issue.name ?? "",
      detail: issue.detail ?? "",
    });

  const renderList = (
    issues: ChecklistIssue[],
    tone: "blocker" | "warning" | "info",
  ) => (
    <ul className="flex flex-col gap-1.5">
      {issues.map((issue, index) => (
        <li
          key={`${issue.code}-${issue.target?.id ?? ""}-${index}`}
          className="flex items-start gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm"
        >
          {tone === "blocker" ? (
            <OctagonAlertIcon
              className="mt-0.5 size-4 shrink-0 text-destructive"
              aria-hidden
            />
          ) : tone === "info" ? (
            <InfoIcon
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
          ) : (
            <AlertTriangleIcon
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
          )}
          <span className="min-w-0 flex-1">{describe(issue)}</span>
          {issue.target ? (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                onOpenChange(false);
                onJump(issue.target!);
              }}
            >
              {t("editor.checklist.fix")}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("editor.checklist.title", { name })}</DialogTitle>
        <DialogDescription>
          {dirty
            ? t("editor.checklist.descriptionDirty")
            : t("editor.checklist.description")}
        </DialogDescription>
      </DialogHeader>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {formsFailed ? (
        <p className="text-sm text-destructive" role="alert">
          {t("editor.checklist.formsCheckFailed")}{" "}
          <Button
            type="button"
            size="xs"
            variant="link"
            onClick={() =>
              void Promise.all(formQueries.map((query) => query.refetch()))
            }
          >
            {t("common.retry")}
          </Button>
        </p>
      ) : null}
      <div className="flex max-h-[55vh] flex-col gap-4 overflow-y-auto">
        {checklist && checklist.issues.length === 0 ? (
          <p className="flex items-center gap-2 text-sm">
            <CircleCheckIcon className="size-4 text-brand" aria-hidden />
            {t("editor.checklist.allClear")}
          </p>
        ) : null}
        {checklist && checklist.blockers.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              {t("editor.checklist.blockers")}
              <Badge variant="destructive">{checklist.blockers.length}</Badge>
            </h3>
            {renderList(checklist.blockers, "blocker")}
          </section>
        ) : null}
        {checklist && checklist.warnings.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              {t("editor.checklist.warnings")}
              <Badge variant="secondary">{checklist.warnings.length}</Badge>
            </h3>
            {renderList(checklist.warnings, "warning")}
          </section>
        ) : null}
        {checklist && checklist.infos.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">
              {t("editor.checklist.infos")}
            </h3>
            {renderList(checklist.infos, "info")}
          </section>
        ) : null}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("common.cancel")}
        </Button>
        <Button
          disabled={
            !canPublishChecklist({
              publishing,
              formsLoading,
              formsFailed,
              blockers: checklist?.blockers.length ?? 0,
            })
          }
          onClick={onPublish}
        >
          {publishing
            ? t("editor.publishing")
            : checklist && checklist.warnings.length > 0
              ? t("editor.checklist.publishAnyway")
              : dirty
                ? t("editor.checklist.saveAndPublish")
                : t("editor.publish")}
        </Button>
      </DialogFooter>
    </>
  );
}
