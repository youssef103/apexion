import type { WorkflowNode } from "@systemcraft/shared";

/**
 * The color a step shows when it has none of its own. These are the Tailwind
 * 600 shades the canvas and outline already use for triggers (sky) and actions
 * (violet), so the color picker can start on what the step looks like now.
 */
export const DEFAULT_NODE_COLORS = {
  trigger: "#0284c7",
  action: "#7c3aed",
} as const satisfies Record<WorkflowNode["type"], string>;

/** One-click choices next to the free color input. */
export const NODE_COLOR_PRESETS = [
  { label: "Violet", value: "#7c3aed" },
  { label: "Sky", value: "#0284c7" },
  { label: "Teal", value: "#0d9488" },
  { label: "Emerald", value: "#059669" },
  { label: "Amber", value: "#d97706" },
  { label: "Rose", value: "#e11d48" },
] as const;

export function defaultNodeColor(type: WorkflowNode["type"]): string {
  return DEFAULT_NODE_COLORS[type];
}

/**
 * Reads what someone typed into the hex field. `#rgb` and `#rrggbb` become
 * lowercase `#rrggbb`; anything else (including a half-typed value) is null,
 * so the caller keeps the last good color while typing goes on.
 */
export function parseHexColor(input: string): string | null {
  const value = input.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(value)) return value;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(value);
  if (short)
    return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return null;
}
