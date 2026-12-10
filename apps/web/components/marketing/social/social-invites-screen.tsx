"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import { CopyIcon, MailPlusIcon, SendIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import {
  ErrorNote,
  unwrap,
  useFormatDateTime,
  useReadableError,
  useRefreshSocial,
} from "./social-shared";

export function SocialInvitesScreen() {
  const t = useTranslations("marketing");
  const ts = useTranslations("marketing.socialPlanner");
  const readableError = useReadableError();
  const formatDate = useFormatDateTime();
  const refresh = useRefreshSocial();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<{ link: string; emailed: boolean } | null>(null);

  const invites = useQuery(orpc.marketing.socialPlanner.invites.list.queryOptions({ input: {} }));
  const create = useMutation({
    mutationFn: () =>
      unwrap(client.marketing.socialPlanner.invites.create({ email: email.trim() })),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => unwrap(client.marketing.socialPlanner.invites.revoke({ id })),
  });

  const validEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-3xl text-sm text-muted-foreground">{ts("invites.intro")}</p>
      {error ? <ErrorNote message={error} /> : null}
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Field className="min-w-64 flex-1">
          <FieldLabel>{t("common.email")}</FieldLabel>
          <Input
            type="email"
            value={email}
            placeholder="client@example.com"
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Button
          disabled={!validEmail || create.isPending}
          onClick={async () => {
            setError(null);
            try {
              const result = await create.mutateAsync();
              setFresh({ link: result.link, emailed: result.emailed });
              setEmail("");
              await refresh();
              toast.success(ts("invites.created"));
            } catch (err) {
              setError(readableError(err));
            }
          }}
        >
          <SendIcon className="size-4" /> {ts("invites.send")}
        </Button>
      </Card>

      {fresh ? (
        <Card className="flex flex-col gap-2 border-primary/40 p-4" role="status">
          <p className="text-sm font-medium">
            {fresh.emailed ? ts("invites.emailed") : ts("invites.notEmailed")}
          </p>
          <p className="text-xs text-muted-foreground">{ts("invites.shownOnce")}</p>
          <div className="flex items-center gap-2">
            <Input readOnly value={fresh.link} aria-label={ts("invites.link")} onFocus={(e) => e.currentTarget.select()} />
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(fresh.link);
                  toast.success(ts("invites.copied"));
                } catch {
                  setError(ts("invites.copyFailed"));
                }
              }}
            >
              <CopyIcon className="size-4" /> {ts("invites.copy")}
            </Button>
          </div>
        </Card>
      ) : null}

      {invites.isError ? (
        <ErrorNote message={t("common.somethingWrong")} />
      ) : invites.isPending ? (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          {ts("loading")}
        </p>
      ) : (invites.data ?? []).length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <MailPlusIcon />
            </EmptyMedia>
            <EmptyTitle>{ts("invites.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{ts("invites.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Card className="overflow-hidden p-0">
          {(invites.data ?? []).map((invite) => (
            <div key={invite.id} className="flex flex-wrap items-center gap-3 border-b px-4 py-3 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{invite.email}</p>
                <p className="text-xs text-muted-foreground">
                  {ts("invites.expires", { date: formatDate(invite.expiresAt) })}
                </p>
              </div>
              <Badge variant={invite.status === "pending" ? "secondary" : invite.status === "used" ? "default" : "outline"}>
                {ts(`invites.status.${invite.status}`)}
              </Badge>
              {invite.status === "pending" ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={revoke.isPending}
                  onClick={async () => {
                    setError(null);
                    try {
                      await revoke.mutateAsync(invite.id);
                      await refresh();
                      toast.success(ts("invites.revoked"));
                    } catch (err) {
                      setError(readableError(err));
                    }
                  }}
                >
                  {ts("invites.revoke")}
                </Button>
              ) : null}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
