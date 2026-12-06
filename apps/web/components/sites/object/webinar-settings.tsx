"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@systemcraft/design-system/components";
import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useMemo, useState } from "react";
import type { SiteDocument } from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import {
  isHttpUrl,
  isValidTimezone,
  listTimezones,
  webinarIssues,
  type WebinarDocument,
} from "./webinar-logic";

const NO_FORM = "none";

export function WebinarSettings({
  document,
  onChange,
  objectName,
  formsEnabled,
}: {
  document: WebinarDocument;
  onChange: (next: SiteDocument) => void;
  objectName: string;
  formsEnabled: boolean;
}) {
  const t = useTranslations("sites");
  const ids = useId();
  const zonesId = `${ids}-zones`;
  const [now] = useState(() => Date.now());
  const zones = useMemo(() => listTimezones(), []);
  const forms = useQuery({
    ...orpc.sites.list.queryOptions({
      input: {
        kind: "forms",
        folderId: null,
        view: "list",
        search: "",
        sort: "name",
        direction: "asc",
        page: 1,
        pageSize: 100,
      },
    }),
    enabled: formsEnabled,
  });
  const formItems = [
    { value: NO_FORM, label: t("kind.webinarNoForm") },
    ...(forms.data?.items ?? []).map((form) => ({
      value: form.id,
      label:
        form.status === "published"
          ? form.name
          : t("kind.webinarFormDraft", { name: form.name }),
    })),
  ];
  const modeItems = [
    { value: "live", label: t("kind.live") },
    { value: "on_demand", label: t("kind.onDemand") },
  ];
  const issues = webinarIssues(document, now);
  const live = document.mode === "live";
  const timezoneInvalid = !isValidTimezone(document.timezone);
  const linkInvalid = document.liveLink.trim() !== "" && !isHttpUrl(document.liveLink);
  const set = (patch: Partial<WebinarDocument>) => onChange({ ...document, ...patch });

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{t("kind.webinarSetup")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("kind.webinarHint")}</p>
        </div>
        {issues.length === 0 ? (
          <Badge>
            <CircleCheckIcon aria-hidden /> {t("kind.webinarReady")}
          </Badge>
        ) : null}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${ids}-mode`}>{t("kind.mode")}</FieldLabel>
          <Select
            value={document.mode}
            items={modeItems}
            onValueChange={(value) => value && set({ mode: value as WebinarDocument["mode"] })}
          >
            <SelectTrigger id={`${ids}-mode`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {modeItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${ids}-name`}>{t("kind.webinarTitle")}</FieldLabel>
          <div className="flex gap-2">
            <Input
              id={`${ids}-name`}
              value={document.name}
              maxLength={160}
              placeholder={objectName}
              onChange={(event) => set({ name: event.target.value })}
            />
            {!document.name.trim() ? (
              <Button type="button" variant="outline" onClick={() => set({ name: objectName })}>
                {t("kind.webinarUseName")}
              </Button>
            ) : null}
          </div>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${ids}-timezone`}>{t("kind.timezone")}</FieldLabel>
          <Input
            id={`${ids}-timezone`}
            list={zonesId}
            value={document.timezone}
            aria-invalid={timezoneInvalid || undefined}
            onChange={(event) => set({ timezone: event.target.value })}
          />
          <datalist id={zonesId}>
            {zones.map((zone) => (
              <option key={zone} value={zone} />
            ))}
          </datalist>
          {timezoneInvalid ? <FieldError>{t("kind.timezoneInvalid")}</FieldError> : null}
        </Field>
        <Field>
          <FieldLabel htmlFor={`${ids}-form`}>{t("kind.webinarRegistrationForm")}</FieldLabel>
          <Select
            value={document.registrationFormId ?? NO_FORM}
            items={formItems}
            onValueChange={(value) =>
              value && set({ registrationFormId: value === NO_FORM ? null : value })
            }
          >
            <SelectTrigger id={`${ids}-form`} className="w-full" disabled={!formsEnabled}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {formItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {live ? (
          <Field>
            <FieldLabel htmlFor={`${ids}-starts`}>{t("kind.dateAndTime")}</FieldLabel>
            <Input
              id={`${ids}-starts`}
              type="datetime-local"
              value={document.startsAt ?? ""}
              onChange={(event) => set({ startsAt: event.target.value || null })}
            />
            <FieldDescription>
              {t("kind.startsAtHint", { timezone: document.timezone })}
            </FieldDescription>
          </Field>
        ) : null}
        {live ? (
          <Field>
            <FieldLabel htmlFor={`${ids}-link`}>{t("kind.liveLink")}</FieldLabel>
            <Input
              id={`${ids}-link`}
              type="url"
              inputMode="url"
              dir="ltr"
              placeholder="https://"
              value={document.liveLink}
              maxLength={500}
              aria-invalid={linkInvalid || undefined}
              onChange={(event) => set({ liveLink: event.target.value })}
            />
            {linkInvalid ? <FieldError>{t("kind.liveLinkInvalid")}</FieldError> : null}
          </Field>
        ) : null}
      </div>
      <label className="mt-4 flex items-center justify-between text-sm">
        <span>{t("kind.recurring")}</span>
        <Switch
          checked={document.recurring}
          onCheckedChange={(checked) => set({ recurring: checked })}
        />
      </label>
      {issues.length > 0 ? (
        <ul className="mt-5 space-y-1.5 border-t pt-4" aria-label={t("kind.webinarChecklist")}>
          {issues.map((issue) => (
            <li key={issue} className="flex items-start gap-2 text-sm text-muted-foreground">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t(`kind.webinarIssue.${issue}`)}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-4 text-xs text-muted-foreground">{t("kind.webinarNote")}</p>
    </Card>
  );
}
