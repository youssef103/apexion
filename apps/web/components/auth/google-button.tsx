"use client";

import { Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@systemcraft/design-system/components";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { authClient } from "@/platform/auth/client";
import { absoluteAppUrl, routes } from "@/lib/routes";
import { authErrorMessage, authRequest } from "./auth-error";

export function GoogleButton({
  onError,
  disabled,
}: {
  onError: (message: string) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("auth");
  const [pending, setPending] = useState(false);

  async function continueWithGoogle() {
    setPending(true);
    const error = await authRequest(() =>
      authClient.signIn.social({
        provider: "google",
        callbackURL: absoluteAppUrl(routes.dashboard),
        errorCallbackURL: absoluteAppUrl(routes.signIn),
      }),
    );
    // On success the browser is already leaving for Google, so stay pending.
    if (error) {
      setPending(false);
      onError(authErrorMessage(error, t));
    }
  }

  return (
    <Button
      type="button"
      variant="form-secondary"
      size="field"
      disabled={disabled || pending}
      aria-busy={pending}
      onClick={continueWithGoogle}
    >
      {pending ? (
        <Loader2Icon className="animate-spin" aria-hidden />
      ) : (
        <ProviderLogo provider="google" size={16} className="size-4" />
      )}
      {t("common.continueWithGoogle")}
    </Button>
  );
}
