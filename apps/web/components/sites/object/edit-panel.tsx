"use client";

import { Card } from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import type { SiteDocument, SiteKind } from "@systemcraft/shared";
import { BlogPanel, type BlogPostRequest } from "../blog-editor";
import { FormBuilder } from "../capture-editor";
import { QrWizard } from "../qr-wizard";
import { KindSettings } from "./settings-panels";

export type CaptureFocus = {
  activeFieldId: string | null;
  setActiveFieldId: (id: string | null) => void;
  activeSlideId: string | null;
  setActiveSlideId: (id: string | null) => void;
};

/** The "Edit" tab: picks the right editor for the object's kind. */
export function EditPanel({
  area,
  objectId,
  objectName,
  document,
  onChange,
  capture,
  blogPath,
  onFlushForPreview,
  requestedPostId,
  formsEnabled,
  qr,
}: {
  area: SiteKind;
  objectId: string;
  objectName: string;
  document: SiteDocument;
  onChange: (next: SiteDocument) => void;
  capture: CaptureFocus;
  blogPath: string;
  onFlushForPreview: () => Promise<boolean>;
  requestedPostId: BlogPostRequest | null;
  formsEnabled: boolean;
  qr: {
    onNameChange: (name: string) => void;
    onSave: () => void;
    saving: boolean;
    error: string | null;
    dirty: boolean;
  };
}) {
  const t = useTranslations("sites");
  if (document.kind === "qrCodes") {
    return (
      <QrWizard
        document={document}
        onChange={onChange}
        name={objectName}
        onNameChange={qr.onNameChange}
        onSave={qr.onSave}
        saving={qr.saving}
        error={qr.error}
        saveLabel={t("qr.saveCode")}
        dirty={qr.dirty}
        initialStep={1}
      />
    );
  }
  if (document.kind === "blogs") {
    return (
      <BlogPanel
        document={document}
        onChange={onChange}
        blogPath={blogPath}
        objectId={objectId}
        onFlushForPreview={onFlushForPreview}
        requestedPostId={requestedPostId}
      />
    );
  }
  if (
    document.kind === "forms" ||
    document.kind === "surveys" ||
    document.kind === "quizzes"
  ) {
    return (
      <FormBuilder
        document={document}
        onChange={onChange}
        activeFieldId={capture.activeFieldId}
        setActiveFieldId={capture.setActiveFieldId}
        activeSlideId={capture.activeSlideId}
        setActiveSlideId={capture.setActiveSlideId}
      />
    );
  }
  if (area === "funnels" || area === "websites") {
    return (
      <Card className="p-5">
        <h2 className="text-lg font-semibold">{t("editor.stepsAndPages")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("editor.stepsAndPagesHint")}</p>
      </Card>
    );
  }
  return (
    <KindSettings
      document={document}
      onChange={onChange}
      objectName={objectName}
      formsEnabled={formsEnabled}
    />
  );
}
