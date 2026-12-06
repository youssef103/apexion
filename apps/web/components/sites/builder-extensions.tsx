"use client";

import { useMemo } from "react";
import { useAiBuilderExtensions } from "./ai/ai-extensions";
import type { PageBuilderExtensions } from "./page-builder";
import { mergeBuilderExtensions } from "./templates/merge-extensions";
import { useTemplateBuilderExtensions } from "./templates/use-template-extensions";

/**
 * Every extension the page builder is given, merged: the templates gallery and
 * the AI actions. The result is memoized, so `PageBuilder` gets a stable object.
 */
export function useBuilderExtensions(): PageBuilderExtensions {
  const templates = useTemplateBuilderExtensions();
  const ai = useAiBuilderExtensions();
  return useMemo(() => mergeBuilderExtensions(templates, ai), [templates, ai]);
}
