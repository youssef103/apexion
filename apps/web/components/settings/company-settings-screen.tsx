"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { CopyIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import * as z from "zod";
import {
  Button,
  Card,
  FieldError,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import {
  businessNameSchema,
  type CurrentOwner,
  type SaveWorkspaceProfileInput,
  workspaceProfileSchema,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";

const MAX_LOGO_BYTES = 2_500_000;

const formSchema = z.object({
  name: businessNameSchema,
  legalBusinessName: z.string().max(120),
  businessEmail: z.string(),
  businessPhone: z.string().max(40),
  website: z.string(),
  businessNiche: z.string().max(80),
  brandedDomain: z.string().max(160),
  registrationNumber: z.string().max(80),
  currency: z.string().min(3).max(3),
  timeZone: z.string().min(1).max(80),
  platformLanguage: z.string().min(2).max(20),
  logoUrl: z.string().max(3_500_000),
  addressStreet: z.string().max(160),
  addressCity: z.string().max(80),
  addressState: z.string().max(80),
  addressPostalCode: z.string().max(20),
  addressCountry: z.string().max(80),
});

type FormValues = z.infer<typeof formSchema>;
type ProfileValues = z.infer<typeof workspaceProfileSchema>;

function valuesFromProfile(profile: ProfileValues): FormValues {
  return {
    ...profile,
    legalBusinessName: profile.legalBusinessName ?? "",
    businessEmail: profile.businessEmail ?? "",
    businessPhone: profile.businessPhone ?? "",
    website: profile.website ?? "",
    businessNiche: profile.businessNiche ?? "",
    brandedDomain: profile.brandedDomain ?? "",
    registrationNumber: profile.registrationNumber ?? "",
    logoUrl: profile.logoUrl ?? "",
    addressStreet: profile.addressStreet ?? "",
    addressCity: profile.addressCity ?? "",
    addressState: profile.addressState ?? "",
    addressPostalCode: profile.addressPostalCode ?? "",
    addressCountry: profile.addressCountry ?? "",
  };
}

function nullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function choices(
  values: readonly (string | readonly [string, string])[],
  current: string,
): readonly { value: string; label: string }[] {
  const normalized = values.map((value) =>
    typeof value === "string"
      ? { value, label: value }
      : { value: value[0], label: value[1] },
  );
  return normalized.some((choice) => choice.value === current)
    ? normalized
    : [...normalized, { value: current, label: current }];
}

export function CompanySettingsScreen() {
  const t = useTranslations("settings");

  const niches = [
    ["Local services", t("company.niches.localServices")],
    ["Healthcare", t("company.niches.healthcare")],
    ["Education", t("company.niches.education")],
    ["Retail", t("company.niches.retail")],
    ["Professional services", t("company.niches.professionalServices")],
    ["Technology", t("company.niches.technology")],
    ["Hospitality", t("company.niches.hospitality")],
    ["Nonprofit", t("company.niches.nonprofit")],
    ["Other", t("company.niches.other")],
  ] as const;
  const currencies = [
    ["USD", t("company.currencies.usd")],
    ["EUR", t("company.currencies.eur")],
    ["GBP", t("company.currencies.gbp")],
    ["SEK", t("company.currencies.sek")],
    ["NOK", t("company.currencies.nok")],
    ["DKK", t("company.currencies.dkk")],
    ["CAD", t("company.currencies.cad")],
    ["AUD", t("company.currencies.aud")],
  ] as const;
  const countries = [
    ["Sweden", t("company.countries.sweden")],
    ["Norway", t("company.countries.norway")],
    ["Denmark", t("company.countries.denmark")],
    ["Finland", t("company.countries.finland")],
    ["United States", t("company.countries.unitedStates")],
    ["United Kingdom", t("company.countries.unitedKingdom")],
    ["Germany", t("company.countries.germany")],
    ["France", t("company.countries.france")],
    ["Canada", t("company.countries.canada")],
    ["Australia", t("company.countries.australia")],
  ] as const;
  const timeZones = [
    ["Europe/Stockholm", "GMT+01:00 Europe/Stockholm (CET)"],
    ["Europe/Oslo", "GMT+01:00 Europe/Oslo (CET)"],
    ["Europe/Copenhagen", "GMT+01:00 Europe/Copenhagen (CET)"],
    ["Europe/London", "GMT+00:00 Europe/London"],
    ["America/New_York", "GMT-05:00 America/New_York"],
    ["America/Los_Angeles", "GMT-08:00 America/Los_Angeles"],
    ["UTC", "UTC"],
  ] as const;
  const languages = [
    ["en-US", t("company.languages.enUs")],
    ["en-GB", t("company.languages.enGb")],
    ["sv-SE", t("company.languages.svSe")],
    ["nb-NO", t("company.languages.nbNo")],
    ["da-DK", t("company.languages.daDk")],
    ["de-DE", t("company.languages.deDe")],
    ["fr-FR", t("company.languages.frFr")],
  ] as const;

  const { data: profile } = useSuspenseQuery(orpc.workspace.get.queryOptions());
  const { data: viewer } = useSuspenseQuery(
    orpc.owner.getCurrent.queryOptions(),
  );
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: valuesFromProfile(profile),
    mode: "onChange",
  });
  const { errors, isSubmitting, isDirty } = form.formState;

  useEffect(() => {
    form.reset(valuesFromProfile(profile));
  }, [form, profile]);

  const save = useMutation({
    mutationFn: async (input: SaveWorkspaceProfileInput) => {
      const [error, saved] = await safe(client.workspace.update(input));
      if (error) throw error;
      return saved;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(orpc.workspace.get.queryKey(), saved);
      queryClient.setQueryData(
        orpc.owner.getCurrent.queryKey(),
        (current: CurrentOwner | undefined) =>
          current
            ? {
                ...current,
                workspace: { ...current.workspace, name: saved.name },
              }
            : current,
      );
      form.reset(valuesFromProfile(saved));
    },
  });

  const [profileName, setProfileName] = useState(viewer.owner.name);
  const profileSave = useMutation({
    mutationFn: async (name: string) => {
      const [error, saved] = await safe(client.users.updateProfile({ name }));
      if (error) throw error;
      return saved;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(
        orpc.owner.getCurrent.queryKey(),
        (current: CurrentOwner | undefined) =>
          current
            ? { ...current, owner: { ...current.owner, name: saved.name } }
            : current,
      );
    },
  });

  const submit = form.handleSubmit((values) =>
    save.mutate({
      name: values.name,
      legalBusinessName: nullable(values.legalBusinessName),
      businessEmail: nullable(values.businessEmail),
      businessPhone: nullable(values.businessPhone),
      website: nullable(values.website),
      businessNiche: nullable(values.businessNiche),
      brandedDomain: nullable(values.brandedDomain),
      registrationNumber: nullable(values.registrationNumber),
      platformLanguage: values.platformLanguage,
      logoUrl: nullable(values.logoUrl),
      currency: values.currency.toUpperCase(),
      timeZone: values.timeZone,
      addressStreet: nullable(values.addressStreet),
      addressCity: nullable(values.addressCity),
      addressState: nullable(values.addressState),
      addressPostalCode: nullable(values.addressPostalCode),
      addressCountry: nullable(values.addressCountry),
    }),
  );

  function selectLogo(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      form.setError("logoUrl", { message: t("company.imageTooLarge") });
      return;
    }
    if (
      !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(
        file.type,
      )
    ) {
      form.setError("logoUrl", { message: t("company.wrongImageType") });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      form.setValue("logoUrl", String(reader.result), {
        shouldDirty: true,
      });
    };
    reader.readAsDataURL(file);
  }

  const [logoUrl, timeZone, language, currency, niche, country] = useWatch({
    control: form.control,
    name: [
      "logoUrl",
      "timeZone",
      "platformLanguage",
      "currency",
      "businessNiche",
      "addressCountry",
    ],
  });

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("company.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("company.description")}
        </p>
      </div>
      {save.isError ? <FieldError>{t("company.saveFailed")}</FieldError> : null}

      <Card className="flex flex-col gap-5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <h2 className="text-base font-semibold">
            {t("company.yourProfile")}
          </h2>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="text-sm font-medium" htmlFor="owner-name">
              {t("company.yourName")}
            </label>
            <Input
              id="owner-name"
              value={profileName}
              onChange={(event) => setProfileName(event.target.value)}
            />
          </div>
          <Button
            type="button"
            disabled={
              profileSave.isPending || profileName.trim() === viewer.owner.name
            }
            onClick={() => profileSave.mutate(profileName)}
          >
            {profileSave.isPending
              ? t("company.saving")
              : t("company.saveProfile")}
          </Button>
        </div>
        {profileSave.isError ? (
          <FieldError>{t("company.profileSaveFailed")}</FieldError>
        ) : null}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <Card className="flex flex-col gap-5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <h2 className="text-base font-semibold">
              {t("company.generalInformation")}
            </h2>
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              {t("company.locationId")}
              <button
                type="button"
                aria-label={t("company.copyLocationId")}
                onClick={() =>
                  void navigator.clipboard.writeText(viewer.workspace.id)
                }
                className="rounded p-1 transition-colors duration-150 ease-out-expo outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
              >
                <CopyIcon className="size-3.5" />
              </button>
              <span className="font-mono">{viewer.workspace.id}</span>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="flex size-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed bg-muted/40">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoUrl}
                  alt={t("company.fullLogo")}
                  loading="lazy"
                  decoding="async"
                  className="size-full object-contain"
                />
              ) : (
                <span className="text-xs text-muted-foreground">
                  {t("company.fullLogo")}
                </span>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm font-medium">{t("company.fullLogo")}</p>
              <p className="text-xs text-muted-foreground">
                {t("company.logoHint")}
              </p>
              <div className="mt-1 flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileRef.current?.click()}
                >
                  {t("company.upload")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!logoUrl}
                  onClick={() =>
                    form.setValue("logoUrl", "", { shouldDirty: true })
                  }
                >
                  {t("company.remove")}
                </Button>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(event) => selectLogo(event.target.files?.[0])}
              />
              {errors.logoUrl ? (
                <FieldError>{errors.logoUrl.message}</FieldError>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium" htmlFor="profile-name">
              {t("company.friendlyName")}
            </label>
            <Input id="profile-name" {...form.register("name")} />
            {errors.name ? (
              <FieldError>{errors.name.message}</FieldError>
            ) : null}
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium" htmlFor="profile-legal-name">
              {t("company.legalName")}
            </label>
            <Input
              id="profile-legal-name"
              {...form.register("legalBusinessName")}
              placeholder={t("company.legalName")}
            />
            <p className="text-xs text-muted-foreground">
              {t("company.legalNameHint")}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium" htmlFor="profile-email">
                {t("company.businessEmail")}
              </label>
              <Input id="profile-email" {...form.register("businessEmail")} />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium" htmlFor="profile-phone">
                {t("company.businessPhone")}
              </label>
              <Input id="profile-phone" {...form.register("businessPhone")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium" htmlFor="profile-domain">
                {t("company.brandedDomain")}
              </label>
              <Input
                id="profile-domain"
                {...form.register("brandedDomain")}
                placeholder={t("company.brandedDomain")}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                className="text-sm font-medium"
                htmlFor="profile-registration"
              >
                {t("company.registrationNumber")}
              </label>
              <Input
                id="profile-registration"
                {...form.register("registrationNumber")}
                placeholder={t("company.registrationNumber")}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium" htmlFor="profile-website">
              {t("company.businessWebsite")}
            </label>
            <Input id="profile-website" {...form.register("website")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="businessNiche"
              render={({ field }) => (
                <div className="flex flex-col gap-1">
                  <label
                    className="text-sm font-medium"
                    htmlFor="profile-niche"
                  >
                    {t("company.niche")}
                  </label>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="profile-niche">
                      <SelectValue placeholder={t("company.chooseOne")} />
                    </SelectTrigger>
                    <SelectContent>
                      {choices(niches, niche).map((choice) => (
                        <SelectItem key={choice.value} value={choice.value}>
                          {choice.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            />
            <Controller
              control={form.control}
              name="currency"
              render={({ field }) => (
                <div className="flex flex-col gap-1">
                  <label
                    className="text-sm font-medium"
                    htmlFor="profile-currency"
                  >
                    {t("company.currency")}
                  </label>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="profile-currency">
                      <SelectValue placeholder={t("company.chooseOne")} />
                    </SelectTrigger>
                    <SelectContent>
                      {choices(currencies, currency).map((choice) => (
                        <SelectItem key={choice.value} value={choice.value}>
                          {choice.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={!isDirty || isSubmitting}>
              {isSubmitting ? t("company.saving") : t("company.update")}
            </Button>
          </div>
        </Card>

        <Card className="flex flex-col gap-5 p-5">
          <div className="flex items-center justify-between border-b pb-3">
            <h2 className="text-base font-semibold">
              {t("company.addressTitle")}
            </h2>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium" htmlFor="profile-street">
              {t("company.street")}
            </label>
            <Input id="profile-street" {...form.register("addressStreet")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium" htmlFor="profile-city">
                {t("company.city")}
              </label>
              <Input id="profile-city" {...form.register("addressCity")} />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium" htmlFor="profile-postal">
                {t("company.postalCode")}
              </label>
              <Input
                id="profile-postal"
                {...form.register("addressPostalCode")}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium" htmlFor="profile-state">
              {t("company.state")}
            </label>
            <Input id="profile-state" {...form.register("addressState")} />
          </div>

          <Controller
            control={form.control}
            name="addressCountry"
            render={({ field }) => (
              <div className="flex flex-col gap-1">
                <label
                  className="text-sm font-medium"
                  htmlFor="profile-country"
                >
                  {t("company.country")}
                </label>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="profile-country">
                    <SelectValue placeholder={t("company.chooseOne")} />
                  </SelectTrigger>
                  <SelectContent>
                    {choices(countries, country).map((choice) => (
                      <SelectItem key={choice.value} value={choice.value}>
                        {choice.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          />

          <Controller
            control={form.control}
            name="timeZone"
            render={({ field }) => (
              <div className="flex flex-col gap-1">
                <label
                  className="text-sm font-medium"
                  htmlFor="profile-timezone"
                >
                  {t("company.timeZone")}
                </label>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="profile-timezone">
                    <SelectValue placeholder={t("company.chooseOne")} />
                  </SelectTrigger>
                  <SelectContent>
                    {choices(timeZones, timeZone).map((choice) => (
                      <SelectItem key={choice.value} value={choice.value}>
                        {choice.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          />

          <Controller
            control={form.control}
            name="platformLanguage"
            render={({ field }) => (
              <div className="flex flex-col gap-1">
                <label
                  className="text-sm font-medium"
                  htmlFor="profile-language"
                >
                  {t("company.language")}
                </label>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="profile-language">
                    <SelectValue placeholder={t("company.chooseOne")} />
                  </SelectTrigger>
                  <SelectContent>
                    {choices(languages, language).map((choice) => (
                      <SelectItem key={choice.value} value={choice.value}>
                        {choice.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {t("company.languageHint")}
                </p>
              </div>
            )}
          />

          <div className="flex justify-end">
            <Button type="submit" disabled={!isDirty || isSubmitting}>
              {isSubmitting ? t("company.saving") : t("company.update")}
            </Button>
          </div>
        </Card>
      </div>
    </form>
  );
}
