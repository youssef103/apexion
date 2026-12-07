"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  emailOnlySchema,
  type SignInInput,
  signInSchema,
} from "@systemcraft/shared";
import { Loader2Icon, MailIcon } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import {
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
  Input,
} from "@systemcraft/design-system/components";

import { authClient } from "@/platform/auth/client";
import { absoluteAppUrl, routes, verifyEmailRoute } from "@/lib/routes";
import { localizedHref } from "@/i18n/links";
import { PasswordInput } from "./password-input";
import { authErrorMessage, authRequest, classifyAuthError } from "./auth-error";
import { AuthHeading, FormAlert, FormNote, SubmitButton } from "./auth-ui";
import { GoogleButton } from "./google-button";

export type SignInNotice = "link-failed" | "sign-in-failed" | "password-reset";

function noticeText(
  notice: SignInNotice,
  t: ReturnType<typeof useTranslations>,
): string {
  switch (notice) {
    case "link-failed":
      return t("signInForm.notices.linkFailed");
    case "sign-in-failed":
      return t("signInForm.notices.signInFailed");
    case "password-reset":
      return t("signInForm.notices.passwordReset");
    default: {
      const unhandled: never = notice;
      throw new Error(`Unhandled sign-in notice: ${String(unhandled)}`);
    }
  }
}

export function SignInForm({ notice }: { notice: SignInNotice | null }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(
    notice && notice !== "password-reset" ? noticeText(notice, t) : null,
  );
  const [sendingLink, setSendingLink] = useState(false);
  const [linkSentTo, setLinkSentTo] = useState<string | null>(null);
  const form = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;
  const busy = isSubmitting || sendingLink;

  const onSubmit = form.handleSubmit(async ({ email, password }) => {
    setFormError(null);
    const error = await authRequest(() =>
      authClient.signIn.email({ email, password }),
    );
    if (!error) {
      router.replace(localizedHref(routes.dashboard, locale));
      router.refresh();
      return;
    }
    if (classifyAuthError(error) === "email-not-verified") {
      await authRequest(() =>
        authClient.emailOtp.sendVerificationOtp({
          email,
          type: "email-verification",
        }),
      );
      router.push(verifyEmailRoute(email));
      return;
    }
    setFormError(authErrorMessage(error, t));
  });

  async function sendMagicLink() {
    if (busy) return;
    setFormError(null);
    form.clearErrors("password");
    if (!(await form.trigger("email"))) return;
    const { email } = emailOnlySchema.parse({ email: form.getValues("email") });

    setSendingLink(true);
    const error = await authRequest(() =>
      authClient.signIn.magicLink({
        email,
        callbackURL: absoluteAppUrl(routes.dashboard),
        errorCallbackURL: absoluteAppUrl(routes.signIn),
      }),
    );
    setSendingLink(false);
    if (error) {
      setFormError(authErrorMessage(error, t));
      return;
    }
    setLinkSentTo(email);
  }

  if (linkSentTo) {
    return (
      <div className="flex flex-col gap-6">
        <FieldGroup>
          <AuthHeading title={t("signInForm.checkEmail")}>
            {t.rich("signInForm.linkSent", {
              email: linkSentTo,
              strong: (chunks) => (
                <span className="font-medium text-foreground">{chunks}</span>
              ),
            })}
          </AuthHeading>
          <Field>
            <Button
              type="button"
              variant="form-secondary"
              size="field"
              onClick={() => setLinkSentTo(null)}
            >
              {t("common.backToSignIn")}
            </Button>
          </Field>
        </FieldGroup>
      </div>
    );
  }

  return (
    <form className="flex flex-col gap-6" onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <AuthHeading title={t("signInForm.welcomeBack")}>
          {t("signInForm.subtitle")}
        </AuthHeading>
        {notice === "password-reset" ? (
          <FormNote>{noticeText(notice, t)}</FormNote>
        ) : null}
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="email">{t("common.email")}</FieldLabel>
          <Input
            variant="ink"
            id="email"
            type="email"
            autoComplete="email"
            autoFocus
            placeholder="you@yourbusiness.com"
            aria-invalid={!!errors.email}
            {...form.register("email")}
          />
          <FieldError errors={[errors.email]} />
        </Field>
        <Field data-invalid={!!errors.password}>
          <div className="flex items-center">
            <FieldLabel htmlFor="password">{t("common.password")}</FieldLabel>
            <Link
              href={localizedHref(routes.forgotPassword, locale)}
              className="ms-auto text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {t("signInForm.forgotPassword")}
            </Link>
          </div>
          <PasswordInput
            id="password"
            placeholder={t("signInForm.passwordPlaceholder")}
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            {...form.register("password")}
          />
          <FieldError errors={[errors.password]} />
        </Field>
        <FormAlert message={formError} />
        <Field>
          <SubmitButton pending={isSubmitting}>
            {t("signInForm.submit")}
          </SubmitButton>
        </Field>
        <FieldSeparator>{t("common.orContinueWith")}</FieldSeparator>
        <Field>
          <GoogleButton onError={setFormError} disabled={busy} />
          <Button
            type="button"
            variant="form-secondary"
            size="field"
            disabled={busy}
            aria-busy={sendingLink}
            onClick={sendMagicLink}
          >
            {sendingLink ? (
              <Loader2Icon className="animate-spin" aria-hidden />
            ) : (
              <MailIcon aria-hidden />
            )}
            {t("signInForm.magicLink")}
          </Button>
          <FieldDescription className="text-center">
            {t("signInForm.noAccount")}{" "}
            <Link href={localizedHref(routes.signUp, locale)}>
              {t("signInForm.signUp")}
            </Link>
          </FieldDescription>
        </Field>
      </FieldGroup>
    </form>
  );
}
