"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  type EmailOnlyInput,
  emailOnlySchema,
  PASSWORD_MIN_LENGTH,
  type ResetPasswordInput,
  resetPasswordSchema,
} from "@systemcraft/shared";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";

import { authClient } from "@/platform/auth/client";
import { routes } from "@/lib/routes";
import { localizedHref } from "@/i18n/links";
import { PasswordInput } from "./password-input";
import { authErrorMessage, authRequest } from "./auth-error";
import { AuthHeading, FormAlert, SubmitButton } from "./auth-ui";
import { CodeInput } from "./code-input";
import { ResendCode } from "./resend-code";

function sendResetCode(email: string) {
  return authRequest(() => authClient.emailOtp.requestPasswordReset({ email }));
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState<string | null>(null);

  return email ? (
    <ResetPasswordStep email={email} onChangeEmail={() => setEmail(null)} />
  ) : (
    <RequestCodeStep onSent={setEmail} />
  );
}

function BackToSignIn() {
  const t = useTranslations("auth");
  const locale = useLocale();
  return (
    <FieldDescription className="text-center">
      {t("forgotPasswordForm.remembered")}{" "}
      <Link href={localizedHref(routes.signIn, locale)}>
        {t("common.backToSignIn")}
      </Link>
    </FieldDescription>
  );
}

function RequestCodeStep({ onSent }: { onSent: (email: string) => void }) {
  const t = useTranslations("auth");
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<EmailOnlyInput>({
    resolver: zodResolver(emailOnlySchema),
    defaultValues: { email: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setFormError(null);
    const error = await sendResetCode(email);
    if (error) {
      setFormError(authErrorMessage(error, t));
      return;
    }
    onSent(email);
  });

  return (
    <form className="flex flex-col gap-6" onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <AuthHeading title={t("forgotPasswordForm.requestTitle")}>
          {t("forgotPasswordForm.requestSubtitle")}
        </AuthHeading>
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
        <FormAlert message={formError} />
        <Field>
          <SubmitButton pending={isSubmitting}>
            {t("forgotPasswordForm.sendCode")}
          </SubmitButton>
        </Field>
        <BackToSignIn />
      </FieldGroup>
    </form>
  );
}

function ResetPasswordStep({
  email,
  onChangeEmail,
}: {
  email: string;
  onChangeEmail: () => void;
}) {
  const t = useTranslations("auth");
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { email, code: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ email, code, password }) => {
    setFormError(null);
    const error = await authRequest(() =>
      authClient.emailOtp.resetPassword({ email, otp: code, password }),
    );
    if (error) {
      setFormError(authErrorMessage(error, t));
      return;
    }
    const signInError = await authRequest(() =>
      authClient.signIn.email({ email, password }),
    );
    if (signInError) {
      router.replace(`${routes.signIn}?reset=1`);
      return;
    }
    router.replace(routes.dashboard);
    router.refresh();
  });

  return (
    <form className="flex flex-col gap-6" onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <AuthHeading title={t("verifyEmailForm.title")}>
          {t.rich("forgotPasswordForm.resetSent", {
            email,
            strong: (chunks) => (
              <span className="font-medium wrap-break-word text-foreground">
                {chunks}
              </span>
            ),
          })}
        </AuthHeading>
        <Field data-invalid={!!errors.code}>
          <FieldLabel htmlFor="code">{t("common.code")}</FieldLabel>
          <Controller
            control={form.control}
            name="code"
            render={({ field }) => (
              <CodeInput
                id="code"
                autoFocus
                invalid={!!errors.code}
                name={field.name}
                ref={field.ref}
                value={field.value}
                onBlur={field.onBlur}
                onChange={field.onChange}
              />
            )}
          />
          <FieldError errors={[errors.code]} />
        </Field>
        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="password">{t("common.newPassword")}</FieldLabel>
          <PasswordInput
            id="password"
            placeholder={t("forgotPasswordForm.passwordPlaceholder")}
            autoComplete="new-password"
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? undefined : "password-hint"}
            {...form.register("password")}
          />
          {errors.password ? (
            <FieldError errors={[errors.password]} />
          ) : (
            <FieldDescription id="password-hint">
              {t("common.atLeastChars", { count: PASSWORD_MIN_LENGTH })}
            </FieldDescription>
          )}
        </Field>
        <FormAlert message={formError} />
        <Field>
          <SubmitButton pending={isSubmitting}>
            {t("forgotPasswordForm.submit")}
          </SubmitButton>
          <ResendCode onResend={() => sendResetCode(email)} />
        </Field>
        <FieldDescription className="text-center">
          {t("common.wrongAddress")}{" "}
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 text-sm font-normal text-foreground underline"
            onClick={onChangeEmail}
          >
            {t("common.useDifferentEmail")}
          </Button>
        </FieldDescription>
        <BackToSignIn />
      </FieldGroup>
    </form>
  );
}
