"use client";

import { useMutation } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Field,
  FieldLabel,
  Textarea,
} from "@systemcraft/design-system/components";
import type { BulkImportSocialPostsResult } from "@systemcraft/shared";
import { CheckCircle2Icon, DownloadIcon, UploadIcon, XCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { client } from "@/lib/orpc/client";
import { ErrorNote, unwrap, useReadableError, useRefreshSocial } from "./social-shared";

const TEMPLATE_CSV =
  "content,scheduled_at,platform,account,media_urls,category\n" +
  '"Our spring sale starts today!",2026-12-24T09:00:00+01:00,facebook,,,\n' +
  '"New blog post is live",2026-12-25T12:30:00+01:00,linkedin,SystemCraft HQ,,Blog\n';

export function SocialBulkScreen() {
  const t = useTranslations("marketing");
  const ts = useTranslations("marketing.socialPlanner");
  const readableError = useReadableError();
  const refresh = useRefreshSocial();
  const fileRef = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState("");
  const [result, setResult] = useState<BulkImportSocialPostsResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useMutation({
    mutationFn: (dryRun: boolean) =>
      unwrap(client.marketing.socialPlanner.posts.bulkImport({ csv, dryRun })),
  });

  async function validate() {
    setError(null);
    try {
      setResult(await run.mutateAsync(true));
    } catch (err) {
      setResult(null);
      setError(readableError(err));
    }
  }

  async function importNow() {
    setError(null);
    try {
      const done = await run.mutateAsync(false);
      setResult(done);
      await refresh();
      toast.success(ts("bulk.imported", { count: done.created }));
    } catch (err) {
      setError(readableError(err));
    }
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([TEMPLATE_CSV], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "social-posts-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const failed = result?.rows.filter((row) => !row.ok).length ?? 0;
  const okRows = (result?.rows.length ?? 0) - failed;

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-3xl text-sm text-muted-foreground">{ts("bulk.intro")}</p>
      {error ? <ErrorNote message={error} /> : null}
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            aria-label={ts("bulk.chooseFile")}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (file.size > 1_000_000) {
                setError(ts("bulk.tooLarge"));
                return;
              }
              setCsv(await file.text());
              setResult(null);
              event.target.value = "";
            }}
          />
          <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
            <UploadIcon className="size-4" /> {ts("bulk.chooseFile")}
          </Button>
          <Button size="sm" variant="ghost" onClick={downloadTemplate}>
            <DownloadIcon className="size-4" /> {ts("bulk.downloadTemplate")}
          </Button>
        </div>
        <Field>
          <FieldLabel>{ts("bulk.csv")}</FieldLabel>
          <Textarea
            rows={8}
            className="font-mono text-xs"
            value={csv}
            placeholder={TEMPLATE_CSV}
            onChange={(event) => {
              setCsv(event.target.value);
              setResult(null);
            }}
          />
          <p className="text-xs text-muted-foreground">{ts("bulk.columns")}</p>
        </Field>
        <div className="flex gap-2">
          <Button
            variant="outline"
            disabled={!csv.trim() || run.isPending}
            onClick={() => void validate()}
          >
            {ts("bulk.validate")}
          </Button>
          <Button
            disabled={!result || !result.dryRun || okRows === 0 || run.isPending}
            onClick={() => void importNow()}
          >
            {ts("bulk.import", { count: okRows })}
          </Button>
        </div>
      </Card>

      {result ? (
        <section className="flex flex-col gap-2" aria-label={ts("bulk.results")}>
          <p className="text-sm" role="status">
            {result.dryRun
              ? ts("bulk.summaryDry", { ok: okRows, failed })
              : ts("bulk.summaryDone", { count: result.created })}
          </p>
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="border-b bg-muted/30 text-start text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-start">{ts("bulk.row")}</th>
                  <th className="px-3 py-2 text-start">{t("common.status")}</th>
                  <th className="px-3 py-2 text-start">{ts("bulk.platform")}</th>
                  <th className="px-3 py-2 text-start">{ts("bulk.when")}</th>
                  <th className="px-3 py-2 text-start">{t("common.content")}</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.row} className="border-b last:border-b-0 align-top">
                    <td className="px-3 py-2 tabular-nums">{row.row}</td>
                    <td className="px-3 py-2">
                      {row.ok ? (
                        <Badge variant="default">
                          <CheckCircle2Icon className="size-3" aria-hidden /> {ts("bulk.valid")}
                        </Badge>
                      ) : (
                        <div className="flex flex-col gap-1">
                          <Badge variant="destructive">
                            <XCircleIcon className="size-3" aria-hidden /> {ts("bulk.invalid")}
                          </Badge>
                          <span className="text-xs text-destructive">{row.error}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">{row.preview?.platform ?? "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{row.preview?.scheduledAt ?? "—"}</td>
                    <td className="max-w-xs truncate px-3 py-2">{row.preview?.content ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
