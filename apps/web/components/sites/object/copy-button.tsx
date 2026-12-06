"use client";

import { Button } from "@systemcraft/design-system/components";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ComponentProps } from "react";

/** Copies `value` and confirms for a moment. Clipboard failures are silent: the value stays selectable. */
export function CopyButton({
  value,
  size = "default",
  variant = "outline",
}: {
  value: string;
  size?: ComponentProps<typeof Button>["size"];
  variant?: ComponentProps<typeof Button>["variant"];
}) {
  const t = useTranslations("sites");
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );
  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      disabled={!value}
      onClick={() => {
        void navigator.clipboard
          .writeText(value)
          .then(() => {
            setCopied(true);
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setCopied(false), 1500);
          })
          .catch(() => undefined);
      }}
    >
      {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
      <span aria-live="polite">{copied ? t("common.linkCopied") : t("common.copyLink")}</span>
    </Button>
  );
}
