"use client";

import { useTranslations } from "next-intl";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import { reportsTabRoute } from "@/lib/routes";
import { useRouter } from "next/navigation";

export function CloneReportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("reports");
  const router = useRouter();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSelected("");
      setError(null);
    }
  }

  const { data } = useQuery({
    ...orpc.reports.list.queryOptions({
      input: { search: "", page: 1, pageSize: 100, sort: "createdAt" },
    }),
    enabled: open,
  });

  const clone = useMutation(
    orpc.reports.duplicate.mutationOptions({
      onSuccess: async (record) => {
        await queryClient.invalidateQueries({ queryKey: orpc.reports.key() });
        onOpenChange(false);
        router.push(`${reportsTabRoute("custom-reports")}/${record.id}`);
      },
      onError: (cause) => {
        setError(
          cause instanceof Error ? cause.message : t("overview.failedClone"),
        );
      },
    }),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("new.source3Title")}</DialogTitle>
          <DialogDescription>{t("dialog.cloneDescription")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Select
            value={selected}
            items={(data?.reports ?? []).map((report) => ({
              value: report.id,
              label: report.name,
            }))}
            onValueChange={(value) => setSelected(value ?? "")}
          >
            <SelectTrigger
              className="w-full"
              aria-label={t("dialog.reportToClone")}
            >
              <SelectValue placeholder={t("dialog.chooseReport")} />
            </SelectTrigger>
            <SelectContent>
              {data?.reports.map((report) => (
                <SelectItem key={report.id} value={report.id}>
                  {report.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {data?.total === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("dialog.noReportsToClone")}
            </p>
          ) : null}
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!selected || clone.isPending}
            onClick={() => clone.mutate({ reportId: selected })}
          >
            {clone.isPending ? t("overview.cloning") : t("overview.clone")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
