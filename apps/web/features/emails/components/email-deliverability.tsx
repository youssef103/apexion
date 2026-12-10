"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  Skeleton,
} from "@systemcraft/design-system/components";
import {
  normalizeSendingDomain,
  type DeliverabilityReport,
  type DeliverabilityStatus,
} from "@systemcraft/shared";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleXIcon,
  CopyIcon,
  RefreshCwIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { orpc } from "@/lib/orpc/client";
import { ErrorNote, PROVIDER_LABELS, useReadableError } from "./emails-shared";

const SPF_ISSUES = ["missing", "multiple", "too_many_lookups", "allows_all", "no_all", "neutral_all", "dns_error"] as const;
const DMARC_ISSUES = ["missing", "multiple", "no_policy", "monitor_only", "dns_error"] as const;

function StatusIcon({ status }: { status: DeliverabilityStatus }) {
  if (status === "pass") return <CircleCheckIcon className="size-5 text-emerald-600" aria-hidden />;
  if (status === "warn") return <CircleAlertIcon className="size-5 text-amber-600" aria-hidden />;
  return <CircleXIcon className="size-5 text-destructive" aria-hidden />;
}

function CopyValue({ value }: { value: string }) {
  const t = useTranslations("marketing");
  return (
    <div className="flex items-start gap-2 rounded-md border bg-muted/40 px-2 py-1.5">
      <code className="min-w-0 flex-1 text-xs break-all">{value}</code>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={t("emails.deliverability.copy")}
        onClick={() => {
          void navigator.clipboard.writeText(value).then(
            () => toast.success(t("emails.deliverability.copied")),
            () => toast.error(t("common.somethingWrong")),
          );
        }}
      >
        <CopyIcon className="size-4" />
      </Button>
    </div>
  );
}

function CheckRow({
  title,
  status,
  children,
}: {
  title: string;
  status: DeliverabilityStatus;
  children: React.ReactNode;
}) {
  const t = useTranslations("marketing");
  return (
    <li className="flex gap-3 border-b py-4 last:border-b-0">
      <StatusIcon status={status} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">{title}</h3>
          <Badge variant={status === "pass" ? "default" : status === "warn" ? "secondary" : "destructive"}>
            {t(`emails.deliverability.status.${status}`)}
          </Badge>
        </div>
        {children}
      </div>
    </li>
  );
}

