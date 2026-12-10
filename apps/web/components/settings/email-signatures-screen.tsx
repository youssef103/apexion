"use client";

import { safe } from "@orpc/client";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Badge, Button, Card, Field, FieldLabel, Input, Textarea } from "@systemcraft/design-system/components";
import { mailboxSignaturesSchema, MAX_MAILBOX_SIGNATURES, type MailboxSignatures } from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";

type Signature = MailboxSignatures["signatures"][number];

export function EmailSignaturesScreen() {
  const t = useTranslations("settings.emailSignatures");
  const queryClient = useQueryClient();
  const options = orpc.mailboxes.getSignatures.queryOptions();
  const { data: saved } = useSuspenseQuery(options);
  const [draft, setDraft] = useState<MailboxSignatures | null>(null);
  const [error, setError] = useState<"invalid" | "conflict" | "saveFailed" | null>(null);
  const value = draft ?? saved;

  const save = useMutation({
    mutationFn: async (input: MailboxSignatures) => {
      const [failure, updated] = await safe(client.mailboxes.saveSignatures(input));
      if (failure) throw failure;
      return updated;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(options.queryKey, updated);
      setDraft(null);
      setError(null);
      toast.success(t("saved"));
    },
    onError: (failure) => setError("code" in failure && failure.code === "CONFLICT" ? "conflict" : "saveFailed"),
  });

  function edit(id: string, patch: Partial<Pick<Signature, "name" | "text">>) {
    setDraft({ ...value, signatures: value.signatures.map((item) => item.id === id ? { ...item, ...patch } : item) });
  }

  return (
    <Card className="gap-4 p-5">
      <header className="space-y-1">
        <h2 className="text-base font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        const parsed = mailboxSignaturesSchema.safeParse(value);
        if (!parsed.success) {
          setError("invalid");
          return;
        }
        save.mutate(parsed.data);
      }}>
        {value.signatures.length === 0 ? <p className="text-sm text-muted-foreground">{t("empty")}</p> : null}
        <fieldset className="space-y-4" disabled={save.isPending}>
          {value.signatures.map((signature, index) => {
            const isDefault = value.defaultId === signature.id;
            const label = signature.name.trim() || t("untitled", { number: index + 1 });
            return (
              <div key={signature.id} className="space-y-3 rounded-lg border p-4">
                <Field>
                  <FieldLabel htmlFor={`signature-name-${signature.id}`}>{t("name")}</FieldLabel>
                  <Input id={`signature-name-${signature.id}`} required maxLength={80} value={signature.name} onChange={(event) => edit(signature.id, { name: event.target.value })} />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`signature-text-${signature.id}`}>{t("text")}</FieldLabel>
                  <Textarea id={`signature-text-${signature.id}`} required maxLength={4_000} rows={4} value={signature.text} onChange={(event) => edit(signature.id, { text: event.target.value })} />
                </Field>
                <div className="flex flex-wrap items-center gap-2">
                  {isDefault ? <Badge variant="secondary">{t("default")}</Badge> : null}
                  <Button type="button" size="sm" variant="outline" onClick={() => setDraft({ ...value, defaultId: isDefault ? null : signature.id })}>
                    {isDefault ? t("clearDefault") : t("makeDefault")}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" aria-label={t("deleteNamed", { name: label })} onClick={() => setDraft({ ...value, defaultId: isDefault ? null : value.defaultId, signatures: value.signatures.filter(({ id }) => id !== signature.id) })}>
                    {t("delete")}
                  </Button>
                </div>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" disabled={value.signatures.length >= MAX_MAILBOX_SIGNATURES} onClick={() => setDraft({ ...value, signatures: [...value.signatures, { id: crypto.randomUUID(), name: "", text: "" }] })}>
              {t("add")}
            </Button>
            <Button type="submit" disabled={!draft || error === "conflict"}>{t("save")}</Button>
            {draft ? <Button type="button" variant="ghost" onClick={() => {
              if (error === "conflict") void queryClient.invalidateQueries({ queryKey: options.queryKey });
              setDraft(null);
              setError(null);
            }}>{t(error === "conflict" ? "reload" : "discard")}</Button> : null}
          </div>
        </fieldset>
        {error ? <p className="text-sm text-destructive" role="alert">{t(error)}</p> : null}
      </form>
    </Card>
  );
}
