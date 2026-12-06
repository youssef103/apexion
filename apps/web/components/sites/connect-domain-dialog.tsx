"use client";

import { safe } from "@orpc/client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
  Skeleton,
} from "@systemcraft/design-system/components";
import { GlobeIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import {
  createSiteDomainSchema,
  type CreateSiteDomainInput,
  type SiteDomain,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { CopyButton } from "./object/copy-button";

/** The DNS label the server looks the TXT record up under (see `TXT_PREFIX` in lib/sites/domain-verification). */
const TXT_PREFIX = "_systemcraft";

function RecordRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-12 shrink-0 text-xs text-muted-foreground">{label}</span>
      <code
        dir="ltr"
        className="min-w-0 flex-1 rounded bg-muted px-2 py-1 text-xs break-all"
      >
        {value}
      </code>
      <CopyButton value={value} size="xs" />
    </div>
  );
}

function DomainRow({
  domain,
  verifying,
  removing,
  onVerify,
  onRemove,
}: {
  domain: SiteDomain;
  verifying: boolean;
  removing: boolean;
  onVerify: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations("sites");
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium" dir="ltr">
          {domain.host}
        </span>
        <div className="flex items-center gap-2">
          {domain.verifiedAt ? (
            <Badge>{t("domain.verified")}</Badge>
          ) : (
            <Badge variant="outline">{t("domain.pending")}</Badge>
          )}
          {!domain.verifiedAt ? (
            <Button size="sm" onClick={onVerify} disabled={verifying}>
              {verifying ? t("domain.verifying") : t("domain.verify")}
            </Button>
          ) : null}
          {confirming ? (
            <>
              <Button
                size="sm"
                variant="destructive"
                disabled={removing}
                onClick={onRemove}
              >
                {t("domain.confirmRemove")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                {t("common.cancel")}
              </Button>
            </>
          ) : (
            <IconButton label={t("domain.remove")} onClick={() => setConfirming(true)}>
              <Trash2Icon />
            </IconButton>
          )}
        </div>
      </div>
      {!domain.verifiedAt ? (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">{t("domain.txtRecord")}</p>
          <RecordRow label={t("domain.recordName")} value={`${TXT_PREFIX}.${domain.host}`} />
          <RecordRow label={t("domain.recordValue")} value={domain.verificationValue} />
          <p className="text-xs text-muted-foreground">{t("domain.propagationHint")}</p>
        </div>
      ) : null}
    </li>
  );
}

/** Connect Domain: add a host, publish the TXT record, verify it. */
export function ConnectDomainDialog({
  objectId,
  open,
  onOpenChange,
}: {
  objectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("sites");
  const queryClient = useQueryClient();
  const {
    data: domains,
    isPending,
    error: listError,
    refetch,
  } = useQuery({
    ...orpc.sites.domainList.queryOptions({ input: { id: objectId } }),
    enabled: open,
  });
  const form = useForm<CreateSiteDomainInput>({
    resolver: zodResolver(createSiteDomainSchema),
    defaultValues: { objectId, domain: "" },
  });
  const [actionError, setActionError] = useState<string | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: orpc.sites.domainList.key() });
  const add = useMutation({
    mutationFn: async (values: CreateSiteDomainInput) => {
      const [error, created] = await safe(client.sites.domainCreate(values));
      if (error) throw error;
      return created;
    },
    onMutate: () => setActionError(null),
    onSuccess: async () => {
      form.reset({ objectId, domain: "" });
      await refresh();
    },
    onError: (error: Error) => setActionError(error.message),
  });
  const verify = useMutation({
    mutationFn: async (id: string) => {
      const [error, verified] = await safe(client.sites.domainVerify({ id }));
      if (error) throw error;
      return verified;
    },
    onMutate: () => setActionError(null),
    onSuccess: refresh,
    onError: (error: Error) => setActionError(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const [error] = await safe(client.sites.domainRemove({ id }));
      if (error) throw error;
    },
    onMutate: () => setActionError(null),
    onSuccess: refresh,
    onError: (error: Error) => setActionError(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("domain.title")}</DialogTitle>
          <DialogDescription>{t("domain.description")}</DialogDescription>
        </DialogHeader>
        {actionError ? (
          <p className="text-sm text-destructive" role="alert">
            {actionError}
          </p>
        ) : null}
        <form
          onSubmit={form.handleSubmit((values) => add.mutate(values))}
          className="flex flex-col gap-4"
          noValidate
        >
          <Field>
            <FieldLabel htmlFor="connectdomaindialog-field">
              {t("domain.field")}
            </FieldLabel>
            <Input
              id="connectdomaindialog-field"
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              placeholder={t("domain.placeholder")}
              aria-invalid={form.formState.errors.domain ? true : undefined}
              {...form.register("domain")}
            />
            <FieldError>{form.formState.errors.domain?.message}</FieldError>
          </Field>
          <Button type="submit" disabled={add.isPending}>
            <GlobeIcon className="size-4" />{" "}
            {add.isPending ? t("domain.adding") : t("domain.add")}
          </Button>
        </form>
        <div className="mt-2" aria-live="polite">
          {listError ? (
            <div className="flex flex-wrap items-center gap-3" role="alert">
              <p className="text-sm text-destructive">{listError.message}</p>
              <Button size="sm" variant="outline" onClick={() => void refetch()}>
                {t("common.tryAgain")}
              </Button>
            </div>
          ) : isPending ? (
            <Skeleton className="h-16 w-full" />
          ) : domains.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("domain.empty")}</p>
          ) : (
            <ul className="space-y-3">
              {domains.map((domain) => (
                <DomainRow
                  key={domain.id}
                  domain={domain}
                  verifying={verify.isPending && verify.variables === domain.id}
                  removing={remove.isPending && remove.variables === domain.id}
                  onVerify={() => verify.mutate(domain.id)}
                  onRemove={() => remove.mutate(domain.id)}
                />
              ))}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
