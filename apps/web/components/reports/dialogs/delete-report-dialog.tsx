"use client";

import { useTranslations } from "next-intl";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";
import type { ReportSummary } from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";

export function DeleteReportDialog({
  report,
  open,
  onOpenChange,
  onDeleted,
}: {
  report: ReportSummary | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}) {
  const t = useTranslations("reports");
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const remove = useMutation(
    orpc.reports.delete.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: orpc.reports.key() });
        setError(null);
        onOpenChange(false);
        onDeleted?.();
      },
      onError: (cause) => {
        setError(
          cause instanceof Error ? cause.message : t("dialog.failedDelete"),
        );
      },
    }),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("builder.deleteReport")}</DialogTitle>
          <DialogDescription>
            {report
              ? `"${report.name}" will be removed from this workspace. This can't be undone.`
              : t("dialog.deleteDescriptionGeneric")}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={!report || remove.isPending}
            onClick={() => {
              if (report) remove.mutate({ reportId: report.id });
            }}
          >
            {remove.isPending
              ? t("dialog.deleting")
              : t("builder.deleteReport")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
