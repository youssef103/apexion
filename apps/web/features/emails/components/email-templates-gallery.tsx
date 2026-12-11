"use client";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";
import {
  decodeEmailTemplateDocument,
  type EmailTemplateDocument,
  type MarketingEmailTemplate,
} from "@systemcraft/shared";
import { FileTextIcon, LayoutTemplateIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { TemplateLibrary } from "@/components/ui/templates/template-library";
import {
  buildEmailPreset,
  EMAIL_PRESET_IDS,
  type EmailPresetId,
} from "./email-presets";

export type AppliedTemplate = {
  document: EmailTemplateDocument;
  /** Suggested subject; the screen only uses it when the subject is empty. */
  subject?: string;
};

export function EmailTemplatesGallery({
  open,
  onOpenChange,
  workspaceTemplates,
  hasContent,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceTemplates: readonly MarketingEmailTemplate[];
  /** True when applying would replace existing blocks. */
  hasContent: boolean;
  onApply: (applied: AppliedTemplate) => void;
}) {
  const t = useTranslations("marketing");
  const tLibrary = useTranslations("common.templateLibrary");

  function applyPreset(id: EmailPresetId) {
    onApply({
      document: buildEmailPreset(id, (key) =>
        t(`emails.builder.presets.${id}.${key}`),
      ),
      subject: t(`emails.builder.presets.${id}.subject`),
    });
    onOpenChange(false);
  }

  function applyWorkspaceTemplate(template: MarketingEmailTemplate) {
    const document = decodeEmailTemplateDocument(template.html);
    if (!document) return;
    onApply({ document, subject: template.subject });
    onOpenChange(false);
  }

  // Templates written before the block editor (or imported HTML) have no block
  // document, so they cannot be loaded into the designer.
  const usable = workspaceTemplates.filter((template) =>
    Boolean(decodeEmailTemplateDocument(template.html)),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("emails.builder.galleryTitle")}</DialogTitle>
          <DialogDescription>
            {hasContent
              ? t("emails.builder.galleryReplaceWarning")
              : t("emails.builder.galleryDescription")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[60vh] flex-col gap-5 overflow-y-auto">
          <section aria-labelledby="email-library-heading">
            <h3 id="email-library-heading" className="mb-2 text-sm font-medium">
              {tLibrary("heading")}
            </h3>
            <TemplateLibrary
              area="email"
              onPick={(result) => {
                if (result.area !== "email") return;
                onApply({
                  document: result.template.document,
                  subject: result.template.subject,
                });
                onOpenChange(false);
              }}
            />
          </section>
          <section aria-labelledby="email-presets-heading">
            <h3 id="email-presets-heading" className="mb-2 text-sm font-medium">
              {t("emails.builder.presetsHeading")}
            </h3>
            <ul className="grid gap-2 sm:grid-cols-2">
              {EMAIL_PRESET_IDS.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => applyPreset(id)}
                    className="flex h-full w-full items-start gap-3 rounded-xl border bg-card p-3 text-start transition-colors duration-150 outline-none hover:border-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
                  >
                    <LayoutTemplateIcon
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">
                        {t(`emails.builder.presets.${id}.name`)}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {t(`emails.builder.presets.${id}.description`)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="email-saved-templates-heading">
            <h3
              id="email-saved-templates-heading"
              className="mb-2 text-sm font-medium"
            >
              {t("emails.builder.savedTemplatesHeading")}
            </h3>
            {usable.length === 0 ? (
              <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
                {t("emails.builder.noSavedTemplates")}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {usable.map((template) => (
                  <li key={template.id}>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full justify-start"
                      onClick={() => applyWorkspaceTemplate(template)}
                    >
                      <FileTextIcon className="size-4" />
                      <span className="truncate">{template.name}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {workspaceTemplates.length > usable.length ? (
              <p className="mt-2 text-xs text-muted-foreground">
                {t("emails.builder.legacyTemplatesNote")}
              </p>
            ) : null}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
