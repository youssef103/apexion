"use client";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Field,
  FieldLabel,
  Input,
  Switch,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import {
  ArrowRightIcon,
  GitBranchIcon,
  ListIcon,
  SparklesIcon,
} from "lucide-react";
import { useState } from "react";
import type { SaveWorkflowGlobalSettingsInput } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import { WorkflowsSubnav } from "./workflows-subnav";

const SAVE_FAILED = "workflows.settings.saveFailed";

export function WorkflowsSettingsScreen() {
  const t = useTranslations("workflows");
  const queryClient = useQueryClient();
  const { data: settings } = useSuspenseQuery(
    orpc.workflows.globalSettingsGet.queryOptions(),
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const update = useMutation({
    mutationFn: async (patch: SaveWorkflowGlobalSettingsInput) => {
      const [err, savedSettings] = await safe(
        client.workflows.globalSettingsUpdate(patch),
      );
      if (err) throw err;
      return savedSettings;
    },
    onSuccess: async (savedSettings) => {
      queryClient.setQueryData(
        orpc.workflows.globalSettingsGet.queryKey(),
        savedSettings,
      );
      setSaved(true);
      setError(null);
      await queryClient.invalidateQueries({ queryKey: orpc.workflows.key() });
    },
    onError: (err: Error) => setError(err.message || t(SAVE_FAILED)),
  });

  const save = (patch: SaveWorkflowGlobalSettingsInput) => {
    setSaved(false);
    update.mutate(patch);
  };

  return (
    <>
      <WorkflowsSubnav />
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8">
        <div>
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("settings.title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("settings.description")}
          </p>
        </div>

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {saved ? (
          <p className="text-xs text-muted-foreground" role="status">
            {t("common.saved")}
          </p>
        ) : null}

        <Card className="flex flex-wrap items-center gap-4 bg-linear-to-r from-violet-500/10 via-primary/5 to-sky-500/10 p-5">
          <SparklesIcon className="size-6 text-violet-600" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{t("settings.proTitle")}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t("settings.proDescription")}
            </p>
          </div>
          <Button variant="outline" size="sm" disabled>
            {t("settings.viewPlans")} <ArrowRightIcon className="size-3.5" />
          </Button>
          <Badge variant="secondary" className="text-[10px]">
            {t("common.planned")}
          </Badge>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-medium">
            {t("settings.defaultBuilder")}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t("settings.defaultBuilderHint")}
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <BuilderCard
              title={t("builders.standard")}
              description={t("settings.standardDescription")}
              icon={<ListIcon className="size-5" />}
              active={settings.defaultBuilder === "standard"}
              onClick={() => save({ defaultBuilder: "standard" })}
            />
            <BuilderCard
              title={t("builders.advanced")}
              description={t("settings.advancedDescription")}
              icon={<GitBranchIcon className="size-5" />}
              active={settings.defaultBuilder === "advanced"}
              onClick={() => save({ defaultBuilder: "advanced" })}
            />
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-medium">{t("settings.whoCanSwitch")}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t("settings.rolesPlanned")}
          </p>
          <div className="mt-3 flex items-center gap-2">
            <Badge variant="secondary">
              {settings.whoCanSwitch === "admins"
                ? t("settings.admins")
                : t("settings.allUsers")}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                save({
                  whoCanSwitch:
                    settings.whoCanSwitch === "admins" ? "all" : "admins",
                })
              }
            >
              {t("common.change")}
            </Button>
          </div>
        </Card>

        <Card className="p-0">
          <h2 className="border-b px-5 py-3 text-sm font-medium">
            {t("settings.workflowDefaults")}
          </h2>
          <div className="divide-y">
            <SettingRow
              title={t("settings.emailNotification")}
              description={t("settings.emailNotificationHint")}
              checked={settings.emailNotification}
              onChange={(value) => save({ emailNotification: value })}
            />
            <SettingRow
              title={t("common.autoSave")}
              description={t("settings.autoSaveHint")}
              checked={settings.autoSave}
              onChange={(value) => save({ autoSave: value })}
            />
            <SettingRow
              title={t("settings.pauseWorkflow")}
              description={t("settings.pauseWorkflowHint")}
              checked={settings.pauseWorkflow}
              onChange={(value) => save({ pauseWorkflow: value })}
            />
            <div className="grid gap-3 px-5 py-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="workflow-pause-from">
                  {t("settings.pauseFrom")}
                </FieldLabel>
                <Input
                  id="workflow-pause-from"
                  type="date"
                  value={settings.pauseFrom ?? ""}
                  onChange={(event) =>
                    save({ pauseFrom: event.target.value || null })
                  }
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="workflow-pause-to">
                  {t("settings.pauseTo")}
                </FieldLabel>
                <Input
                  id="workflow-pause-to"
                  type="date"
                  value={settings.pauseTo ?? ""}
                  onChange={(event) =>
                    save({ pauseTo: event.target.value || null })
                  }
                />
              </Field>
            </div>
            <SettingRow
              title={t("settings.workflowAi")}
              description={t("settings.workflowAiHint")}
              checked={settings.workflowAi}
              onChange={(value) => save({ workflowAi: value })}
            />
          </div>
        </Card>
      </div>
    </>
  );
}

function BuilderCard({
  title,
  description,
  icon,
  active,
  onClick,
}: {
  title: string;
  description: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-lg border p-4 text-left transition-colors",
        active
          ? "border-primary bg-primary/5 ring-1 ring-primary/20"
          : "hover:border-primary/50",
      )}
    >
      <span
        className={cn(
          "flex size-9 items-center justify-center rounded-lg",
          active
            ? "bg-primary/10 text-primary"
            : "bg-muted text-muted-foreground",
        )}
      >
        {icon}
      </span>
      <p className="mt-3 text-sm font-medium">{title}</p>
      <p className="mt-1 text-xs text-muted-foreground">{description}</p>
    </button>
  );
}

function SettingRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-6 px-5 py-4">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}
