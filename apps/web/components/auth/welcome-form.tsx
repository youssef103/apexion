"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  type CreateWorkspaceInput,
  createWorkspaceSchema,
} from "@systemcraft/shared";
import { isDefinedError } from "@orpc/client";
import { useTranslations } from "next-intl";
import { useMutation } from "@tanstack/react-query";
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
  Input,
} from "@systemcraft/design-system/components";

import { authClient } from "@/platform/auth/client";
import { orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";
import { authRequest } from "./auth-error";
import { AuthHeading, FormAlert, SubmitButton } from "./auth-ui";

export function WelcomeForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const form = useForm<CreateWorkspaceInput>({
    resolver: zodResolver(createWorkspaceSchema),
    defaultValues: { name: "" },
  });
  const { errors } = form.formState;

  const createWorkspace = useMutation(
    orpc.workspace.create.mutationOptions({
      onSuccess: () => {
        router.replace(routes.dashboard);
        router.refresh();
      },
      onError: (error) => {
        // The page gate sends a signed-out or unverified owner to the right place.
        if (isDefinedError(error)) router.refresh();
      },
    }),
  );
  const pending = createWorkspace.isPending || createWorkspace.isSuccess;

  const onSubmit = form.handleSubmit((input) => createWorkspace.mutate(input));

  const formError =
    createWorkspace.error && !isDefinedError(createWorkspace.error)
      ? t("welcomeForm.saveError")
      : null;

  async function signOut() {
    setSigningOut(true);
    await authRequest(() => authClient.signOut());
    router.replace(routes.signIn);
    router.refresh();
  }

  return (
    <form className="flex flex-col gap-6" onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <AuthHeading title={t("welcomeForm.title")}>
          {t("welcomeForm.subtitle")}
        </AuthHeading>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="name">
            {t("welcomeForm.businessName")}
          </FieldLabel>
          <Input
            variant="ink"
            id="name"
            autoComplete="organization"
            autoFocus
            placeholder="Acme Bakery"
            disabled={pending}
            aria-invalid={!!errors.name}
            {...form.register("name")}
          />
          <FieldError errors={[errors.name]} />
        </Field>
        <FormAlert message={formError} />
        <Field>
          <SubmitButton pending={pending}>
            {t("welcomeForm.submit")}
          </SubmitButton>
        </Field>
        <FieldDescription className="text-center">
          {t("welcomeForm.notYou")}{" "}
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 text-sm font-normal text-foreground underline"
            disabled={signingOut || pending}
            onClick={signOut}
          >
            {t("welcomeForm.signOut")}
          </Button>
        </FieldDescription>
      </FieldGroup>
    </form>
  );
}
