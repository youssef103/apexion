"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Button,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import type { SiteKind } from "@systemcraft/shared";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { orpc } from "@/lib/orpc/client";
import { EmptyState, SectionCard } from "./sites-ui";

const PAGE_SIZE = 25;

export function SiteSubmissions(
  scope: { kind: SiteKind } | { objectId: string },
) {
  const t = useTranslations("sites");
  const format = useFormatter();
  const [page, setPage] = useState(1);
  const { data, isPending, error } = useQuery(
    orpc.sites.listSubmissions.queryOptions({
      input: { ...scope, page, pageSize: PAGE_SIZE, search: "" },
    }),
  );

  return (
    <SectionCard
      title={t("submissions.title")}
      description={t("submissions.description")}
    >
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error.message}
        </p>
      ) : isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : data?.items.length ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("submissions.submitted")}</TableHead>
              <TableHead>{t("submissions.answers")}</TableHead>
              <TableHead>{t("submissions.result")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  {format.dateTime(new Date(item.createdAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </TableCell>
                <TableCell className="max-w-lg break-words whitespace-normal">
                  {Object.values(item.data)
                    .filter((value) => value !== null)
                    .map(String)
                    .join(" · ") || "—"}
                </TableCell>
                <TableCell>
                  {item.score ?? "—"}
                  {item.resultLabel ? ` · ${item.resultLabel}` : ""}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <EmptyState title={t("submissions.empty")} />
      )}
      {page > 1 || (data?.total ?? 0) > PAGE_SIZE ? (
        <div className="mt-4 flex justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 1}
            onClick={() => setPage((current) => current - 1)}
          >
            {t("common.previous")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page * PAGE_SIZE >= (data?.total ?? 0)}
            onClick={() => setPage((current) => current + 1)}
          >
            {t("common.next")}
          </Button>
        </div>
      ) : null}
    </SectionCard>
  );
}
