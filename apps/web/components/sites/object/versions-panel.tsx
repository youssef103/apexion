"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import { useFormatter, useTranslations } from "next-intl";
import { orpc } from "@/lib/orpc/client";
import { groupSnapshots } from "./save-state";

export function VersionsPanel({
  objectId,
  publishedVersion,
}: {
  objectId: string;
  publishedVersion: number | null;
}) {
  const t = useTranslations("sites");
  const format = useFormatter();
  const { data, isPending, error, refetch } = useQuery(
    orpc.sites.versions.queryOptions({ input: { id: objectId } }),
  );
  const groups = data ? groupSnapshots(data) : [];
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">{t("versions.title")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("versions.description")}</p>
      {error ? (
        <div className="mt-3 flex flex-wrap items-center gap-3" role="alert">
          <p className="text-sm text-destructive">{error.message}</p>
          <Button size="sm" variant="outline" onClick={() => void refetch()}>
            {t("common.tryAgain")}
          </Button>
        </div>
      ) : isPending ? (
        <div className="mt-4 space-y-2" aria-busy="true">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      ) : groups.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{t("versions.empty")}</p>
      ) : (
        <Table className="mt-4">
          <TableHeader>
            <TableRow>
              <TableHead>{t("versions.version")}</TableHead>
              <TableHead>{t("versions.published")}</TableHead>
              <TableHead>{t("versions.address")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.map((group) => (
              <TableRow key={group.version}>
                <TableCell className="align-top whitespace-nowrap">
                  <span className="tabular-nums">v{group.version}</span>{" "}
                  {group.version === publishedVersion ? (
                    <Badge>{t("versions.live")}</Badge>
                  ) : null}
                </TableCell>
                <TableCell className="align-top whitespace-nowrap" suppressHydrationWarning>
                  {format.dateTime(new Date(group.createdAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </TableCell>
                <TableCell>
                  <ul className="flex flex-col gap-1">
                    {group.paths.map((path) => (
                      <li key={path} className="flex items-center gap-2" dir="ltr">
                        <a
                          href={path}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="max-w-xs truncate text-muted-foreground underline-offset-4 hover:underline"
                        >
                          {path}
                        </a>
                      </li>
                    ))}
                  </ul>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
