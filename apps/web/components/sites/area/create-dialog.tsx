"use client";

import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import type { SiteDocument, SiteKind } from "@systemcraft/shared";
import { TemplateLibrary } from "@/components/ui/templates/template-library";
import { client, orpc } from "@/lib/orpc/client";
import { sitesObjectRoute } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { defaultDocument } from "../defaults";
import {
  documentFromPageTemplate,
  supportsPageTemplates,
} from "../templates/create-document";
import type { PickedTemplate } from "../templates/template-picker";
import { supportsAiCreate } from "../ai/ai-create-logic";
import { sitesPressClass, useSiteAreaSingular } from "../sites-ui";
import {
  areaFor,
  type CreateSource,
  type SitesAreaExtensions,
} from "./area-meta";
import { canChangeCreateDialogOpen } from "./create-dialog-logic";

const WIZARD_KINDS: readonly SiteKind[] = ["webinars", "qrCodes", "stores"];
const SOURCE_KINDS: readonly SiteKind[] = ["funnels", "websites", "stores"];

// Loaded on demand, like the picker below. It renders nothing without the siteAi flag.
const AiCreateDialog = dynamic(
  () => import("../ai/ai-create-dialog").then((mod) => mod.AiCreateDialog),
  { ssr: false },
);

// The picker (built-in data, saved-template queries) loads only when chosen.
const TemplatePicker = dynamic(
  () =>
    import("../templates/template-picker").then((mod) => mod.TemplatePicker),
  { ssr: false },
);

/**
 * Name-and-create dialog. Funnels, websites and stores also show a "start
 * from" row. "From templates" is built in for funnels and websites (the kinds
 * that use the page builder); "Build with AI" opens `AiCreateDialog` for the
 * kinds it supports when the workspace has the `siteAi` feature.
 */
