"use client";

import { CALENDAR_WIDGET_DOMAINS_MAX } from "@systemcraft/shared";
import { GlobeIcon, PlusIcon, ShieldCheckIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import {
  Button,
  Field,
  FieldDescription,
  FieldError,
  IconButton,
  Input,
} from "@systemcraft/design-system/components";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import {
  type AddDomainResult,
  addAllowedDomain,
  removeAllowedDomain,
} from "../../lib/domains";
import type { CalendarWidgetForm } from "./form";

type AddDomainError = Extract<AddDomainResult, { ok: false }>;

export function DomainsSection({
  form,
  domains,
}: {
  form: CalendarWidgetForm;
  domains: readonly string[];
}) {
  const t = useTranslations("calendarWidgets");
  const [input, setInput] = useState("");
  const [error, setError] = useState<AddDomainError | null>(null);

  function errorMessage(failure: AddDomainError): string {
    switch (failure.reason) {
      case "empty":
        return t("settings.domains.errors.empty");
      case "invalid":
        return t("settings.domains.errors.invalid");
      case "duplicate":
        return t("settings.domains.errors.duplicate", {
          domain: failure.domain,
        });
      case "limit":
        return t("settings.domains.errors.limit", {
          max: CALENDAR_WIDGET_DOMAINS_MAX,
        });
      default: {
        const unhandled: never = failure;
        return unhandled;
      }
    }
  }

  function setDomains(next: string[]) {
    form.setValue("allowedDomains", next, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }

  function onAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = addAllowedDomain(domains, input);
    if (!result.ok) {
      setError(result);
      return;
    }
    setError(null);
    setDomains(result.domains);
    setInput("");
  }

  return (
    <SettingsSection
      id="domains"
      icon={<GlobeIcon />}
      title={t("settings.domains.title")}
      description={t("settings.domains.description")}
    >
      <SettingsRow
        label={t("settings.domains.add")}
        htmlFor="calendar-widget-domain"
        description={t("settings.domains.addHint")}
      >
        <form onSubmit={onAdd} noValidate>
          <Field data-invalid={!!error}>
            <div className="flex gap-2">
              <Input
                id="calendar-widget-domain"
                size="lg"
                dir="ltr"
                placeholder="example.com"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={!!error}
                aria-describedby="calendar-widget-domain-hint"
                value={input}
                onChange={(event) => {
                  setInput(event.target.value);
                  if (error) setError(null);
                }}
              />
              <Button type="submit" size="lg" variant="outline">
                <PlusIcon data-icon="inline-start" aria-hidden />
                {t("settings.domains.addButton")}
              </Button>
            </div>
            {error ? (
              <FieldError id="calendar-widget-domain-hint">
                {errorMessage(error)}
              </FieldError>
            ) : (
              <FieldDescription id="calendar-widget-domain-hint">
                {t("settings.domains.pasteHint")}
              </FieldDescription>
            )}
          </Field>
        </form>
      </SettingsRow>

      {domains.length === 0 ? (
        <p className="bg-muted/40 px-4 py-3 text-sm text-muted-foreground md:px-5">
          {t("settings.domains.empty")}
        </p>
      ) : (
        <ul
          aria-label={t("settings.domains.listLabel")}
          className="divide-y divide-foreground/5"
        >
          {domains.map((domain) => (
            <li
              key={domain}
              className="flex min-h-14 items-center gap-3 py-2 ps-4 pe-2.5 transition-colors duration-150 hover:bg-muted/40 md:ps-5"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                <GlobeIcon className="size-4" aria-hidden />
              </span>
              <span
                dir="ltr"
                title={domain}
                className="min-w-0 flex-1 truncate text-start font-mono text-sm"
              >
                {domain}
              </span>
              <IconButton
                label={t("settings.domains.remove", { domain })}
                size="icon"
                onClick={() => setDomains(removeAllowedDomain(domains, domain))}
              >
                <XIcon aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <p className="flex items-start gap-2 px-4 py-3 text-[13px] text-muted-foreground md:px-5">
        <ShieldCheckIcon className="mt-px size-4 shrink-0" aria-hidden />
        {t("settings.domains.sitesNote")}
      </p>
    </SettingsSection>
  );
}
