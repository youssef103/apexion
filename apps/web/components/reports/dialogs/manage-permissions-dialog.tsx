"use client";

import { useTranslations } from "next-intl";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import type { PermissionsConfig } from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";

const DEFAULT_PERMISSIONS: PermissionsConfig = {
  visibility: "private",
  memberIds: [],
};

export function ManagePermissionsDialog({
  report,
  open,
  onOpenChange,
  onSaved,
}: {
  report: { id: string; name: string } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (permissions: PermissionsConfig) => void;
}) {
  const t = useTranslations("reports");
  const queryClient = useQueryClient();
  const [permissions, setPermissions] =
    useState<PermissionsConfig>(DEFAULT_PERMISSIONS);
  const [error, setError] = useState<string | null>(null);

  const { data: record } = useQuery({
    ...orpc.reports.get.queryOptions({
      input: { reportId: report?.id ?? "" },
    }),
    enabled: open && !!report,
  });
  const { data: members } = useQuery({
    ...orpc.users.list.queryOptions(),
    enabled: open,
  });

  const [synced, setSynced] = useState<string | null>(null);
  if (open && record) {
    const version = `${record.id}:${record.updatedAt}`;
    if (synced !== version) {
      setSynced(version);
      setPermissions(record.permissions);
      setError(null);
    }
  }

  const save = useMutation(
    orpc.reports.update.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: orpc.reports.key() });
        onSaved?.(permissions);
        onOpenChange(false);
      },
      onError: (cause) => {
        setError(
          cause instanceof Error
            ? cause.message
            : t("dialog.failedPermissions"),
        );
      },
    }),
  );

  function toggleMember(userId: string) {
    setPermissions((current) => ({
      ...current,
      memberIds: current.memberIds.includes(userId)
        ? current.memberIds.filter((id) => id !== userId)
        : [...current.memberIds, userId],
    }));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("overview.managePermissions")}</DialogTitle>
          <DialogDescription>
            Visibility and member settings for{" "}
            {report?.name ?? t("dialog.thisReport")} are saved with the report.
            They aren&apos;t enforced yet, so every workspace member can still
            open it.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel>{t("common.visibility")}</FieldLabel>
            <Select
              value={permissions.visibility}
              items={[
                { value: "private", label: t("common.private") },
                { value: "workspace", label: t("common.workspace") },
              ]}
              onValueChange={(value) =>
                setPermissions((current) => ({
                  ...current,
                  visibility: value === "workspace" ? "workspace" : "private",
                }))
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="private">{t("common.private")}</SelectItem>
                <SelectItem value="workspace">
                  {t("common.workspace")}
                </SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>{t("dialog.individualMembers")}</FieldLabel>
            <div className="flex max-h-56 flex-col gap-2 overflow-y-auto rounded-lg border p-2">
              {members?.members.length ? (
                members.members.map((member) => (
                  <label
                    key={member.id}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-sm"
                  >
                    <Checkbox
                      checked={permissions.memberIds.includes(member.userId)}
                      onCheckedChange={() => toggleMember(member.userId)}
                    />
                    <span className="min-w-0 truncate">
                      {member.name}
                      {member.email ? (
                        <span className="text-muted-foreground">
                          {" "}
                          · {member.email}
                        </span>
                      ) : null}
                    </span>
                  </label>
                ))
              ) : (
                <p className="px-1 py-2 text-sm text-muted-foreground">
                  {t("dialog.noOtherMembers")}
                </p>
              )}
            </div>
          </Field>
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
            disabled={!report || !record || save.isPending}
            onClick={() => {
              if (report)
                save.mutate({ reportId: report.id, patch: { permissions } });
            }}
          >
            {save.isPending ? t("common.saving") : t("dialog.savePermissions")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
