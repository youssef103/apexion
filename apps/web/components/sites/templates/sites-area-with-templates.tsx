"use client";

import { useMemo, useState } from "react";
import type { SiteKind, SiteObjectSummary } from "@systemcraft/shared";
import { SitesAreaScreen } from "../sites-area-screen";
import type { SitesAreaExtensions } from "../sites-area-screen";
import { SaveObjectAsTemplate } from "./save-object-template";

/**
 * Client wrapper for `/dashboard/sites/[area]`: server components cannot pass
 * functions, so the area extensions are supplied here. Enables the row action
 * "Upload to templates"; "From templates" in the create dialog needs no hook.
 */
export function SitesAreaWithTemplates({ area }: { area: SiteKind }) {
  const [saving, setSaving] = useState<SiteObjectSummary | null>(null);
  const extensions = useMemo<SitesAreaExtensions>(
    () => ({ onSaveAsTemplate: (item) => setSaving(item) }),
    [],
  );
  return (
    <>
      <SitesAreaScreen area={area} extensions={extensions} />
      {saving ? (
        <SaveObjectAsTemplate
          key={saving.id}
          item={saving}
          onClose={() => setSaving(null)}
        />
      ) : null}
    </>
  );
}
