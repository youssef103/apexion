import {
  sanitizeStyleValue,
  type SiteBlock,
  type SiteTemplatePagePayload,
  type SiteTemplateSection,
} from "@systemcraft/shared";

/**
 * A schematic of a section, computed from its data. Template cards draw this
 * instead of rendering the real blocks, which keeps a gallery of dozens of
 * cards cheap (no iframes, no block previews, no text layout).
 */

export type WireShape =
  | { kind: "heading"; size: "large" | "medium"; align: WireAlign }
  | { kind: "text"; lines: number; align: WireAlign }
  | { kind: "button"; align: WireAlign; fill: string | null }
  | { kind: "image" }
  | { kind: "form"; fields: number }
  | { kind: "video" }
  | { kind: "divider" }
  | { kind: "spacer"; height: number }
  | { kind: "countdown" }
  | { kind: "popup"; align: WireAlign }
  | { kind: "testimonial" }
  | { kind: "faq"; rows: number }
  | { kind: "logos"; count: number };

export type WireAlign = "left" | "center" | "right";

export type WireSection = {
  /** Validated hex, or null for the page background. */
  background: string | null;
  /** Validated hex used for bars, or null for the default ink. */
  color: string | null;
  /** Vertical padding scaled for a thumbnail, in px. */
  paddingY: number;
  gap: number;
  columns: WireShape[][];
};

function alignOf(value: string | undefined, fallback: WireAlign): WireAlign {
  const valid = sanitizeStyleValue("align", value);
  return valid === "center" || valid === "right" || valid === "left"
    ? valid
    : fallback;
}

function px(value: string | null): number | null {
  const n = value === null ? NaN : Number(value);
  return Number.isFinite(n) ? n : null;
}

function shapeOf(block: SiteBlock, inherited: WireAlign): WireShape {
  const align = alignOf(block.settings["align"], inherited);
  switch (block.type) {
    case "heading": {
      const size = px(
        (
          sanitizeStyleValue("fontSize", block.settings["fontSize"]) ?? ""
        ).replace("px", "") || null,
      );
      return {
        kind: "heading",
        size: size !== null && size >= 30 ? "large" : "medium",
        align,
      };
    }
    case "text": {
      const length = block.content.trim().length;
      return {
        kind: "text",
        lines: length > 140 ? 3 : length > 60 ? 2 : 1,
        align,
      };
    }
    case "button":
      return {
        kind: "button",
        align,
        fill: sanitizeStyleValue("background", block.settings["background"]),
      };
    case "image":
      return { kind: "image" };
    case "form":
      return { kind: "form", fields: 3 };
    case "video":
      return { kind: "video" };
    case "divider":
      return { kind: "divider" };
    case "spacer": {
      const height = px(sanitizeStyleValue("height", block.settings["height"]));
      return {
        kind: "spacer",
        height: Math.max(2, Math.min(24, (height ?? 32) / 4)),
      };
    }
    case "countdown":
      return { kind: "countdown" };
    case "popup":
      return { kind: "popup", align };
    case "testimonial":
      return { kind: "testimonial" };
    case "faq": {
      const items = block.content
        .split(/\n\s*\n/)
        .filter((item) => item.trim());
      return { kind: "faq", rows: Math.max(2, Math.min(5, items.length)) };
    }
    case "logos":
      return { kind: "logos", count: 4 };
    default:
      return { kind: "text", lines: 1, align };
  }
}

export function wireSection(section: SiteTemplateSection): WireSection {
  const settings = section.settings ?? {};
  const inherited = alignOf(settings["align"], "left");
  const paddingY = px(sanitizeStyleValue("paddingY", settings["paddingY"]));
  const gap = px(sanitizeStyleValue("gap", settings["gap"]));
  return {
    background: sanitizeStyleValue("background", settings["background"]),
    color: sanitizeStyleValue("color", settings["color"]),
    paddingY: Math.max(3, Math.min(20, Math.round((paddingY ?? 24) / 6))),
    gap: Math.max(4, Math.min(16, Math.round((gap ?? 24) / 4))),
    columns: section.columns.map((column) =>
      column.blocks.map((block) => shapeOf(block, inherited)),
    ),
  };
}

/** The sections a page payload draws (a flat list is drawn as one section). */
export function wirePage(payload: SiteTemplatePagePayload): WireSection[] {
  if (payload.sections && payload.sections.length > 0) {
    return payload.sections.map(wireSection);
  }
  if (payload.blocks.length === 0) return [];
  return [
    {
      background: null,
      color: null,
      paddingY: 6,
      gap: 6,
      columns: [payload.blocks.map((block) => shapeOf(block, "left"))],
    },
  ];
}
