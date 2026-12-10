import {
  featureCatalog,
  featureCatalogParent,
  featureCategories,
  isLocationFeatureEnabled,
  isLocationFeaturePreferred,
  locationFeatureDependency,
  type FeatureCatalogEntry,
  type FeatureCategory,
  type FeatureGroup,
  type LocationFeatureId,
  type WorkspaceFeatures,
} from "@systemcraft/shared";

export type FeatureStatus = "on" | "off" | "blocked" | "notConfigured";

export type PolicyView = {
  features: WorkspaceFeatures;
  unconfigured: ReadonlySet<LocationFeatureId>;
};

export function featureStatus(
  view: PolicyView,
  id: LocationFeatureId,
): FeatureStatus {
  if (view.unconfigured.has(id)) return "notConfigured";
  if (isLocationFeatureEnabled(view.features, id)) return "on";
  return isLocationFeaturePreferred(view.features, id) ? "blocked" : "off";
}

export type EntrySummary = {
  status: FeatureStatus;
  total: number;
  on: number;
  blocked: number;
};

export function summarizeEntry(
  view: PolicyView,
  entry: FeatureCatalogEntry,
): EntrySummary {
  const statuses = entry.children.map((child) => featureStatus(view, child.id));
  return {
    status: featureStatus(view, entry.id),
    total: statuses.length,
    on: statuses.filter((status) => status === "on").length,
    blocked: statuses.filter((status) => status === "blocked").length,
  };
}

export type ChildSection = {
  group: FeatureGroup | "subFeatures";
  ids: LocationFeatureId[];
};

/** Children in catalog order, gathered under their group heading. */
export function childSections(entry: FeatureCatalogEntry): ChildSection[] {
  const sections: ChildSection[] = [];
  for (const child of entry.children) {
    const group = child.group ?? "subFeatures";
    const section = sections.find((item) => item.group === group);
    if (section) section.ids.push(child.id);
    else sections.push({ group, ids: [child.id] });
  }
  return sections;
}

/** Why a feature the owner left on isn't working, or null when nothing blocks it. */
export function blockingReason(
  features: WorkspaceFeatures,
  id: LocationFeatureId,
): { kind: "all" | "any"; ids: LocationFeatureId[] } | null {
  const rule = locationFeatureDependency(id);
  const all = rule.all.filter(
    (dependency) => !isLocationFeatureEnabled(features, dependency),
  );
  if (all.length > 0) return { kind: "all", ids: all };
  if (
    rule.any.length > 0 &&
    rule.any.every(
      (dependency) => !isLocationFeatureEnabled(features, dependency),
    )
  ) {
    return { kind: "any", ids: [...rule.any] };
  }
  return null;
}

export function topLevelFeature(id: LocationFeatureId): LocationFeatureId {
  return featureCatalogParent(id) ?? id;
}

export function featureCategory(id: LocationFeatureId): FeatureCategory {
  const top = topLevelFeature(id);
  const entry = featureCatalog.find((item) => item.id === top);
  if (!entry) throw new Error(`${id} is not in the feature catalog`);
  return entry.category;
}

const catalogOrder: readonly LocationFeatureId[] = featureCatalog.flatMap(
  (entry) => [entry.id, ...entry.children.map((child) => child.id)],
);

/** Groups ids by the category their top-level feature sits in, in page order. */
export function groupByCategory(
  ids: readonly LocationFeatureId[],
): { category: FeatureCategory; ids: LocationFeatureId[] }[] {
  const sorted = [...ids].sort(
    (a, b) => catalogOrder.indexOf(a) - catalogOrder.indexOf(b),
  );
  return featureCategories
    .map((category) => ({
      category,
      ids: sorted.filter((id) => featureCategory(id) === category),
    }))
    .filter((group) => group.ids.length > 0);
}

/** Entries whose own text, or a child's, contains the query. */
export function searchEntries(
  query: string,
  text: (id: LocationFeatureId) => string,
): FeatureCatalogEntry[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [...featureCatalog];
  return featureCatalog.filter((entry) =>
    [entry.id, ...entry.children.map((child) => child.id)].some((id) =>
      text(id).toLocaleLowerCase().includes(needle),
    ),
  );
}
