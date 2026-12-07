import type {
  EmailLeafBlock,
  EmailTemplateBlock,
  EmailTemplateDocument,
} from "@systemcraft/shared";

/**
 * Built-in starting points for the template gallery. Copy comes from i18n
 * (`marketing.emails.builder.presets.<id>.<key>`), so the same structure ships
 * in every locale. URLs are intentionally left empty: the pre-send checks flag
 * them until the author fills them in, which beats shipping a fake link.
 */

export const EMAIL_PRESET_IDS = [
  "welcome",
  "newsletter",
  "promo",
  "announcement",
] as const;
export type EmailPresetId = (typeof EMAIL_PRESET_IDS)[number];

/** Resolves a key under the preset's namespace to translated copy. */
export type PresetCopy = (key: string) => string;

const id = () => crypto.randomUUID();

const heading = (
  text: string,
  level: "h1" | "h2" | "h3" = "h2",
  align: "left" | "center" | "right" = "left",
): EmailLeafBlock => ({ id: id(), type: "heading", text, level, align });

const text = (
  value: string,
  align: "left" | "center" | "right" = "left",
  color?: string,
): EmailLeafBlock => ({
  id: id(),
  type: "text",
  text: value,
  align,
  ...(color ? { color } : {}),
});

const button = (
  label: string,
  align: "left" | "center" | "right" = "left",
  background?: string,
): EmailLeafBlock => ({
  id: id(),
  type: "button",
  label,
  url: "",
  align,
  ...(background ? { background } : {}),
});

const image = (alt: string): EmailLeafBlock => ({
  id: id(),
  type: "image",
  url: "",
  alt,
  width: 100,
  align: "center",
});

const divider = (): EmailLeafBlock => ({ id: id(), type: "divider" });
const spacer = (height = 16): EmailLeafBlock => ({
  id: id(),
  type: "spacer",
  height,
});

const list = (items: string[]): EmailLeafBlock => ({
  id: id(),
  type: "list",
  items,
  ordered: false,
});

const columns = (...cells: EmailLeafBlock[][]): EmailTemplateBlock => ({
  id: id(),
  type: "columns",
  cells,
});

const MUTED = "#6b7280";

export function buildEmailPreset(
  preset: EmailPresetId,
  c: PresetCopy,
): EmailTemplateDocument {
  switch (preset) {
    case "welcome":
      return {
        version: 1,
        style: { width: 600, background: "#f3f4f6", font: "arial" },
        blocks: [
          heading(c("title"), "h1", "center"),
          text(c("intro"), "center"),
          columns(
            [heading(c("step1Title"), "h3"), text(c("step1Text"))],
            [heading(c("step2Title"), "h3"), text(c("step2Text"))],
            [heading(c("step3Title"), "h3"), text(c("step3Text"))],
          ),
          button(c("cta"), "center"),
          divider(),
          text(c("footer"), "center", MUTED),
        ],
      };
    case "newsletter":
      return {
        version: 1,
        style: { width: 640, background: "#f8fafc", font: "georgia" },
        blocks: [
          heading(c("title"), "h1"),
          text(c("intro")),
          image(c("imageAlt")),
          heading(c("issueTitle"), "h3"),
          list([c("item1"), c("item2"), c("item3")]),
          divider(),
          columns(
            [
              heading(c("story1Title"), "h3"),
              text(c("story1Text")),
              button(c("readMore")),
            ],
            [
              heading(c("story2Title"), "h3"),
              text(c("story2Text")),
              button(c("readMore")),
            ],
          ),
          spacer(),
          text(c("footer"), "left", MUTED),
        ],
      };
    case "promo":
      return {
        version: 1,
        style: {
          width: 600,
          background: "#fff7ed",
          font: "trebuchet",
          link: "#c2410c",
        },
        blocks: [
          heading(c("title"), "h1", "center"),
          text(c("text"), "center"),
          button(c("cta"), "center", "#ea580c"),
          spacer(),
          columns(
            [heading(c("benefit1Title"), "h3"), text(c("benefit1Text"))],
            [heading(c("benefit2Title"), "h3"), text(c("benefit2Text"))],
          ),
          divider(),
          text(c("deadline"), "center", MUTED),
        ],
      };
    case "announcement":
      return {
        version: 1,
        style: {
          width: 600,
          background: "#eef2ff",
          font: "verdana",
          link: "#4f46e5",
        },
        blocks: [
          heading(c("title"), "h1"),
          text(c("text")),
          image(c("imageAlt")),
          heading(c("listTitle"), "h3"),
          list([c("item1"), c("item2"), c("item3")]),
          button(c("cta"), "left", "#4f46e5"),
          spacer(),
          text(c("signoff")),
        ],
      };
    default: {
      const neverPreset: never = preset;
      return neverPreset;
    }
  }
}
