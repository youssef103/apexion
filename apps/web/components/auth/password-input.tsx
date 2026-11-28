"use client";

import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ComponentProps, useState } from "react";
import { Button, Input } from "@systemcraft/design-system/components";

export function PasswordInput(
  props: Omit<ComponentProps<typeof Input>, "variant" | "type">,
) {
  const t = useTranslations("auth");
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        variant="ink"
        type={visible ? "text" : "password"}
        className="pe-12"
        {...props}
      />
      <div className="absolute inset-y-0 end-2 flex items-center">
        <Button
          type="button"
          variant="form-ghost"
          size="icon-sm"
          className="rounded-md"
          aria-label={
            visible ? t("common.hidePassword") : t("common.showPassword")
          }
          aria-pressed={visible}
          onClick={() => setVisible((value) => !value)}
        >
          {visible ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
        </Button>
      </div>
    </div>
  );
}
