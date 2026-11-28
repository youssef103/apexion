"use client";

import { messageBodySchema, visitorContactSchema } from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

export type ContactSubmit = {
  body: string;
  contact: { name: string; email: string | null; phone: string | null };
};

type ContactField = "name" | "email" | "phone" | "body";
type ContactFieldErrors = Partial<Record<ContactField, string>>;

type ContactParseError = Extract<
  ReturnType<typeof visitorContactSchema.safeParse>,
  { success: false }
>["error"];

function fieldErrorsFromParse(error: ContactParseError): ContactFieldErrors {
  const errors: ContactFieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (field === "name" || field === "email" || field === "phone") {
      errors[field] ??= issue.message;
    }
  }
  return errors;
}

function ContactFieldError({
  id,
  message,
}: {
  id: string;
  message: string | undefined;
}) {
  return message ? (
    <p id={id} role="alert" className="px-1 text-xs text-destructive">
      {message}
    </p>
  ) : null;
}

const fieldClassName =
  "rounded-lg border bg-background px-3 py-2 text-sm transition-colors outline-none focus:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring/50 aria-[invalid]:border-destructive dark:bg-input/30";

/**
 * The composer while the agent is off: the visitor leaves their question plus
 * contact details, and the dashboard inbox shows who to follow up with.
 */
export function WidgetContactForm({
  onSubmit,
  autoFocus = false,
}: {
  /** Resolves to `false` when the message wasn't sent, to keep the form. */
  onSubmit?: (input: ContactSubmit) => Promise<boolean> | void;
  autoFocus?: boolean;
}) {
  const t = useTranslations("widget");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [body, setBody] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ContactFieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const contact = visitorContactSchema.safeParse({
      name,
      email: email.trim() === "" ? null : email,
      phone: phone.trim() === "" ? null : phone,
    });
    if (!contact.success) {
      setFieldErrors(fieldErrorsFromParse(contact.error));
      return;
    }
    const question = messageBodySchema.safeParse(body);
    if (!question.success) {
      setFieldErrors({ body: question.error.issues[0]?.message });
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    void Promise.resolve(
      onSubmit?.({
        body: question.data,
        contact: {
          name: contact.data.name,
          email: contact.data.email,
          phone: contact.data.phone,
        },
      }),
    ).then((sent) => {
      setSubmitting(false);
      if (sent === false) {
        setFieldErrors({ body: t("notices.sendFailed") });
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
      <p className="px-1 text-xs text-muted-foreground">{t("contact.intro")}</p>
      <div className="flex flex-col gap-1">
        <label
          htmlFor="widget-contact-name"
          className="px-1 text-xs font-medium text-muted-foreground"
        >
          {t("contact.name")}
        </label>
        <input
          id="widget-contact-name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setFieldErrors((current) => ({ ...current, name: undefined }));
          }}
          autoComplete="name"
          autoFocus={autoFocus}
          aria-invalid={fieldErrors.name ? true : undefined}
          aria-describedby={
            fieldErrors.name ? "widget-contact-name-error" : undefined
          }
          className={`h-9 ${fieldClassName}`}
        />
        <ContactFieldError
          id="widget-contact-name-error"
          message={fieldErrors.name}
        />
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label
            htmlFor="widget-contact-email"
            className="px-1 text-xs font-medium text-muted-foreground"
          >
            {t("contact.emailOptional")}
          </label>
          <input
            id="widget-contact-email"
            type="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setFieldErrors((current) => ({ ...current, email: undefined }));
            }}
            autoComplete="email"
            aria-invalid={fieldErrors.email ? true : undefined}
            aria-describedby={
              fieldErrors.email ? "widget-contact-email-error" : undefined
            }
            className={`h-9 ${fieldClassName}`}
          />
          <ContactFieldError
            id="widget-contact-email-error"
            message={fieldErrors.email}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label
            htmlFor="widget-contact-phone"
            className="px-1 text-xs font-medium text-muted-foreground"
          >
            {t("contact.phoneOptional")}
          </label>
          <input
            id="widget-contact-phone"
            type="tel"
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
              setFieldErrors((current) => ({ ...current, phone: undefined }));
            }}
            autoComplete="tel"
            aria-invalid={fieldErrors.phone ? true : undefined}
            aria-describedby={
              fieldErrors.phone ? "widget-contact-phone-error" : undefined
            }
            className={`h-9 ${fieldClassName}`}
          />
          <ContactFieldError
            id="widget-contact-phone-error"
            message={fieldErrors.phone}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <label
          htmlFor="widget-contact-question"
          className="px-1 text-xs font-medium text-muted-foreground"
        >
          {t("contact.question")}
        </label>
        <textarea
          id="widget-contact-question"
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            setFieldErrors((current) => ({ ...current, body: undefined }));
          }}
          rows={3}
          placeholder={t("composerPlaceholder")}
          aria-invalid={fieldErrors.body ? true : undefined}
          aria-describedby={
            fieldErrors.body ? "widget-contact-question-error" : undefined
          }
          className={fieldClassName}
        />
        <ContactFieldError
          id="widget-contact-question-error"
          message={fieldErrors.body}
        />
      </div>
      <button
        type="submit"
        disabled={submitting}
        className="flex h-9 items-center justify-center rounded-lg bg-(--widget-accent) text-sm font-medium text-(--widget-accent-foreground) transition-opacity outline-none focus-visible:ring-2 focus-visible:ring-(--widget-accent)/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-40"
      >
        {submitting ? t("common.sending") : t("send")}
      </button>
    </form>
  );
}
