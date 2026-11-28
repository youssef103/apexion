"use client";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueries,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import {
  BarChart3Icon,
  CopyIcon,
  EllipsisIcon,
  LayoutGridIcon,
  LinkIcon,
  ListIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { QR_TYPE_LABELS, type SiteDocument } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { sitesObjectRoute } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { QrCodeImage, qrPayload } from "./qr-preview";
import { QrCreateButton } from "./qr-wizard";

type QrDocument = Extract<SiteDocument, { kind: "qrCodes" }>;

function ActionButtons({ id, onCopied }: { id: string; onCopied: () => void }) {
  const t = useTranslations("sites");
  const router = useRouter();
  const path = sitesObjectRoute("qr-codes", id);
  const copy = () => {
    void navigator.clipboard.writeText(
      `${window.location.origin}/s/${id}/qrCodes`,
    );
    onCopied();
  };
  return (
    <div className="flex items-center gap-1">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={t("qr.edit")}
        onClick={() => router.push(path)}
      >
        <PencilIcon className="size-4" />
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={t("common.copyLink")}
        onClick={copy}
      >
        <LinkIcon className="size-4" />
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={t("common.analytics")}
        onClick={() => router.push(path)}
      >
        <BarChart3Icon className="size-4" />
      </Button>
    </div>
  );
}

function QrThumbnail({ document }: { document: QrDocument | null }) {
  if (!document) return <div className="size-10 rounded border bg-muted" />;
  return (
    <div className="size-10 overflow-hidden rounded border bg-white p-0.5">
      <QrCodeImage
        value={qrPayload(document)}
        design={document.design}
        size={36}
        decorative
      />
    </div>
  );
}

export function QrList() {
  const t = useTranslations("sites");
  const [view, setView] = useState<"list" | "grid">("list");
  const [search, setSearch] = useState("");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const router = useRouter();

  const list = useSuspenseQuery(
    orpc.sites.list.queryOptions({
      input: {
        kind: "qrCodes",
        folderId,
        view: "list",
        search,
        sort: "dateUpdated",
        direction: "desc",
        page: 1,
        pageSize: 50,
      },
    }),
  );
  const documents = useQueries({
    queries: (list.data.items ?? []).map((item) => ({
      ...orpc.sites.get.queryOptions({ input: { id: item.id } }),
      enabled: view === "grid",
    })),
  });
  const docById = new Map<string, QrDocument>();
  documents.forEach((query, index) => {
    const item = list.data.items?.[index];
    const doc = query.data?.document;
    if (item && doc?.kind === "qrCodes") docById.set(item.id, doc);
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
  const duplicate = useMutation({
    mutationFn: async (id: string) => {
      const [err, result] = await safe(client.sites.duplicate({ id }));
      if (err) throw err;
      return result;
    },
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const [err, result] = await safe(client.sites.remove({ id }));
      if (err) throw err;
      return result;
    },
    onSuccess: invalidate,
  });

  return (
    <Card className="py-0">
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <Select
          value={folderId ?? "all"}
          onValueChange={(value) => setFolderId(value === "all" ? null : value)}
        >
          <SelectTrigger className="w-40" aria-label={t("common.folder")}>
            <SelectValue placeholder={t("common.allFolders")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("common.allFolders")}</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex gap-1 rounded-md bg-muted p-1">
          <button
            type="button"
            aria-label={t("qr.gridView")}
            aria-pressed={view === "grid"}
            onClick={() => setView("grid")}
            className={cn(
              "rounded p-1.5",
              view === "grid"
                ? "bg-background shadow-sm"
                : "text-muted-foreground",
            )}
          >
            <LayoutGridIcon className="size-4" />
          </button>
          <button
            type="button"
            aria-label={t("qr.listView")}
            aria-pressed={view === "list"}
            onClick={() => setView("list")}
            className={cn(
              "rounded p-1.5",
              view === "list"
                ? "bg-background shadow-sm"
                : "text-muted-foreground",
            )}
          >
            <ListIcon className="size-4" />
          </button>
        </div>
        <Button variant="outline" disabled title={t("qr.filterSoon")}>
          {t("common.filter")}
        </Button>
        <div className="relative ml-auto w-full sm:w-64">
          <Input
            aria-label={t("qr.search")}
            placeholder={t("qr.search")}
            className="pl-3"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>

      <div className="p-3">
        {(list.data.items ?? []).length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-16 text-center">
            <p className="text-sm font-medium">{t("qr.emptyTitle")}</p>
            <p className="text-sm text-muted-foreground">{t("qr.emptyDesc")}</p>
            <QrCreateButton />
          </div>
        ) : view === "list" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("common.name")}</TableHead>
                <TableHead>{t("common.type")}</TableHead>
                <TableHead>{t("common.status")}</TableHead>
                <TableHead>{t("common.updated")}</TableHead>
                <TableHead className="w-40" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <button
                      type="button"
                      className="flex items-center gap-3 text-left font-medium hover:underline"
                      onClick={() =>
                        router.push(sitesObjectRoute("qr-codes", item.id))
                      }
                    >
                      <QrThumbnail document={docById.get(item.id) ?? null} />
                      {item.name}
                    </button>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">
                      <LinkIcon className="size-3" />
                      {QR_TYPE_LABELS[docById.get(item.id)?.type ?? "url"]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {item.status}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {new Date(item.updatedAt).toLocaleDateString()}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <ActionButtons
                        id={item.id}
                        onCopied={() => setCopiedId(item.id)}
                      />
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t("common.moreActions", {
                                name: item.name,
                              })}
                            />
                          }
                        >
                          <EllipsisIcon className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onSelect={() => duplicate.mutate(item.id)}
                          >
                            <CopyIcon className="size-4" /> {t("common.clone")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => remove.mutate(item.id)}
                          >
                            <Trash2Icon className="size-4" />{" "}
                            {t("common.delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {list.data.items.map((item) => {
              const doc = docById.get(item.id) ?? null;
              return (
                <div
                  key={item.id}
                  className="group relative overflow-hidden rounded-xl border bg-card p-3 transition-shadow hover:shadow-md"
                >
                  <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/70 opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        aria-label={t("qr.edit")}
                        onClick={() =>
                          router.push(sitesObjectRoute("qr-codes", item.id))
                        }
                        className="flex size-11 items-center justify-center rounded-full border border-blue-200 bg-white text-blue-600"
                      >
                        <PencilIcon className="size-5" />
                      </button>
                      <button
                        type="button"
                        aria-label={t("common.copyLink")}
                        onClick={() => {
                          void navigator.clipboard.writeText(
                            `${window.location.origin}/s/${item.id}/qrCodes`,
                          );
                          setCopiedId(item.id);
                        }}
                        className="flex size-11 items-center justify-center rounded-full border border-blue-200 bg-white text-blue-600"
                      >
                        <LinkIcon className="size-5" />
                      </button>
                      <button
                        type="button"
                        aria-label={t("common.analytics")}
                        onClick={() =>
                          router.push(sitesObjectRoute("qr-codes", item.id))
                        }
                        className="flex size-11 items-center justify-center rounded-full border border-blue-200 bg-white text-blue-600"
                      >
                        <BarChart3Icon className="size-5" />
                      </button>
                    </div>
                    <span className="text-xs font-medium text-blue-600">
                      {copiedId === item.id
                        ? t("common.linkCopied")
                        : t("qr.hoverActions")}
                    </span>
                  </div>
                  <div className="flex justify-end">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="outline"
                            size="icon-sm"
                            aria-label={t("common.moreActions", {
                              name: item.name,
                            })}
                            className="relative z-20"
                          />
                        }
                      >
                        <EllipsisIcon className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => duplicate.mutate(item.id)}
                        >
                          <CopyIcon className="size-4" /> Clone
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => remove.mutate(item.id)}
                        >
                          <Trash2Icon className="size-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      router.push(sitesObjectRoute("qr-codes", item.id))
                    }
                    className="mt-1 flex w-full flex-col items-start gap-2 text-left"
                  >
                    {doc ? (
                      <QrCodeImage
                        value={qrPayload(doc) || item.name}
                        design={doc.design}
                        size={110}
                        decorative
                      />
                    ) : (
                      <div className="size-28 rounded border bg-muted" />
                    )}
                    <span className="w-full truncate text-sm font-medium">
                      {item.name}
                    </span>
                    <Badge variant="secondary">
                      <LinkIcon className="size-3" />{" "}
                      {QR_TYPE_LABELS[doc?.type ?? "url"]}
                    </Badge>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
