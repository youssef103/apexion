"use client";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@systemcraft/design-system/components";
import { MarketingEmailProvider } from "@systemcraft/shared";
import {
  decodeEmailTemplateDocument,
  renderEmailTemplateBlocks,
} from "@systemcraft/shared";
import { FileTextIcon, LayoutTemplateIcon } from "lucide-react";
import { MergeInput } from "@/components/ui/merge-fields";
import { EmailBlockEditor } from "./email-block-editor";
import {
  AutosaveConflictBanner,
  AutosaveStatus,
  EmailVersionHistoryDialog,
  VersionHistoryButton,
} from "./email-autosave-ui";
import { EmailPreview } from "./email-preview";
import { cn } from "@/lib/utils";
import { ProviderLabel, snapshotTemplate, ErrorNote } from "./emails-shared";
import { SearchInput } from "./emails-search-input";
import type { useEmailsScreen } from "./use-emails-screen";

export function EmailsDialogsB({
  ctx,
}: {
  ctx: ReturnType<typeof useEmailsScreen>;
}) {
  const {
    t,
    error,
    providerDialogOpen,
    setProviderDialogOpen,
    providerChoice,
    setProviderChoice,
    providerKey,
    setProviderKey,
    templateEditor,
    setTemplateEditor,
    templateFields,
    setTemplateFields,
    templateDoc,
    setTemplateDoc,
    setTemplateSnapshot,
    discardOpen,
    setDiscardOpen,
    convertOpen,
    setConvertOpen,
    fromCampaignOpen,
    setFromCampaignOpen,
    importOpen,
    setImportOpen,
    importHtml,
    setImportHtml,
    libraryOpen,
    setLibraryOpen,
    libraryCategory,
    setLibraryCategory,
    librarySearch,
    setLibrarySearch,
    connectProvider,
    createTemplate,
    updateTemplate,
    templates,
    startCampaign,
    sendTestEmail,
    requestCloseTemplate,
    saveTemplate,
    templateAutosave,
    loadTemplateRecord,
    historyOpen,
    setHistoryOpen,
  } = ctx;
  const existingTemplate =
    templateEditor && templateEditor !== "new" ? templateEditor : null;
  return (
    <>
      <Dialog
        open={templateEditor !== null}
        onOpenChange={(open) => !open && requestCloseTemplate()}
      >
        <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl">
          <DialogHeader className="border-b px-4 py-3 pe-12">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <DialogTitle>
                {templateEditor === "new"
                  ? t("emails.newTemplate")
                  : t("emails.editTemplate")}
              </DialogTitle>
              {existingTemplate ? (
                <div className="flex items-center gap-3">
                  <AutosaveStatus
                    state={templateAutosave.state}
                    savedAt={templateAutosave.savedAt}
                  />
                  <VersionHistoryButton
                    onClick={() => setHistoryOpen("template")}
                  />
                </div>
              ) : null}
            </div>
            <DialogDescription>
              {t("emails.templateDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
            {error ? <ErrorNote message={error} /> : null}
            {templateAutosave.conflict ? (
              <AutosaveConflictBanner
                busy={templateAutosave.state === "saving"}
                onReload={() =>
                  templateAutosave.conflict &&
                  loadTemplateRecord(templateAutosave.conflict, "adopt")
                }
                onKeepMine={() =>
                  void templateAutosave.keepMine().catch(() => undefined)
                }
              />
            ) : null}
            <Field>
              <FieldLabel>{t("common.name")}</FieldLabel>
              <Input
                value={templateFields.name}
                onChange={(event) =>
                  setTemplateFields({
                    ...templateFields,
                    name: event.target.value,
                  })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("common.subject")}</FieldLabel>
              <MergeInput
                value={templateFields.subject}
                maxLength={300}
                onValueChange={(subject) =>
                  setTemplateFields({ ...templateFields, subject })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("emails.design")}</FieldLabel>
              {templateDoc ? (
                <EmailBlockEditor
                  value={templateDoc}
                  onChange={setTemplateDoc}
                  workspaceTemplates={templates}
                  plainText={templateFields.text}
                  subject={templateFields.subject}
                  onPlainTextChange={(text) =>
                    setTemplateFields((fields) => ({ ...fields, text }))
                  }
                  onSubjectSuggestion={(subject) =>
                    setTemplateFields((fields) =>
                      fields.subject.trim() ? fields : { ...fields, subject },
                    )
                  }
                  onSendTest={sendTestEmail}
                />
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="flex min-w-0 flex-col items-start gap-3 rounded-xl border bg-muted/30 p-4">
                    <p className="text-sm font-medium">
                      {t("emails.builder.htmlOnlyTitle")}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {t("emails.builder.htmlOnlyBody")}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setConvertOpen(true)}
                    >
                      {t("emails.builder.convertToBlocks")}
                    </Button>
                  </div>
                  <div className="min-w-0">
                    <EmailPreview html={templateFields.html} />
                  </div>
                </div>
              )}
            </Field>
            <Field>
              <FieldLabel>{t("common.html")}</FieldLabel>
              <Textarea
                rows={5}
                value={
                  templateDoc
                    ? renderEmailTemplateBlocks(templateDoc)
                    : templateFields.html
                }
                readOnly
              />
            </Field>
            <Field>
              <FieldLabel>{t("common.plainText")}</FieldLabel>
              <Textarea
                rows={4}
                value={templateFields.text}
                onChange={(event) =>
                  setTemplateFields({
                    ...templateFields,
                    text: event.target.value,
                  })
                }
              />
            </Field>
          </div>
          <DialogFooter className="mx-0 mb-0 rounded-none border-t px-4 py-3">
            <Button variant="outline" onClick={requestCloseTemplate}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={
                !templateFields.name.trim() ||
                !templateFields.subject.trim() ||
                createTemplate.isPending ||
                updateTemplate.isPending
              }
              onClick={() => void saveTemplate()}
            >
              {t("emails.saveTemplate")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <EmailVersionHistoryDialog
        target={
          historyOpen === "template" && existingTemplate
            ? { kind: "template" as const, id: existingTemplate.id }
            : null
        }
        open={historyOpen === "template" && existingTemplate !== null}
        onOpenChange={(open) => !open && setHistoryOpen(null)}
        beforeRestore={() =>
          templateAutosave.flush(false).catch(() => undefined)
        }
        onRestored={(record) => loadTemplateRecord(record, "rebase")}
      />

      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("emails.builder.discardTitle")}</DialogTitle>
            <DialogDescription>
              {t("emails.builder.discardBody")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDiscardOpen(false)}>
              {t("emails.builder.keepEditing")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setDiscardOpen(false);
                setTemplateEditor(null);
              }}
            >
              {t("emails.builder.discardConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={convertOpen} onOpenChange={setConvertOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("emails.builder.convertTitle")}</DialogTitle>
            <DialogDescription>
              {t("emails.builder.convertBody")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConvertOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConvertOpen(false);
                setTemplateDoc({ version: 1, blocks: [] });
              }}
            >
              {t("emails.builder.convertConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={fromCampaignOpen} onOpenChange={setFromCampaignOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("emails.yourTemplates")}</DialogTitle>
            <DialogDescription>
              {t("emails.fromTemplateDescription")}
            </DialogDescription>
          </DialogHeader>
          {templates.length === 0 ? (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
              {t("emails.noSavedTemplates")}
            </p>
          ) : (
            <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
              {templates.map((template) => (
                <Button
                  key={template.id}
                  variant="outline"
                  className="justify-start"
                  onClick={() => {
                    setFromCampaignOpen(false);
                    void startCampaign("campaign", template);
                  }}
                >
                  <FileTextIcon className="size-4" /> {template.name}
                </Button>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("emails.importEmail")}</DialogTitle>
            <DialogDescription>
              {t("emails.importDescription")}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel>{t("emails.emailHtml")}</FieldLabel>
            <Textarea
              rows={8}
              value={importHtml}
              onChange={(event) => setImportHtml(event.target.value)}
              placeholder="<html>…</html>"
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={!importHtml.trim()}
              onClick={() => {
                // Imported HTML stays HTML-only (templateDoc null) until the
                // user converts it, unless it was exported by the designer.
                const importedDoc = decodeEmailTemplateDocument(importHtml);
                setTemplateDoc(importedDoc);
                setTemplateFields({
                  name: "",
                  subject: "",
                  html: importHtml,
                  text: "",
                });
                // Baseline is the blank new template so the import counts as
                // an unsaved edit.
                setTemplateSnapshot(
                  snapshotTemplate(
                    { name: "", subject: "", html: "", text: "" },
                    { version: 1, blocks: [] },
                  ),
                );
                setImportOpen(false);
                setTemplateEditor("new");
              }}
            >
              {t("common.continue")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={libraryOpen} onOpenChange={setLibraryOpen}>
        <DialogContent className="max-h-[90dvh] w-[calc(100vw-2rem)] overflow-hidden p-0 sm:max-w-5xl">
          <DialogHeader className="border-b px-5 py-4">
            <DialogTitle>{t("emails.libraryTitle")}</DialogTitle>
            <DialogDescription>
              {t("emails.libraryDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex min-h-[24rem]">
            <div className="w-52 shrink-0 border-e bg-muted/25 p-3">
              <p className="px-2 pb-2 text-sm font-medium">
                {t("common.allTemplates")}
              </p>
              <div className="flex flex-col gap-0.5">
                {[
                  t("common.allTemplates"),
                  t("emails.myTemplates"),
                  t("emails.sharedWithMe"),
                  t("emails.systemTemplates"),
                  t("emails.favorites"),
                ].map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setLibraryCategory(category)}
                    className={cn(
                      "rounded-md px-2 py-1.5 text-left text-sm transition-colors duration-150 ease-out-expo outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                      libraryCategory === category
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {category}
                  </button>
                ))}
              </div>
              <p className="px-2 pt-5 pb-2 text-sm font-medium">
                {t("emails.browseCategories")}
              </p>
              <div className="flex flex-col gap-0.5">
                {[
                  t("emails.automotive"),
                  t("emails.beautyFashion"),
                  t("emails.businessCoaching"),
                  t("emails.creative"),
                  t("emails.financial"),
                ].map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setLibraryCategory(category)}
                    className={cn(
                      "rounded-md px-2 py-1.5 text-left text-sm transition-colors duration-150 ease-out-expo outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                      libraryCategory === category
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {category}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-4 p-5">
              <div className="relative">
                <SearchInput
                  value={librarySearch}
                  onChange={setLibrarySearch}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  t("emails.newsletter"),
                  t("emails.promotional"),
                  t("emails.welcome"),
                  t("emails.abandonedCart"),
                  t("emails.productLaunch"),
                ].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setLibrarySearch(tag)}
                    className="rounded-full border px-3 py-1 text-xs text-muted-foreground transition-colors duration-150 ease-out-expo outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
                  >
                    {tag}
                  </button>
                ))}
              </div>
              <Empty className="flex-1 border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <LayoutTemplateIcon />
                  </EmptyMedia>
                  <EmptyTitle>{t("emails.noSharedTemplates")}</EmptyTitle>
                  <EmptyDescription>
                    {t("emails.noSharedTemplatesDescription")}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </div>
          </div>
          <DialogFooter className="border-t px-5 py-3">
            <Button variant="outline" onClick={() => setLibraryOpen(false)}>
              {t("common.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={providerDialogOpen} onOpenChange={setProviderDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("emails.connectProviderTitle")}</DialogTitle>
            <DialogDescription>
              {t("emails.connectProviderDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <Field>
              <FieldLabel>{t("emails.provider")}</FieldLabel>
              <Select
                value={providerChoice}
                items={[
                  { value: "loops", label: <ProviderLabel provider="loops" /> },
                  { value: "brevo", label: <ProviderLabel provider="brevo" /> },
                  {
                    value: "customerio",
                    label: <ProviderLabel provider="customerio" />,
                  },
                  {
                    value: "mailchimp",
                    label: <ProviderLabel provider="mailchimp" />,
                  },
                ]}
                onValueChange={(value) =>
                  value && setProviderChoice(value as MarketingEmailProvider)
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent />
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("emails.apiKey")}</FieldLabel>
              <Input
                type="password"
                value={providerKey}
                onChange={(event) => setProviderKey(event.target.value)}
                placeholder={t("emails.pasteApiKey")}
                autoComplete="off"
              />
            </Field>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setProviderDialogOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => connectProvider.mutate()}
              disabled={!providerKey.trim() || connectProvider.isPending}
            >
              {connectProvider.isPending
                ? t("common.saving")
                : t("common.connect")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
