"use client";

import {
  type LeadCapturedPayload,
  type LeadFieldLabels,
  leadCapturedPayloadSchema,
} from "@systemcraft/shared";
import { Button } from "@systemcraft/design-system/ui/button";
import {
  Field,
  FieldError,
  FieldLabel,
} from "@systemcraft/design-system/ui/field";
import { Input } from "@systemcraft/design-system/ui/input";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

type LeadField = keyof LeadCapturedPayload;
type LeadFieldErrors = Partial<Record<LeadField, string>>;

function RequiredHint({ label }: { label: string }) {
  return <span className="font-normal text-muted-foreground">{label}</span>;
}

function OptionalHint({ label }: { label: string }) {
  return <span className="font-normal text-muted-foreground">{label}</span>;
}

/**
 * The optional lead form. Details are validated with the same schema the
 * `leadCaptured` trigger uses, so the widget and the workflow agree on shape.
 */
export function WidgetLeadForm({
  labels,
  onSubmit,
  onCancel,
  autoFocus = false,
}: {
  labels: LeadFieldLabels;
  onSubmit: (payload: LeadCapturedPayload) => Promise<boolean> | void;
  onCancel: () => void;
  autoFocus?: boolean;
}) {
  const t = useTranslations("widget");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [fieldErrors, setFieldErrors] = useState<LeadFieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);

  function clearError(field: LeadField) {
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setFailed(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = leadCapturedPayloadSchema.safeParse({
      name,
      email,
      phone: phone.trim() === "" ? null : phone,
      company: company.trim() === "" ? null : company,
    });
    if (!payload.success) {
      const next: LeadFieldErrors = {};
      for (const issue of payload.error.issues) {
        const field = issue.path[0];
        if (
          field === "name" ||
          field === "email" ||
          field === "phone" ||
          field === "company"
        ) {
          next[field] ??= issue.message;
        }
      }
      setFieldErrors(next);
      return;
    }
    setFieldErrors({});
    setFailed(false);
    setSubmitting(true);
    void Promise.resolve(onSubmit(payload.data)).then((sent) => {
      setSubmitting(false);
      if (sent === false) setFailed(true);
    });
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label={t("lead.formLabel")}
      className="flex flex-col gap-3 rounded-xl border border-foreground/10 bg-background p-3.5 shadow-lg"
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium">{t("lead.getInTouch")}</p>
        <button
          type="button"
          onClick={onCancel}
          aria-label={t("lead.closeAndReturn")}
          className="rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {t("common.close")}
        </button>
      </div>

      <Field data-invalid={Boolean(fieldErrors.name)}>
        <FieldLabel htmlFor="widget-lead-name">
          {labels.name}
          <RequiredHint label={t("lead.required")} />
        </FieldLabel>
        <Input
          id="widget-lead-name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            clearError("name");
          }}
          autoComplete="name"
          autoFocus={autoFocus}
          aria-invalid={Boolean(fieldErrors.name)}
          aria-describedby={
            fieldErrors.name ? "widget-lead-name-error" : undefined
          }
        />
        <FieldError id="widget-lead-name-error">{fieldErrors.name}</FieldError>
      </Field>

      <Field data-invalid={Boolean(fieldErrors.email)}>
        <FieldLabel htmlFor="widget-lead-email">
          {labels.email}
          <RequiredHint label={t("lead.required")} />
        </FieldLabel>
        <Input
          id="widget-lead-email"
          type="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            clearError("email");
          }}
          autoComplete="email"
          aria-invalid={Boolean(fieldErrors.email)}
          aria-describedby={
            fieldErrors.email ? "widget-lead-email-error" : undefined
          }
        />
        <FieldError id="widget-lead-email-error">
          {fieldErrors.email}
        </FieldError>
      </Field>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field data-invalid={Boolean(fieldErrors.phone)}>
          <FieldLabel htmlFor="widget-lead-phone">
            {labels.phone}
            <OptionalHint label={t("lead.optional")} />
          </FieldLabel>
          <Input
            id="widget-lead-phone"
            type="tel"
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
              clearError("phone");
            }}
            autoComplete="tel"
            aria-invalid={Boolean(fieldErrors.phone)}
            aria-describedby={
              fieldErrors.phone ? "widget-lead-phone-error" : undefined
            }
          />
          <FieldError id="widget-lead-phone-error">
            {fieldErrors.phone}
          </FieldError>
        </Field>

        <Field data-invalid={Boolean(fieldErrors.company)}>
          <FieldLabel htmlFor="widget-lead-company">
            {labels.company}
            <OptionalHint label={t("lead.optional")} />
          </FieldLabel>
          <Input
            id="widget-lead-company"
            value={company}
            onChange={(event) => {
              setCompany(event.target.value);
              clearError("company");
            }}
            autoComplete="organization"
            aria-invalid={Boolean(fieldErrors.company)}
            aria-describedby={
              fieldErrors.company ? "widget-lead-company-error" : undefined
            }
          />
          <FieldError id="widget-lead-company-error">
            {fieldErrors.company}
          </FieldError>
        </Field>
      </div>

      {failed ? (
        <p role="alert" className="text-xs text-destructive">
          {t("notices.leadFailed")}
        </p>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={submitting}
          style={{
            backgroundColor: "var(--widget-accent)",
            color: "var(--widget-accent-foreground)",
          }}
        >
          {submitting ? t("common.sending") : t("lead.sendDetails")}
        </Button>
      </div>
    </form>
  );
}
