import {
  WORKFLOW_ACTIONS_CATALOG,
  WORKFLOW_TRIGGERS,
  defaultConfigForKind,
  defaultConditionConfig,
} from "@systemcraft/shared";

export function nodeLabel(kind: string): string {
  const item =
    WORKFLOW_TRIGGERS.find((entry) => entry.kind === kind) ??
    WORKFLOW_ACTIONS_CATALOG.find((entry) => entry.kind === kind);
  return item?.label ?? kind;
}

export function defaultConfig(kind: string): Record<string, unknown> {
  const config = defaultConfigForKind(kind);
  if (kind === "ifElse") {
    return defaultConditionConfig() as unknown as Record<string, unknown>;
  }
  if (kind === "contactTag") config["filter"] = "Tag added";
  return config;
}
