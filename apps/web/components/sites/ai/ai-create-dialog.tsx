"use client";

import { safe } from "@orpc/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import type { SiteKind } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { defaultDocument } from "../defaults";
import { AiGenerateFlow } from "./ai-generate-flow";
import { documentWithSection, supportsAiCreate } from "./ai-create-logic";
import { useSiteAiEnabled } from "./ai-extensions";

/**
 * "Build with AI" when creating a funnel or website: describe it, preview the
 * generated section, then create the object with the section on its first page.
 * Renders nothing for other kinds or when the `siteAi` flag is off.
 */
export function AiCreateDialog({
  kind,
  name,
  folderId,
  open,
  onOpenChange,
  onCreated,
}: {
  kind: SiteKind;
  name: string;
  folderId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (id: string) => void;
}) {
  const t = useTranslations("sites");
  const enabled = useSiteAiEnabled();
  const queryClient = useQueryClient();

  const create = useMutation({
    mutationFn: async (
      section: Parameters<typeof documentWithSection>[1],
    ): Promise<string> => {
      const document = documentWithSection(
        defaultDocument(kind, { name }),
        section,
      );
      if (!document) throw new Error(t("list.createFailed"));
      const [error, created] = await safe(
        client.sites.create({ name, folderId, document }),
      );
      if (error) throw error;
      return created.id;
    },
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
      onOpenChange(false);
      onCreated(id);
    },
  });

  if (!enabled || !supportsAiCreate(kind)) return null;

  const handleOpenChange = (next: boolean) => {
    if (!next) create.reset();
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("ai.create.title")}</DialogTitle>
          <DialogDescription>
            {t("ai.create.description", { name })}
          </DialogDescription>
        </DialogHeader>
        <AiGenerateFlow
          intro={t("ai.create.intro")}
          getContext={() => ({ siteName: name, siteKind: kind })}
          acceptLabel={
            create.isPending ? t("common.creating") : t("ai.create.accept")
          }
          accepting={create.isPending}
          onAccept={(section) => create.mutate(section)}
          onDiscard={() => handleOpenChange(false)}
          discardLabel={t("common.cancel")}
        />
        {create.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {create.error.message || t("list.createFailed")}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
