"use client";
import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import { useTranslations } from "next-intl";

import { client, orpc } from "@/lib/orpc/client";
import { safe } from "@orpc/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, InfoIcon, Loader2Icon, UsersIcon } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  FieldDescription,
  FieldLabel,
} from "@systemcraft/design-system/components";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/ui/select";
import { CRM_ACCESS_LEVELS } from "@systemcraft/shared";
import { crmErrorMessage } from "@/features/crm/shared";

type AccessLevel = (typeof CRM_ACCESS_LEVELS)[number];
type Permission = { memberId: string; access: AccessLevel };

const ACCESS_LABELS = (
  t: (key: string) => string,
): Record<AccessLevel, string> => ({
  view: t("view"),
  edit: t("edit"),
  manage: "Manage",
});

export function PipelinePermissionsPanel({
  pipelineId,
}: {
  pipelineId: string;
}) {
  const t = useTranslations("crm");
  const ownerQuery = useQuery(orpc.owner.getCurrent.queryOptions());
  const permissionsQuery = useQuery(
    orpc.crm.listPipelinePermissions.queryOptions(),
  );

  if (ownerQuery.isPending || permissionsQuery.isPending) {
    return (
      <LoadingRegion label={t("loadingPermissions")}>
        <SkeletonRows rows={4} />
      </LoadingRegion>
    );
  }

  const owner = ownerQuery.data?.owner;
  const allPermissions = permissionsQuery.data?.permissions ?? [];
  const ownerPermission = allPermissions.find(
    (entry) => entry.pipelineId === pipelineId,
  );
  const memberId = ownerPermission?.memberId ?? owner?.id ?? "";

  return (
    <PermissionsEditor
      key={`${pipelineId}:${memberId}`}
      pipelineId={pipelineId}
      memberId={memberId}
      initialAccess={ownerPermission?.access ?? "manage"}
      permissions={allPermissions}
      ownerName={owner?.name}
      ownerEmail={owner?.email}
    />
  );
}

function PermissionsEditor({
  pipelineId,
  memberId,
  initialAccess,
  permissions,
  ownerName,
  ownerEmail,
}: {
  pipelineId: string;
  memberId: string;
  initialAccess: AccessLevel;
  permissions: { pipelineId: string; memberId: string; access: AccessLevel }[];
  ownerName: string | undefined;
  ownerEmail: string | undefined;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [access, setAccess] = useState<AccessLevel>(initialAccess);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save() {
    if (!memberId) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    const nextPermissions: Permission[] = [
      ...permissions
        .filter((entry) => entry.pipelineId !== pipelineId)
        .map((entry) => ({ memberId: entry.memberId, access: entry.access })),
      { memberId, access },
    ];
    const [failure, updated] = await safe(
      client.crm.updatePipelinePermissions({
        pipelineId,
        permissions: nextPermissions,
      }),
    );
    setSaving(false);
    if (!updated) {
      setError(
        crmErrorMessage(failure, t("couldnTSaveThesePermissionsTryAgain")),
      );
      return;
    }
    queryClient.setQueryData(
      orpc.crm.listPipelinePermissions.queryKey(),
      updated,
    );
    setSaved(true);
  }

  return (
    <div className="flex flex-col gap-4">
      <FieldLabel>{t("access")}</FieldLabel>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/40 p-3 ring-1 ring-foreground/10">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-secondary-foreground">
            <UsersIcon className="size-4" aria-hidden />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="flex items-center gap-2">
              <span className="truncate text-sm font-medium">
                {ownerName ?? t("workspaceOwner")}
              </span>
              <Badge variant="secondary">{t("owner")}</Badge>
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {ownerEmail ?? t("theOnlyMemberInThisWorkspace")}
            </span>
          </span>
        </div>
        <Select
          value={access}
          onValueChange={(value) => {
            if (value && CRM_ACCESS_LEVELS.includes(value as AccessLevel)) {
              setAccess(value as AccessLevel);
              setSaved(false);
            }
          }}
        >
          <SelectTrigger className="w-32" aria-label={t("ownerAccessLevel")}>
            <SelectValue>
              {(value: unknown) =>
                ACCESS_LABELS(t)[value as AccessLevel] ?? String(value ?? "")
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {CRM_ACCESS_LEVELS.map((level) => (
              <SelectItem key={level} value={level}>
                {ACCESS_LABELS(t)[level]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
        <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <FieldDescription className="text-sm text-muted-foreground">
          {t("thisWorkspaceHasOneMemberInvitingTeammatesAndAssigningTh")}
        </FieldDescription>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p
          role="status"
          className="flex items-center gap-1.5 text-sm text-muted-foreground"
        >
          <CheckIcon className="size-4" aria-hidden />

          {t("permissionsSaved")}
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button
          type="button"
          onClick={() => void save()}
          disabled={saving || !memberId}
        >
          {saving ? (
            <Loader2Icon
              className="animate-spin"
              data-icon="inline-start"
              aria-hidden
            />
          ) : null}
          Save permissions
        </Button>
      </div>
    </div>
  );
}
