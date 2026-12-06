"use client";

import { safe } from "@orpc/client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Field,
  FieldError,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import { CheckIcon, CopyIcon, LinkIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import {
  createPortalInviteSchema,
  type CreatePortalInviteInput,
  type PortalInvite,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { portalInviteStatus } from "@/lib/sites/portal-ui";
import { ConfirmDialog } from "../area/confirm-dialog";
import { formatSiteDate } from "../sites-area-logic";
import { PortalQueryError, PortalQueryLoading } from "./portal-query-state";

/**
 * Invite management. The API stores only a hash of each link, so a link can
 * be copied once when it is created; to share it again, create a new one.
 */
export function PortalInvitesTab({ objectId }: { objectId: string }) {
  const t = useTranslations("sites");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const formId = useId();
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ label: string; url: string } | null>(
    null,
  );
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const [pendingRevoke, setPendingRevoke] = useState<PortalInvite | null>(null);
  const invitesQuery = useQuery(
    orpc.portal.invites.queryOptions({ input: { id: objectId } }),
  );
  const invites = invitesQuery.data;
  const form = useForm<CreatePortalInviteInput>({
    resolver: zodResolver(createPortalInviteSchema),
    defaultValues: { objectId, label: "", email: "" },
  });

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: orpc.portal.key() });

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  const createInvite = useMutation({
    mutationFn: async (values: CreatePortalInviteInput) => {
      const [err, result] = await safe(client.portal.createInvite(values));
      if (err) throw err;
      return result;
    },
    onSuccess: async (result) => {
      setError(null);
      const url = `${window.location.origin}${result.url}`;
      setCreated({ label: result.label, url });
      form.reset({ objectId, label: "", email: "" });
      void copy(url);
      await refresh();
    },
    onError: (err: Error) => setError(err.message || t("portal.inviteFailed")),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => client.portal.revokeInvite({ id }),
    onSuccess: async () => {
      setPendingRevoke(null);
      setError(null);
      await refresh();
    },
    onError: (err: Error) => {
      setPendingRevoke(null);
      setError(err.message || t("portal.revokeFailed"));
    },
  });

  return (
    <div className="mt-4 flex flex-col gap-4">
      <form
        id={formId}
        className="grid max-w-2xl gap-3 sm:grid-cols-[1fr_1.4fr_auto]"
        onSubmit={form.handleSubmit((values) => createInvite.mutate(values))}
        noValidate
      >
        <Field>
          <FieldLabel htmlFor={`${formId}-name`}>
            {t("portal.inviteName")}
          </FieldLabel>
          <Input
            id={`${formId}-name`}
            placeholder={t("portal.inviteNamePlaceholder")}
            maxLength={120}
            aria-invalid={!!form.formState.errors.label}
            {...form.register("label")}
          />
          <FieldError>{form.formState.errors.label?.message}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${formId}-email`}>
            {t("portal.clientEmail")}
          </FieldLabel>
          <Input
            id={`${formId}-email`}
            type="email"
            placeholder="client@example.com"
            autoComplete="off"
            aria-invalid={!!form.formState.errors.email}
            {...form.register("email")}
          />
          <FieldError>{form.formState.errors.email?.message}</FieldError>
        </Field>
        <div className="flex items-start pt-6">
          <Button type="submit" disabled={createInvite.isPending}>
            <LinkIcon className="size-4" aria-hidden="true" />{" "}
            {createInvite.isPending
              ? t("common.creating")
              : t("portal.createLink")}
          </Button>
        </div>
      </form>
      <p className="-mt-2 text-xs text-muted-foreground">
        {t("portal.linkNote")}
      </p>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {created ? (
        <div
          className="flex flex-col gap-2 rounded-md border bg-muted/40 p-3"
          role="status"
        >
          <p className="text-sm font-medium">
            {t("portal.linkReady", { name: created.label })}
          </p>
          <div className="flex gap-2">
            <Input
              readOnly
              value={created.url}
              aria-label={t("portal.inviteLink")}
              onFocus={(event) => event.currentTarget.select()}
              className="font-mono text-xs"
            />
            <Button variant="outline" onClick={() => void copy(created.url)}>
              {copyState === "copied" ? (
                <CheckIcon className="size-4" aria-hidden="true" />
              ) : (
                <CopyIcon className="size-4" aria-hidden="true" />
              )}{" "}
              {copyState === "copied"
                ? t("common.linkCopied")
                : t("common.copyLink")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {copyState === "failed"
              ? t("portal.copyFailed")
              : t("portal.linkShownOnce")}
          </p>
        </div>
      ) : null}

      {invites === undefined ? (
        invitesQuery.isError ? (
          <PortalQueryError
            onRetry={() => void invitesQuery.refetch()}
            retrying={invitesQuery.isFetching}
          />
        ) : (
          <PortalQueryLoading />
        )
      ) : invites.length === 0 ? (
        <p className="rounded-md border p-4 text-sm text-muted-foreground">
          {t("portal.noInvites")}
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {invites.map((invite) => {
            const status = portalInviteStatus(invite);
            return (
              <li
                key={invite.id}
                className="flex flex-wrap items-center gap-3 p-3 text-sm"
              >
                <div className="me-auto min-w-0">
                  <p className="truncate font-medium">{invite.label}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {invite.email}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {t("portal.createdOn", {
                      date: formatSiteDate(invite.createdAt, locale),
                    })}
                    {" · "}
                    {invite.lastUsedAt
                      ? t("portal.lastOpened", {
                          date: formatSiteDate(invite.lastUsedAt, locale),
                        })
                      : t("portal.neverOpened")}
                  </p>
                </div>
                <Badge variant={status === "active" ? "secondary" : "outline"}>
                  {status === "revoked"
                    ? t("portal.revoked")
                    : status === "active"
                      ? t("portal.active")
                      : t("portal.pending")}
                </Badge>
                {status !== "revoked" ? (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        form.reset({
                          objectId,
                          label: invite.label,
                          email: invite.email,
                        });
                        form.setFocus("label");
                      }}
                    >
                      {t("portal.reissue")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setPendingRevoke(invite)}
                      aria-label={t("portal.revokeNamed", {
                        name: invite.label,
                      })}
                    >
                      {t("portal.revoke")}
                    </Button>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={pendingRevoke !== null}
        title={t("portal.revokeTitle")}
        description={t("portal.revokeDescription", {
          name: pendingRevoke?.label ?? "",
          email: pendingRevoke?.email ?? "",
        })}
        confirmLabel={t("portal.revoke")}
        pendingLabel={t("portal.revoking")}
        pending={revoke.isPending}
        onClose={() => setPendingRevoke(null)}
        onConfirm={() => pendingRevoke && revoke.mutate(pendingRevoke.id)}
      />
    </div>
  );
}
