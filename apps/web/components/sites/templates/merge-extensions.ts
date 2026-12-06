import { createElement, Fragment, type ReactNode } from "react";
import type {
  BuilderRailTab,
  PageBuilderExtensions,
} from "../page-builder/types";

type Extension = PageBuilderExtensions | null | undefined;

/** Calls every defined renderer with the same arguments and wraps the results in one fragment. */
function compose<Args extends unknown[]>(
  renderers: ((...args: Args) => ReactNode)[],
): ((...args: Args) => ReactNode) | undefined {
  if (renderers.length === 0) return undefined;
  if (renderers.length === 1) return renderers[0];
  const composed = (...args: Args): ReactNode =>
    createElement(
      Fragment,
      null,
      ...renderers.map((render) => render(...args)),
    );
  return composed;
}

/**
 * Merges page builder extensions from several features. Rail tabs are
 * concatenated in order (the first tab of the first extension wins on an id
 * clash); toolbar and menu renderers are composed into one fragment. Call it
 * inside `useMemo` so the result keeps one identity.
 */
export function mergeBuilderExtensions(
  ...extensions: Extension[]
): PageBuilderExtensions {
  const list = extensions.filter((item): item is PageBuilderExtensions =>
    Boolean(item),
  );
  const seen = new Set<string>();
  const leftTabs: BuilderRailTab[] = [];
  for (const extension of list) {
    for (const tab of extension.leftTabs ?? []) {
      if (seen.has(tab.id)) continue;
      seen.add(tab.id);
      leftTabs.push(tab);
    }
  }
  const blockToolbar = compose(
    list.flatMap((item) => (item.blockToolbar ? [item.blockToolbar] : [])),
  );
  const sectionToolbar = compose(
    list.flatMap((item) => (item.sectionToolbar ? [item.sectionToolbar] : [])),
  );
  const insertMenu = compose(
    list.flatMap((item) => (item.insertMenu ? [item.insertMenu] : [])),
  );
  return {
    ...(leftTabs.length > 0 ? { leftTabs } : {}),
    ...(blockToolbar ? { blockToolbar } : {}),
    ...(sectionToolbar ? { sectionToolbar } : {}),
    ...(insertMenu ? { insertMenu } : {}),
  };
}
