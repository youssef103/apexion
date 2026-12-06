"use client";

import {
  Card,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { useId } from "react";
import type { SiteDocument } from "@systemcraft/shared";
import { CopyButton } from "./copy-button";

const EMBED_TYPES = ["standard", "sidebar", "popover", "popup"] as const;

function CopyField({
  id,
  label,
  value,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex gap-2">
        <Input
          id={id}
          readOnly
          dir="ltr"
          suppressHydrationWarning
          value={value}
          onFocus={(event) => event.currentTarget.select()}
        />
        <CopyButton value={value} />
      </div>
      {hint ? <FieldDescription>{hint}</FieldDescription> : null}
    </Field>
  );
}

export function IntegratePanel({
  document,
  onChange,
  token,
  publicPath,
  published,
}: {
  document: SiteDocument;
  onChange: (next: SiteDocument) => void;
  token: string;
  publicPath: string;
  published: boolean;
}) {
  const t = useTranslations("sites");
  const ids = useId();
  if (!("integrations" in document)) return null;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const embedItems = EMBED_TYPES.map((value) => ({
    value,
    label: t(`integrate.${value}`),
  }));
  const set = (patch: Partial<typeof document.integrations>) =>
    onChange({ ...document, integrations: { ...document.integrations, ...patch } });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <h2 className="text-lg font-semibold">{t("integrate.share")}</h2>
        {published ? (
          <div className="mt-3">
            <CopyField
              id={`${ids}-share`}
              label={t("integrate.shareLink")}
              value={`${origin}${publicPath}`}
              hint={t("integrate.shareHint")}
            />
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{t("integrate.notPublished")}</p>
        )}
        <div className="mt-5 flex flex-col gap-3 border-t pt-4">
          <h3 className="text-sm font-medium">{t("integrate.embed")}</h3>
          <Field>
            <FieldLabel htmlFor={`${ids}-embed`}>{t("integrate.embedType")}</FieldLabel>
            <Select
              value={document.integrations.embedType}
              items={embedItems}
              onValueChange={(value) =>
                value && set({ embedType: value as (typeof EMBED_TYPES)[number] })
              }
            >
              <SelectTrigger id={`${ids}-embed`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {embedItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>{t("integrate.embedNote")}</FieldDescription>
          </Field>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>{t("integrate.cookieConsent")}</span>
            <Switch
              checked={document.integrations.cookieConsent}
              onCheckedChange={(checked) => set({ cookieConsent: checked })}
            />
          </label>
        </div>
      </Card>
      <Card className="p-5">
        <h2 className="text-lg font-semibold">{t("integrate.connections")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("integrate.connectionsNote")}</p>
        <div className="mt-4 flex flex-col gap-3">
          <CopyField
            id={`${ids}-endpoint`}
            label={t("integrate.submitEndpoint")}
            value={`${origin}/api/v1/public/sites/submit`}
          />
          <CopyField
            id={`${ids}-token`}
            label={t("integrate.submitTokenLabel")}
            value={token}
            hint={t("integrate.submitTokenHint")}
          />
        </div>
      </Card>
    </div>
  );
}