function Report({ report }: { report: DeliverabilityReport }) {
  const t = useTranslations("marketing");
  const format = useFormatter();
  const spfIssue = SPF_ISSUES.find((issue) => issue === report.spf.issue);
  const dmarcIssue = DMARC_ISSUES.find((issue) => issue === report.dmarc.issue);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">
        {t("emails.deliverability.checkedAt", {
          domain: report.domain,
          time: format.dateTime(new Date(report.checkedAt), { dateStyle: "medium", timeStyle: "short" }),
        })}
      </p>
      <ul>
        <CheckRow title={t("emails.deliverability.spf")} status={report.spf.status}>
          <p className="text-sm text-muted-foreground">
            {spfIssue ? t(`emails.deliverability.spfIssue.${spfIssue}`) : t("emails.deliverability.spfOk")}
          </p>
          {report.spf.record ? <CopyValue value={report.spf.record} /> : null}
          {report.spf.issue === "missing" ? (
            <>
              <p className="text-sm">{t("emails.deliverability.spfAdd", { host: report.domain })}</p>
              <CopyValue value="v=spf1 include:<provider-spf-domain> ~all" />
            </>
          ) : null}
        </CheckRow>
        <CheckRow title={t("emails.deliverability.dkim")} status={report.dkim.status}>
          <p className="text-sm text-muted-foreground">
            {report.dkim.status === "pass"
              ? t("emails.deliverability.dkimFound", {
                  selectors: report.dkim.found.map((f) => f.selector).join(", "),
                })
              : report.dkim.status === "error"
                ? t("emails.deliverability.dnsError")
                : t("emails.deliverability.dkimMissing", {
                    selectors: report.dkim.checked.join(", "),
                  })}
          </p>
        </CheckRow>
        <CheckRow title={t("emails.deliverability.dmarc")} status={report.dmarc.status}>
          <p className="text-sm text-muted-foreground">
            {dmarcIssue
              ? t(`emails.deliverability.dmarcIssue.${dmarcIssue}`)
              : t("emails.deliverability.dmarcOk", { policy: report.dmarc.policy ?? "" })}
          </p>
          {report.dmarc.record ? <CopyValue value={report.dmarc.record} /> : null}
          {report.dmarc.issue === "missing" ? (
            <>
              <p className="text-sm">{t("emails.deliverability.dmarcAdd", { host: `_dmarc.${report.domain}` })}</p>
              <CopyValue value={`v=DMARC1; p=none; rua=mailto:dmarc@${report.domain}`} />
            </>
          ) : null}
        </CheckRow>
        <CheckRow title={t("emails.deliverability.mx")} status={report.mx.status}>
          <p className="text-sm text-muted-foreground">
            {report.mx.hosts.length > 0
              ? t("emails.deliverability.mxFound", { hosts: report.mx.hosts.slice(0, 3).join(", ") })
              : report.mx.status === "error"
                ? t("emails.deliverability.dnsError")
                : t("emails.deliverability.mxMissing")}
          </p>
        </CheckRow>
      </ul>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">{t("emails.deliverability.providersTitle")}</h3>
        {report.providers.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("emails.deliverability.noProviders")}</p>
        ) : (
          report.providers.map((entry) => (
            <div key={entry.provider} className="flex flex-col gap-2 rounded-xl border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">
                  {PROVIDER_LABELS[entry.provider as keyof typeof PROVIDER_LABELS] ?? entry.provider}
                </span>
                <Badge variant={entry.status === "verified" ? "default" : "outline"}>
                  {t(`emails.deliverability.providerStatus.${entry.status}`)}
                </Badge>
                {entry.detail ? (
                  <span className="text-xs text-muted-foreground">{entry.detail}</span>
                ) : null}
              </div>
              {entry.records.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {entry.records.map((record) => (
                    <li key={record.purpose + record.host} className="flex flex-col gap-1">
                      <span className="flex items-center gap-2 text-xs">
                        {record.ok === true ? (
                          <CircleCheckIcon className="size-4 text-emerald-600" aria-hidden />
                        ) : record.ok === false ? (
                          <CircleXIcon className="size-4 text-destructive" aria-hidden />
                        ) : null}
                        <span className="font-medium">{record.type}</span>
                        <span className="text-muted-foreground">{record.host}</span>
                        <span className="sr-only">
                          {record.ok === true
                            ? t("emails.deliverability.status.pass")
                            : record.ok === false
                              ? t("emails.deliverability.status.fail")
                              : ""}
                        </span>
                      </span>
                      <CopyValue value={record.value} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))
        )}
      </section>

      <section className="rounded-xl bg-muted/50 p-4 text-sm">
        <h3 className="font-semibold">{t("emails.deliverability.bulkTitle")}</h3>
        <ul className="mt-2 list-disc ps-5 text-muted-foreground">
          <li>{t("emails.deliverability.bulkAuth")}</li>
          <li>{t("emails.deliverability.bulkUnsubscribe")}</li>
          <li>{t("emails.deliverability.bulkComplaints")}</li>
        </ul>
      </section>
    </div>
  );
}

/** Deliverability setup checklist: live DNS checks plus provider verification. */
export function EmailsDeliverabilityTab() {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const domains = useQuery(
    orpc.marketing.emails.deliverability.listSenderDomains.queryOptions({ input: {} }),
  );
  const [input, setInput] = useState("");
  const [selector, setSelector] = useState("");
  const [checked, setChecked] = useState<{ domain: string; selectors: string[] } | null>(null);
  const normalized = normalizeSendingDomain(input);
  const selectorValid = !selector.trim() || /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(selector.trim());
  const report = useQuery({
    ...orpc.marketing.emails.deliverability.getReport.queryOptions({
      input: { domain: checked?.domain ?? "", dkimSelectors: checked?.selectors ?? [] },
    }),
    enabled: checked !== null,
    staleTime: 30_000,
    retry: false,
  });

  function run(domain: string) {
    const clean = normalizeSendingDomain(domain);
    if (!clean || !selectorValid) return;
    setInput(clean);
    setChecked({ domain: clean, selectors: selector.trim() ? [selector.trim().toLowerCase()] : [] });
  }

  return (
    <Card className="flex flex-col gap-5 p-5">
      <div>
        <h2 className="text-base font-semibold">{t("emails.deliverability.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("emails.deliverability.description")}</p>
      </div>
      <form
        className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          run(input);
        }}
      >
        <Field>
          <FieldLabel htmlFor="deliverability-domain">{t("emails.deliverability.domain")}</FieldLabel>
          <Input
            id="deliverability-domain"
            placeholder="example.com"
            value={input}
            aria-invalid={input.length > 0 && !normalized}
            onChange={(event) => setInput(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="deliverability-selector">{t("emails.deliverability.selector")}</FieldLabel>
          <Input
            id="deliverability-selector"
            placeholder="s1"
            value={selector}
            aria-invalid={!selectorValid}
            onChange={(event) => setSelector(event.target.value)}
          />
        </Field>
        <Button type="submit" disabled={!normalized || !selectorValid || report.isFetching}>
          <RefreshCwIcon className={report.isFetching ? "size-4 animate-spin motion-reduce:animate-none" : "size-4"} />
          {t("emails.deliverability.check")}
        </Button>
        <FieldDescription className="sm:col-span-3">{t("emails.deliverability.selectorHint")}</FieldDescription>
      </form>
      {domains.data && domains.data.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("emails.deliverability.yourDomains")}</span>
          {domains.data.slice(0, 8).map((entry) => (
            <Button key={entry.domain} size="sm" variant="outline" onClick={() => run(entry.domain)}>
              {entry.domain}
            </Button>
          ))}
        </div>
      ) : null}
      {checked === null ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          {t("emails.deliverability.prompt")}
        </p>
      ) : report.isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : report.isError ? (
        <ErrorNote message={readableError(report.error)} />
      ) : report.data ? (
        <Report report={report.data} />
      ) : null}
    </Card>
  );
}
