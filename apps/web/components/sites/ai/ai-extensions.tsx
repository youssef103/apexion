"use client";

import { useQuery } from "@tanstack/react-query";
import { SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { orpc } from "@/lib/orpc/client";
import type { PageBuilderExtensions } from "../page-builder";
import { AiInsertEntry } from "./ai-insert-entry";
import { AiPanel } from "./ai-panel";
import { AiRewriteAction } from "./ai-rewrite-action";
import { isRewritableType } from "./rewrite-logic";

const NONE: PageBuilderExtensions = Object.freeze({});

/** True when the workspace has the `siteAi` feature. Unknown (still loading) counts as off. */
export function useSiteAiEnabled(): boolean {
  const { data } = useQuery(orpc.features.get.queryOptions());
  return data?.siteAi === true;
}

/**
 * The AI additions to the page builder: a left-rail "AI" tab (generate, translate
 * page, usage), "Generate with AI" in the add-section menu and "Improve with AI"
 * in the block toolbar. The object is memoized, so its identity only changes when
 * the flag or the language does. With the `siteAi` flag off it is an empty object.
 */
export function useAiBuilderExtensions(): PageBuilderExtensions {
  const t = useTranslations("sites");
  const enabled = useSiteAiEnabled();
  const tabLabel = t("ai.tab");
  return useMemo<PageBuilderExtensions>(() => {
    if (!enabled) return NONE;
    return {
      leftTabs: [
        {
          id: "ai",
          label: tabLabel,
          icon: <SparklesIcon aria-hidden />,
          render: (api) => <AiPanel api={api} />,
        },
      ],
      blockToolbar: (api, block) =>
        isRewritableType(block.type) ? (
          <AiRewriteAction key={block.id} api={api} block={block} />
        ) : null,
      insertMenu: (api, index, close) => (
        <AiInsertEntry api={api} index={index} close={close} />
      ),
    };
  }, [enabled, tabLabel]);
}
