"use client";

import {
  AppWindowIcon,
  CalendarPlusIcon,
  ClipboardListIcon,
  GalleryHorizontalIcon,
  HeadingIcon,
  ImageIcon,
  MessageCircleQuestionIcon,
  MinusIcon,
  MousePointerClickIcon,
  MoveVerticalIcon,
  QuoteIcon,
  TimerIcon,
  TypeIcon,
  VideoIcon,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import type { BlockType } from "../page-builder-blocks";

export const BLOCK_ICONS: Record<BlockType, LucideIcon> = {
  heading: HeadingIcon,
  text: TypeIcon,
  button: MousePointerClickIcon,
  image: ImageIcon,
  form: ClipboardListIcon,
  video: VideoIcon,
  divider: MinusIcon,
  spacer: MoveVerticalIcon,
  countdown: TimerIcon,
  popup: AppWindowIcon,
  testimonial: QuoteIcon,
  faq: MessageCircleQuestionIcon,
  logos: GalleryHorizontalIcon,
  booking: CalendarPlusIcon,
};

export type PaletteGroupId =
  "text" | "media" | "interactive" | "conversion" | "social";

/** The Elements palette, grouped. Every builder block type appears once. */
export const PALETTE_GROUPS: readonly {
  id: PaletteGroupId;
  types: readonly BlockType[];
}[] = [
  { id: "text", types: ["heading", "text", "faq", "divider", "spacer"] },
  { id: "media", types: ["image", "video"] },
  { id: "interactive", types: ["button", "popup"] },
  { id: "conversion", types: ["form", "countdown", "booking"] },
  { id: "social", types: ["testimonial", "logos"] },
];

const NEW_TYPES = new Set<BlockType>(["testimonial", "faq", "logos"]);

/** Localized block labels. */
export function useBlockLabel(): (type: BlockType) => string {
  const t = useTranslations("sites");
  return useCallback(
    (type: BlockType) =>
      NEW_TYPES.has(type)
        ? t(`builder.blocks2.label.${type}`)
        : t(`builder.block.${type}`),
    [t],
  );
}
