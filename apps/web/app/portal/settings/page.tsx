"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Field,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { orpc } from "@/lib/orpc/client";
import { portalLanguage } from "@/lib/sites/portal-ui";

export default function PortalSettingsPage() {
  const t = useTranslations("sites");
  const id = useId();
  const { data } = useSuspenseQuery(orpc.portal.me.queryOptions());
  const language = portalLanguage(data.language);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-2xl tracking-[-0.03em]">
        {t("portal.visitor.settingsTitle")}
      </h1>
      <Card className="p-5">
        <div className="grid max-w-xl gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-email`}>
              {t("portal.visitor.email")}
            </FieldLabel>
            <Input id={`${id}-email`} value={data.email} readOnly />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-language`}>
              {t("portal.language")}
            </FieldLabel>
            <Input
              id={`${id}-language`}
              value={
                language ? t(`portal.languages.${language}`) : data.language
              }
              readOnly
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-invite`}>
              {t("portal.visitor.portalInvite")}
            </FieldLabel>
            <Input id={`${id}-invite`} value={data.inviteLabel} readOnly />
          </Field>
        </div>
        <p className="mt-5 text-sm text-muted-foreground">
          {t("portal.visitor.signOutNote")}
        </p>
        <Button
          variant="outline"
          className="mt-3"
          render={<a href="/portal/signout" />}
          nativeButton={false}
        >
          {t("portal.visitor.signOut")}
        </Button>
      </Card>
    </div>
  );
}
