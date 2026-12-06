"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  sitePages,
  type SiteObjectSummary,
  type SitePage,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { supportsPageTemplates } from "./create-document";
import {
  SaveTemplateDialog,
  type SaveTemplateSource,
} from "./save-template-dialog";
import { pagePayloadFromPage } from "./template-logic";

function MessageDialog({
  title,
  message,
  onClose,
  children,
}: {
  title: string;
  message?: string;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  const t = useTranslations("sites");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {message ? <DialogDescription>{message}</DialogDescription> : null}
        </DialogHeader>
        {children}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The list row's "Upload to templates" action: saves one page (a funnel step
 * or website page) of an existing object as a page template.
 */
export function SaveObjectAsTemplate({
  item,
  onClose,
}: {
  item: SiteObjectSummary;
  onClose: () => void;
}) {
  const t = useTranslations("sites");
  const supported = supportsPageTemplates(item.kind);
  const detail = useQuery({
    ...orpc.sites.get.queryOptions({ input: { id: item.id } }),
    enabled: supported,
  });
  const [pageId, setPageId] = useState<string | null>(null);
  const pages: SitePage[] = useMemo(
    () => (detail.data ? sitePages(detail.data.document) : []),
    [detail.data],
  );
  const chosen =
    pages.length === 1
      ? pages[0]!
      : (pages.find((page) => page.id === pageId) ?? null);
  const source: SaveTemplateSource | null = useMemo(() => {
    if (!chosen) return null;
    const { payload, report } = pagePayloadFromPage(chosen);
    return { kind: "page", payload, report };
  }, [chosen]);

  if (!supported) {
    return (
      <MessageDialog
        title={t("templates.object.title")}
        message={t("templates.object.unsupported")}
        onClose={onClose}
      />
    );
  }
  if (detail.isPending) {
    return (
      <MessageDialog
        title={t("templates.object.title")}
        message={t("templates.loading")}
        onClose={onClose}
      />
    );
  }
  if (detail.isError) {
    return (
      <MessageDialog
        title={t("templates.object.title")}
        message={t("templates.error.generic")}
        onClose={onClose}
      >
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => void detail.refetch()}
        >
          {t("common.tryAgain")}
        </Button>
      </MessageDialog>
    );
  }
  if (pages.length === 0) {
    return (
      <MessageDialog
        title={t("templates.object.title")}
        message={t("templates.object.noPages")}
        onClose={onClose}
      />
    );
  }
  if (!source || !chosen) {
    return (
      <MessageDialog
        title={t("templates.object.choosePage")}
        message={t("templates.object.choosePageHint")}
        onClose={onClose}
      >
        <ul className="flex flex-col gap-1">
          {pages.map((page) => (
            <li key={page.id}>
              <Button
                type="button"
                variant="outline"
                className="w-full justify-start"
                onClick={() => setPageId(page.id)}
              >
                {page.name}
              </Button>
            </li>
          ))}
        </ul>
      </MessageDialog>
    );
  }
  return (
    <SaveTemplateDialog
      open
      onOpenChange={(open) => !open && onClose()}
      source={source}
      defaultName={
        pages.length === 1 ? item.name : `${item.name} - ${chosen.name}`
      }
      siteKind={item.kind}
      onSaved={() => toast.success(t("templates.save.saved"))}
    />
  );
}
