import type {
  EmailLeafBlockType,
  EmailTemplateBlock,
  EmailTemplateBlockType,
} from "@systemcraft/shared";
import {
  ArrowUpDownIcon,
  Columns3Icon,
  HeadingIcon,
  ImageIcon,
  ListIcon,
  MinusIcon,
  MousePointer2Icon,
  QuoteIcon,
  TypeIcon,
  type LucideIcon,
} from "lucide-react";

export type BlockMeta = {
  type: EmailTemplateBlockType;
  /** Key under `marketing.emails`. */
  labelKey: string;
  icon: LucideIcon;
};

export const LEAF_BLOCKS: (BlockMeta & { type: EmailLeafBlockType })[] = [
  { type: "heading", labelKey: "blockHeading", icon: HeadingIcon },
  { type: "text", labelKey: "blockText", icon: TypeIcon },
  { type: "button", labelKey: "blockButton", icon: MousePointer2Icon },
  { type: "image", labelKey: "blockImage", icon: ImageIcon },
  { type: "quote", labelKey: "blockQuote", icon: QuoteIcon },
  { type: "list", labelKey: "blockList", icon: ListIcon },
  { type: "divider", labelKey: "blockDivider", icon: MinusIcon },
  { type: "spacer", labelKey: "blockSpacer", icon: ArrowUpDownIcon },
];

export const COLUMNS_BLOCK: BlockMeta = {
  type: "columns",
  labelKey: "builder.blockColumns",
  icon: Columns3Icon,
};

export const ALL_BLOCKS: BlockMeta[] = [...LEAF_BLOCKS, COLUMNS_BLOCK];

export const BLOCK_META = new Map<EmailTemplateBlockType, BlockMeta>(
  ALL_BLOCKS.map((entry) => [entry.type, entry]),
);

/** One-line description shown when a block is collapsed. */
export function summarize(block: EmailTemplateBlock): string {
  switch (block.type) {
    case "heading":
    case "text":
    case "quote":
      return block.text.trim();
    case "button":
      return block.label.trim();
    case "image":
      return block.alt.trim() || block.url.trim();
    case "list":
      return block.items.filter((item) => item.trim()).join(", ");
    case "divider":
    case "spacer":
      return "";
    case "columns":
      return block.cells.map((cell) => cell.length).join(" / ");
    default: {
      const neverBlock: never = block;
      return neverBlock;
    }
  }
}
