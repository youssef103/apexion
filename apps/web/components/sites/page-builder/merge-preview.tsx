"use client";

import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Switch,
} from "@systemcraft/design-system/components";
import { BracesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  useCallback,
  useContext,
  useId,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  MergeSampleSelect,
  useMergeCatalog,
  useMergeSamples,
} from "@/components/ui/merge-fields";
import { createSiteMerger } from "@/lib/sites/merge-publish";
import { MergePreviewContext, type MergePreview } from "./contexts";

const SAMPLE_KEY = "sites.builder.mergeSample";
const PUBLISHED_KEY = "sites.builder.mergePublished";

// The choice lives for the browser session. Storage can be unavailable (private
// windows, blocked site data), in which case it simply is not remembered.
const listeners = new Set<() => void>();
const fallback = new Map<string, string>();

function readStored(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key) ?? fallback.get(key) ?? null;
  } catch {
    return fallback.get(key) ?? null;
  }
}

function writeStored(key: string, value: string | null) {
  if (value === null) fallback.delete(key);
  else fallback.set(key, value);
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // Kept in memory only.
  }
  listeners.forEach((notify) => notify());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function useStored(key: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => readStored(key),
    () => null,
  );
}

/**
 * Provides the canvas merge resolver: the chosen sample contact (generic by
 * default, remembered for the session) with the workspace's custom values.
 */
export function MergePreviewProvider({
  children,
  contactsEnabled,
}: {
  children: ReactNode;
  contactsEnabled: boolean;
}) {
  const catalog = useMergeCatalog();
  const samples = useMergeSamples(catalog.customFields, contactsEnabled);
  const sampleId = useStored(SAMPLE_KEY);
  const published = useStored(PUBLISHED_KEY) === "1";

  const chosen = sampleId
    ? samples.real.find((option) => option.id === sampleId)
    : undefined;
  const contact = chosen?.contact ?? samples.generic;

  const merger = useMemo(
    () =>
      createSiteMerger({
        // The published view has no contact: tokens resolve as for a visitor.
        contact: published ? null : contact,
        customFields: catalog.customFields,
        customValues: catalog.customValues,
      }),
    [published, contact, catalog.customFields, catalog.customValues],
  );
  const setSampleId = useCallback(
    (id: string | null) => writeStored(SAMPLE_KEY, id),
    [],
  );
  const setPublished = useCallback(
    (next: boolean) => writeStored(PUBLISHED_KEY, next ? "1" : null),
    [],
  );
  const t = useTranslations("marketing");
  const value = useMemo<MergePreview>(
    () => ({
      merger,
      published,
      sampleId: chosen ? sampleId : null,
      sampleName: chosen ? chosen.label : t("mergeFields.sampleGeneric"),
      contacts: samples.real,
      setSampleId,
      setPublished,
    }),
    [
      merger,
      published,
      chosen,
      sampleId,
      t,
      samples.real,
      setSampleId,
      setPublished,
    ],
  );
  return (
    <MergePreviewContext.Provider value={value}>
      {children}
    </MergePreviewContext.Provider>
  );
}

/** Canvas toolbar control: which contact fills merge fields, and the visitor view. */
export function MergePreviewControl() {
  const t = useTranslations("sites");
  const id = useId();
  const preview = useContext(MergePreviewContext);
  const name = preview.published
    ? t("builder.merge.showPublished")
    : preview.sampleName;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={t("builder.merge.trigger", { name })}
            className="max-w-56"
          />
        }
      >
        <BracesIcon aria-hidden />
        <span className="truncate">{name}</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-3 p-3">
        <p className="text-sm font-medium">{t("builder.merge.title")}</p>
        <MergeSampleSelect
          value={preview.sampleId}
          onValueChange={preview.setSampleId}
          contacts={preview.contacts}
        />
        <div className="flex items-center justify-between gap-3">
          <label htmlFor={`${id}-published`} className="text-sm">
            {t("builder.merge.showPublished")}
          </label>
          <Switch
            id={`${id}-published`}
            checked={preview.published}
            onCheckedChange={preview.setPublished}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {t("builder.merge.hint")}
        </p>
      </PopoverContent>
    </Popover>
  );
}
