"use client";

import { useTranslations } from "next-intl";
import { Input } from "@systemcraft/design-system/components";

export function SearchInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("marketing");
  return (
    <Input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={t("emails.searchCategory")}
      aria-label={t("emails.searchTemplates")}
    />
  );
}