export function CreateDialog({
  kind,
  open,
  onOpenChange,
  folderId = null,
  onCreateFrom,
}: {
  kind: SiteKind;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** New items land in the folder currently being browsed. */
  folderId?: string | null;
  onCreateFrom?: SitesAreaExtensions["onCreateFrom"];
}) {
  const t = useTranslations("sites");
  const areaSingular = useSiteAreaSingular(kind);
  const nameId = useId();
  const sourceLabelId = useId();
  const [name, setName] = useState("");
  const [source, setSource] = useState<CreateSource>("blank");
  const [error, setError] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const { data: features } = useQuery(orpc.features.get.queryOptions());
  const aiAvailable = features?.siteAi === true && supportsAiCreate(kind);
  const [picked, setPicked] = useState<PickedTemplate | null>(null);
  const tLibrary = useTranslations("common.templateLibrary");
  // A ready-made template from the library (JSON read at runtime).
  const [ready, setReady] = useState<{
    name: string;
    document: SiteDocument;
  } | null>(null);
  const queryClient = useQueryClient();
  const router = useRouter();
  const area = areaFor(kind);

  const create = useMutation({
    mutationFn: async (): Promise<string> => {
      if (source === "ai" && onCreateFrom) {
        const id = await onCreateFrom(source, { kind, name, folderId });
        if (id) return id;
      }
      const fromTemplate =
        source === "templates" && picked
          ? documentFromPageTemplate(kind, picked.resolve(), { name })
          : null;
      const [err, created] = await safe(
        client.sites.create({
          name,
          folderId,
          document: ready?.document ?? fromTemplate ?? defaultDocument(kind),
        }),
      );
      if (err) throw err;
      return created.id;
    },
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
      handleOpenChange(false);
      router.push(sitesObjectRoute(area.slug, id));
    },
    onError: (err: Error) => setError(err.message || t("list.createFailed")),
  });

  const handleOpenChange = (next: boolean) => {
    if (!canChangeCreateDialogOpen(create.isPending, next)) return;
    if (!next) {
      setName("");
      setSource("blank");
      setPicked(null);
      setReady(null);
      setError(null);
    }
    onOpenChange(next);
  };

  const isWizard = WIZARD_KINDS.includes(kind);
  const options: { value: CreateSource; label: string; disabled: boolean }[] = [
    { value: "blank", label: t("create.fromBlank"), disabled: false },
    {
      value: "ai",
      label: t("create.buildWithAi"),
      disabled: !aiAvailable && !onCreateFrom,
    },
    {
      value: "templates",
      label: t("create.fromTemplates"),
      disabled: !supportsPageTemplates(kind),
    },
  ];
  const templatesChosen = source === "templates";
  const missingTemplate = templatesChosen && !picked;

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className={cn(templatesChosen && "sm:max-w-2xl")}>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim() || create.isPending) return;
              if (source === "ai" && aiAvailable) setAiOpen(true);
              else create.mutate();
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {t("create.newItem", { name: areaSingular })}
              </DialogTitle>
              <DialogDescription>
                {isWizard
                  ? t("create.wizardDescription")
                  : t("create.blankDescription")}
              </DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor={nameId}>{t("common.name")}</FieldLabel>
              <Input
                id={nameId}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("create.namePlaceholder", {
                  name: areaSingular,
                })}
                maxLength={200}
                autoFocus
              />
            </Field>
            {(["funnels", "websites", "forms", "stores"] as const).includes(
              kind as "funnels",
            ) ? (
              <details className="rounded-lg border px-3 py-2">
                <summary className="cursor-pointer text-sm font-medium">
                  {ready
                    ? `${tLibrary("start")}: ${ready.name}`
                    : tLibrary("start")}
                </summary>
                <div className="mt-3 max-h-[40vh] overflow-y-auto pe-1">
                  <TemplateLibrary
                    area="sites"
                    kind={kind}
                    onPick={(result) => {
                      if (result.area !== "sites") return;
                      setReady({
                        name: result.template.name,
                        document: result.template.document,
                      });
                      setName((current) => current || result.template.name);
                    }}
                  />
                </div>
              </details>
            ) : null}
            {SOURCE_KINDS.includes(kind) ? (
              <div
                className="flex flex-col gap-2"
                role="group"
                aria-labelledby={sourceLabelId}
              >
                <p id={sourceLabelId} className="text-sm font-medium">
                  {t("create.startFrom")}
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {options.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      disabled={option.disabled}
                      onClick={() => setSource(option.value)}
                      aria-pressed={source === option.value}
                      className={cn(
                        sitesPressClass,
                        "rounded-lg border px-3 py-2 text-start text-sm",
                        source === option.value
                          ? "border-primary bg-muted"
                          : "hover:bg-muted",
                        option.disabled && "cursor-not-allowed opacity-50",
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {!supportsPageTemplates(kind) ? (
                  <p className="text-xs text-muted-foreground">
                    {t("templates.create.unsupported")}
                  </p>
                ) : null}
                {!aiAvailable && !onCreateFrom ? (
                  <p className="text-xs text-muted-foreground">
                    {t("templates.create.aiUnavailable")}
                  </p>
                ) : null}
              </div>
            ) : null}
            {templatesChosen ? (
              <div className="flex flex-col gap-2">
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  {picked
                    ? t("templates.create.chosen", { name: picked.name })
                    : t("templates.create.choose")}
                </p>
                <div className="max-h-[50vh] overflow-y-auto pe-1">
                  <TemplatePicker onPick={setPicked} />
                </div>
              </div>
            ) : null}
            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                disabled={create.isPending}
                onClick={() => handleOpenChange(false)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={!name.trim() || create.isPending || missingTemplate}
              >
                {create.isPending ? t("common.creating") : t("common.create")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {aiAvailable && aiOpen ? (
        <AiCreateDialog
          kind={kind}
          name={name.trim()}
          folderId={folderId}
          open={aiOpen}
          onOpenChange={setAiOpen}
          onCreated={(id) => {
            handleOpenChange(false);
            router.push(sitesObjectRoute(area.slug, id));
          }}
        />
      ) : null}
    </>
  );
}
