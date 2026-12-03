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
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";

/** GHL-style Connect Domain: add a host, publish the TXT value, verify it. */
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
  const { data: domains, isPending } = useQuery(
    orpc.sites.domainList.queryOptions({ input: { id: objectId } }),
  );
  const form = useForm<CreateSiteDomainInput>({
    resolver: zodResolver(createSiteDomainSchema),
    defaultValues: { objectId, domain: "" },
  });
  const [actionError, setActionError] = useState<string | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
  const add = useMutation({
    mutationFn: async (values: CreateSiteDomainInput) => {
      const [error, created] = await safe(client.sites.domainCreate(values));
      if (error) throw error;
      return created;
    },
    onSuccess: async () => {
      form.reset({ objectId, domain: "" });
      setActionError(null);
      await refresh();
    },
    onError: (error: Error) => setActionError(error.message),
  });
  const verify = useMutation({
    mutationFn: (id: string) => client.sites.domainVerify({ id }),
    onSuccess: refresh,
    onError: (error: Error) => setActionError(error.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => client.sites.domainRemove({ id }),
    onSuccess: refresh,
    onError: (error: Error) => setActionError(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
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
        >
          <Field>
            <FieldLabel htmlFor="connectdomaindialog-field">
              {t("domain.field")}
            </FieldLabel>
            <Input
              id="connectdomaindialog-field"
              placeholder={t("domain.placeholder")}
              {...form.register("domain")}
            />
            <FieldError>{form.formState.errors.domain?.message}</FieldError>
          </Field>
          <Button type="submit" disabled={add.isPending}>
            <GlobeIcon className="size-4" />{" "}
            {add.isPending ? t("domain.adding") : t("domain.add")}
          </Button>
        </form>
        <div className="mt-2 space-y-3">
          {isPending ? <Skeleton className="h-16 w-full" /> : null}
          {domains?.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("domain.empty")}</p>
          ) : null}
          {domains?.map((domain) => (
            <div key={domain.id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{domain.host}</span>
                <div className="flex items-center gap-2">
                  {domain.verifiedAt ? (
                    <Badge variant="secondary">{t("domain.verified")}</Badge>
                  ) : (
                    <Badge variant="outline">{t("domain.pending")}</Badge>
                  )}
                  {!domain.verifiedAt ? (
                    <Button
                      size="sm"
                      onClick={() => verify.mutate(domain.id)}
                      disabled={verify.isPending}
                    >
                      {t("domain.verify")}
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => remove.mutate(domain.id)}
                    aria-label={t("domain.remove")}
                  >
                    <Trash2Icon className="size-4" />
                  </Button>
                </div>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {t("domain.txtRecord")}
              </p>
              <code className="mt-1 block rounded bg-muted p-2 text-xs break-all">
                {domain.host} → {domain.verificationValue}
              </code>
            </div>
          ))}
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
