"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  PASSWORD_MIN_LENGTH,
  type SignUpInput,
  signUpSchema,
} from "@systemcraft/shared";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
  Input,
} from "@systemcraft/design-system/components";

import { authClient } from "@/platform/auth/client";
import { routes, verifyEmailRoute } from "@/lib/routes";
import { localizedHref } from "@/i18n/links";
import { PasswordInput } from "./password-input";
import { authErrorMessage, authRequest } from "./auth-error";
import { AuthHeading, FormAlert, SubmitButton } from "./auth-ui";
import { GoogleButton } from "./google-button";

export function SignUpForm() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { name: "", email: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ name, email, password }) => {
    setFormError(null);
    const error = await authRequest(() =>
      authClient.signUp.email({ name, email, password }),
    );
    if (error) {
      setFormError(authErrorMessage(error, t));
      return;
    }
    router.push(verifyEmailRoute(email));
  });

  return (
    <form className="flex flex-col gap-6" onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <AuthHeading title={t("signUpForm.title")}>
          {t("signUpForm.subtitle")}
        </AuthHeading>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="name">{t("signUpForm.yourName")}</FieldLabel>
          <Input
            variant="ink"
            id="name"
            autoComplete="name"
            autoFocus
            placeholder="Jane Smith"
            aria-invalid={!!errors.name}
            {...form.register("name")}
          />
          <FieldError errors={[errors.name]} />
        </Field>
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="email">{t("common.email")}</FieldLabel>
          <Input
            variant="ink"
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@yourbusiness.com"
            aria-invalid={!!errors.email}
            {...form.register("email")}
          />
          <FieldError errors={[errors.email]} />
        </Field>
        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="password">{t("common.password")}</FieldLabel>
          <PasswordInput
            id="password"
            placeholder={t("signUpForm.passwordPlaceholder")}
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
            {t("signUpForm.submit")}
          </SubmitButton>
        </Field>
        <FieldSeparator>{t("common.orContinueWith")}</FieldSeparator>
        <Field>
          <GoogleButton onError={setFormError} disabled={isSubmitting} />
          <FieldDescription className="text-center">
            {t("signUpForm.haveAccount")}{" "}
            <Link href={localizedHref(routes.signIn, locale)}>
              {t("signUpForm.signIn")}
            </Link>
          </FieldDescription>
        </Field>
      </FieldGroup>
    </form>
  );
}
