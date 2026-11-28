"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  type AddAllowedDomainInput,
  type AddAllowedDomainOutput,
  addAllowedDomainSchema,
} from "@systemcraft/shared";
import { GlobeIcon, PlusIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import {
  IconButton,
  Button,
  Field,
  FieldDescription,
  FieldError,
  Input,
} from "@systemcraft/design-system/components";

import { DEVELOPMENT_HOSTS } from "@/lib/visitor/development-hosts";
import type { WidgetSettingsForm } from "./form";

export function DomainsSection({
  form,
  domains,
}: {
  form: WidgetSettingsForm;
  domains: readonly string[];
}) {
  const t = useTranslations("widget");
  const addForm = useForm<
    AddAllowedDomainInput,
    unknown,
    AddAllowedDomainOutput
  >({
    resolver: zodResolver(addAllowedDomainSchema),
    defaultValues: { domain: "" },
  });
  const { errors } = addForm.formState;

  function setDomains(next: string[]) {
    form.setValue("allowedDomains", next, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }

  const onAdd = addForm.handleSubmit(({ domain }) => {
    if (domains.includes(domain)) {
      addForm.setError("domain", {
        message: t("settings.domains.alreadyAdded", { domain }),
      });
      return;
    }
    setDomains([...domains, domain]);
    addForm.reset();
  });

  return (
    <SettingsSection
      id="domains"
      title={t("settings.domains.title")}
      description={t("settings.domains.description")}
    >
      <SettingsRow
        label={t("settings.domains.add")}
        htmlFor="allowed-domain"
        description={t("settings.domains.addHint")}
      >
        <form onSubmit={onAdd} noValidate>
          <Field data-invalid={!!errors.domain}>
            <div className="flex gap-2">
              <Input
                id="allowed-domain"
                size="lg"
                placeholder="example.com"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={!!errors.domain}
                {...addForm.register("domain")}
              />
              <Button type="submit" size="lg" variant="outline">
                <PlusIcon data-icon="inline-start" aria-hidden />
                {t("settings.domains.addButton")}
              </Button>
            </div>
            <FieldError errors={[errors.domain]} />
            {errors.domain ? null : (
              <FieldDescription>
                {t("settings.domains.pasteHint")}
              </FieldDescription>
            )}
          </Field>
        </form>
      </SettingsRow>

      {domains.length === 0 ? (
        <p className="bg-muted/40 px-4 py-3 text-sm text-muted-foreground md:px-5">
          {t("settings.domains.empty")}
        </p>
      ) : (
        <ul
          aria-label={t("settings.domains.listLabel")}
          className="divide-y divide-foreground/5"
        >
          {domains.map((domain) => (
            <li
              key={domain}
              className="flex min-h-14 items-center gap-3 py-2 ps-4 pe-2.5 transition-colors duration-150 hover:bg-muted/40 md:ps-5"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                <GlobeIcon className="size-4" aria-hidden />
              </span>
              <span
                title={domain}
                className="min-w-0 flex-1 truncate font-mono text-sm"
              >
                {domain}
              </span>
              <IconButton
                label={t("settings.domains.remove", { domain })}
                size="icon"
                onClick={() =>
                  setDomains(domains.filter((item) => item !== domain))
                }
              >
                <XIcon aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {DEVELOPMENT_HOSTS.includes("localhost") ? (
        <p className="px-4 py-3 text-[13px] text-muted-foreground md:px-5">
          {t("settings.domains.localhost")}
        </p>
      ) : null}
    </SettingsSection>
  );
}
