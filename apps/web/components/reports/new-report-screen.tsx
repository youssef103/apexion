"use client";

import { useTranslations } from "next-intl";

import { useMutation } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  BookMarkedIcon,
  CopyIcon,
  FilePlus2Icon,
  LayoutDashboardIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
} from "@systemcraft/design-system/components";
import { CloneReportDialog } from "@/components/reports/dialogs/clone-report-dialog";
import { UnavailableDialog } from "@/components/reports/dialogs/unavailable-dialog";
import { client } from "@/lib/orpc/client";
import { reportsTabRoute } from "@/lib/routes";

const getSources = (t: (key: string) => string) =>
  [
    {
      title: t("new.source1Title"),
      description: t("new.source1Description"),
      action: t("new.select"),
      icon: FilePlus2Icon,
    },
    {
      title: t("new.source2Title"),
      description: t("new.source2Description"),
      action: t("new.select"),
      icon: BookMarkedIcon,
    },
    {
      title: t("new.source3Title"),
      description: t("new.source3Description"),
      action: t("overview.clone"),
      icon: CopyIcon,
    },
  ] as const;

function builderRoute(reportId: string) {
  return `${reportsTabRoute("custom-reports")}/${reportId}?created=1`;
}

export function NewReportScreen() {
  const t = useTranslations("reports");
  const router = useRouter();
  const SOURCES = getSources(t);
  const [dashboard, setDashboard] = useState("");
  const [cloneOpen, setCloneOpen] = useState(false);
  const [unavailable, setUnavailable] = useState<{
    title: string;
    description: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () => client.reports.create({ name: t("common.unsavedTitle") }),
    onSuccess: (record) => {
      router.push(builderRoute(record.id));
    },
    onError: (cause: unknown) => {
      setError(cause instanceof Error ? cause.message : t("new.failedCreate"));
    },
  });

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8 lg:px-6 lg:py-12">
        <div className="flex flex-col gap-4">
          <Button
            variant="ghost"
            size="sm"
            className="w-fit"
            onClick={() => router.push(reportsTabRoute("custom-reports"))}
          >
            <ArrowLeftIcon className="size-4" /> {t("common.back")}
          </Button>
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("overview.newReport")}
          </h1>
        </div>

        <section className="grid gap-3 sm:grid-cols-3">
          {SOURCES.map((source, index) => (
            <Card key={source.title} className="gap-3">
              <CardHeader>
                <source.icon className="size-5 text-primary" />
                <CardTitle className="text-base">{source.title}</CardTitle>
                <CardDescription>{source.description}</CardDescription>
                <Button
                  size="sm"
                  className="mt-1 w-fit"
                  disabled={create.isPending}
                  onClick={() => {
                    if (index === 0) create.mutate();
                    else if (index === 1)
                      setUnavailable({
                        title: t("new.templateTitle"),
                        description: t("new.templateDescription"),
                      });
                    else setCloneOpen(true);
                  }}
                >
                  {source.action}
                </Button>
              </CardHeader>
            </Card>
          ))}
        </section>

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex items-center gap-4">
          <Separator className="flex-1" />
          <span className="text-sm text-muted-foreground">{t("new.or")}</span>
          <Separator className="flex-1" />
        </div>

        <section className="flex flex-col gap-4 rounded-xl border bg-card p-5">
          <div className="flex items-start gap-3">
            <LayoutDashboardIcon className="mt-0.5 size-5 text-primary" />
            <div>
              <h2 className="font-medium">{t("new.importTitle")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("new.importDescription")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Field className="min-w-56 flex-1">
              <FieldLabel htmlFor="report-dashboard">
                {t("new.dashboard")}
              </FieldLabel>
              <Select
                value={dashboard}
                items={[{ value: "main", label: t("new.mainDashboard") }]}
                onValueChange={(value) => setDashboard(value ?? "")}
              >
                <SelectTrigger id="report-dashboard" className="w-full">
                  <SelectValue placeholder={t("new.chooseDashboard")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="main">{t("new.mainDashboard")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Button
              disabled={!dashboard}
              onClick={() =>
                setUnavailable({
                  title: t("new.dashboardImportTitle"),
                  description: t("new.dashboardImportDescription"),
                })
              }
            >
              {t("new.import")}
            </Button>
          </div>
        </section>
      </div>

      <CloneReportDialog open={cloneOpen} onOpenChange={setCloneOpen} />
      <UnavailableDialog
        open={!!unavailable}
        onOpenChange={(open) => {
          if (!open) setUnavailable(null);
        }}
        title={unavailable?.title ?? ""}
        description={unavailable?.description ?? ""}
      />
    </div>
  );
}
