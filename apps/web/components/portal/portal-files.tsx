"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Card } from "@systemcraft/design-system/components";
import { DownloadIcon, FileIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { orpc } from "@/lib/orpc/client";
import { formatFileSize } from "@/lib/sites/portal-ui";

export function PortalFiles() {
  const t = useTranslations("sites");
  const locale = useLocale();
  const { data } = useSuspenseQuery(orpc.portal.clientFiles.queryOptions());
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-2xl tracking-[-0.03em]">
        {t("portal.visitor.filesTitle")}
      </h1>
      <Card className="py-0">
        {data.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-16 text-center">
            <FileIcon
              className="size-6 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-sm font-medium">
              {t("portal.visitor.noFilesTitle")}
            </p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {t("portal.visitor.noFilesShared")}
            </p>
          </div>
        ) : (
          <ul className="divide-y px-5">
            {data.map((file) => (
              <li
                key={file.id}
                className="flex items-center justify-between gap-4 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatFileSize(file.size)} ·{" "}
                    {date.format(new Date(file.createdAt))}
                  </p>
                </div>
                <a
                  className="inline-flex shrink-0 items-center gap-1 rounded-sm text-brand outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  href={file.downloadUrl}
                  download={file.name}
                  aria-label={t("portal.visitor.downloadNamed", {
                    name: file.name,
                  })}
                >
                  <DownloadIcon className="size-4" aria-hidden="true" />
                  {t("portal.download")}
                </a>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
