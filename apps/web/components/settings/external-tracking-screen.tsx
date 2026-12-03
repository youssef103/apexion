"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  Card,
  Field,
  FieldLabel,
  Switch,
} from "@systemcraft/design-system/components";
import type { SaveWorkspaceTrackingInput } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";

export function ExternalTrackingScreen() {
  const t = useTranslations("settings");
  const { data } = useSuspenseQuery(orpc.externalTracking.get.queryOptions());
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(data.settings.enabled);
  const [headerCode, setHeaderCode] = useState(data.settings.headerCode ?? "");
  const [footerCode, setFooterCode] = useState(data.settings.footerCode ?? "");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async (input: SaveWorkspaceTrackingInput) => {
      const [mutationError, saved] = await safe(
        client.externalTracking.update(input),
      );
      if (mutationError) throw mutationError;
      return saved;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(orpc.externalTracking.get.queryKey(), (old) =>
        old ? { ...old, settings: saved } : old,
      );
      setError(null);
    },
    onError: () => setError(t("externalTracking.saveFailed")),
  });

  const snippet = `<script async src="/api/track/${data.settings.token}/script.js"></script>`;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("externalTracking.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("externalTracking.description")}
        </p>
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <Card className="flex flex-col gap-5 p-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <p className="text-sm font-medium">
              {t("externalTracking.codeTitle")}
            </p>
            <p className="text-sm text-muted-foreground">
              {t("externalTracking.codeHint")}
            </p>
          </div>
          <Switch
            checked={enabled}
            onCheckedChange={(value) => setEnabled(value === true)}
            aria-label={t("externalTracking.enable")}
          />
        </div>
        <div className="flex items-start gap-2">
          <code className="min-w-0 flex-1 overflow-x-auto rounded-md bg-muted p-3 text-xs">
            {snippet}
          </code>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              await navigator.clipboard.writeText(
                `<script async src="${window.location.origin}/api/track/${data.settings.token}/script.js"></script>`,
              );
              setCopied(true);
            }}
          >
            {copied ? t("common.copied") : t("externalTracking.copyCode")}
          </Button>
        </div>
        <Button
          className="self-start"
          onClick={() =>
            save.mutate({
              enabled,
              headerCode: headerCode.trim() || null,
              footerCode: footerCode.trim() || null,
            })
          }
          disabled={save.isPending}
        >
          {save.isPending ? t("common.saving") : t("common.saveChanges")}
        </Button>
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <p className="text-sm font-medium">
          {t("externalTracking.customCode")}
        </p>
        <Field>
          <FieldLabel htmlFor="externaltrackingscreen-headercode">
            {t("externalTracking.headerCode")}
          </FieldLabel>
          <textarea
            id="externaltrackingscreen-headercode"
            rows={4}
            className="flex min-h-16 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
            value={headerCode}
            onChange={(event) => setHeaderCode(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="externaltrackingscreen-footercode">
            {t("externalTracking.footerCode")}
          </FieldLabel>
          <textarea
            id="externaltrackingscreen-footercode"
            rows={4}
            className="flex min-h-16 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
            value={footerCode}
            onChange={(event) => setFooterCode(event.target.value)}
          />
        </Field>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b px-4 py-3 text-sm font-medium">
          {t("externalTracking.recentEvents")}
        </div>
        {data.events.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {t("externalTracking.emptyEvents")}
          </p>
        ) : (
          <div className="divide-y">
            {data.events.map((event) => (
              <div
                key={event.id}
                className="flex items-center justify-between gap-4 px-4 py-3 text-sm"
              >
                <span className="min-w-0 truncate">{event.path ?? "—"}</span>
                <span className="shrink-0 text-muted-foreground">
                  {new Date(event.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
