import type { WorkflowNodeShape } from "@systemcraft/shared";

export type PanelMode = "trigger" | "action";

export type RailPanelId =
  | "comments"
  | "error"
  | "stats"
  | "sticky"
  | "switcher"
  | "search"
  | "history"
  | "ai";

export type NodeMenuAction =
  | `shape:${WorkflowNodeShape}`
  | "open"
  | "notes"
  | "selectBranch"
  | "selectFromHere"
  | "copy"
  | "copyFromHere"
  | "delete"
  | "deleteFromHere"
  | "formatFromHere";
