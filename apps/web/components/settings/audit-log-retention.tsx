"use client";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { AUDIT_LOG_RETENTION_DAYS } from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";

/**
 * How long the workspace keeps audit events. The hourly cleanup deletes
 * anything older, for feature and CRM events alike.
 */
export function AuditLogRetention() {
  const t = useTranslations("settings.auditLogs.retention");
  const labelId = useId();
  const queryClient = useQueryClient();
  const settingsQuery = orpc.auditLogs.getSettings.queryOptions();
  const { data } = useSuspenseQuery(settingsQuery);

  const save = useMutation({
    mutationFn: async (retentionDays: number) => {
      const [error, saved] = await safe(
        client.auditLogs.updateSettings({ retentionDays }),
      );
      if (error) throw error;
      return saved;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(settingsQuery.queryKey, saved);
      toast.success(t("saved", { days: saved.retentionDays }));
    },
    onError: () => toast.error(t("saveFailed")),
  });

  return (
    <section
      aria-labelledby={labelId}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 id={labelId} className="text-sm font-medium">
          {t("label")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <Select
        value={String(data.retentionDays)}
        disabled={save.isPending}
        onValueChange={(value) => {
          const days = Number(value);
          if (days !== data.retentionDays) save.mutate(days);
        }}
      >
        <SelectTrigger className="w-40" aria-labelledby={labelId}>
          <SelectValue>
            {(value: unknown) => t("option", { days: Number(value) })}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {AUDIT_LOG_RETENTION_DAYS.map((days) => (
            <SelectItem key={days} value={String(days)}>
              {t("option", { days })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </section>
  );
}
