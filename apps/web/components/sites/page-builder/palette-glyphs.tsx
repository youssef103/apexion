import { memo, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { BlockType } from "../page-builder-blocks";

/**
 * Tiny wireframes for the Add tab. They are drawn from the element types, so a
 * section thumbnail shows what the section really contains. Colors come from
 * the theme tokens, which keeps them readable in both light and dark.
 */

const bar = "block rounded-[2px] bg-foreground";

function Lines({ count, center }: { count: number; center?: boolean }) {
  return (
    <span
      className={cn("flex w-full flex-col gap-[2px]", center && "items-center")}
    >
      {Array.from({ length: count }, (_, index) => (
        <span
          key={index}
          className={cn(bar, "h-[2px] opacity-30")}
          style={{ width: index === count - 1 && count > 1 ? "55%" : "90%" }}
        />
      ))}
    </span>
  );
}

function Shape({ type }: { type: BlockType }): ReactNode {
  switch (type) {
    case "heading":
      return <span className={cn(bar, "h-[5px] w-[72%] opacity-75")} />;
    case "text":
      return <Lines count={2} />;
    case "button":
      return <span className="block h-[7px] w-[38%] rounded-full bg-primary" />;
    case "image":
      return (
        <span className="block h-5 w-full rounded-[3px] bg-foreground/15" />
      );
    case "video":
      return (
        <span className="relative block h-5 w-full rounded-[3px] bg-foreground/15">
          <span className="absolute inset-0 m-auto size-2.5 rounded-full bg-foreground/50" />
        </span>
      );
    case "form":
      return (
        <span className="flex w-full flex-col gap-[2px]">
          <span className="block h-[5px] w-full rounded-[2px] border border-foreground/35" />
          <span className="block h-[5px] w-full rounded-[2px] border border-foreground/35" />
          <span className="block h-[5px] w-1/2 rounded-full bg-primary" />
        </span>
      );
    case "divider":
      return <span className="block h-px w-full bg-foreground/40" />;
    case "spacer":
      return (
        <span className="block h-2 w-full rounded-[2px] border border-dashed border-foreground/30" />
      );
    case "booking":
      return (
        <span className="flex flex-col gap-[2px]">
          <span className="block h-[3px] w-[16px] rounded-[2px] bg-foreground/40" />
          <span className="flex gap-[2px]">
            {[0, 1, 2, 3].map((index) => (
              <span
                key={index}
                className="block size-[4px] rounded-[1px] bg-foreground/30"
              />
            ))}
          </span>
        </span>
      );
    case "countdown":
      return (
        <span className="flex gap-[2px]">
          {[0, 1, 2, 3].map((index) => (
            <span
              key={index}
              className="block h-[8px] w-[10px] rounded-[2px] bg-foreground/30"
            />
          ))}
        </span>
      );
    case "popup":
      return (
        <span className="block h-[7px] w-[34%] rounded-full border border-foreground/50" />
      );
    case "testimonial":
      return (
        <span className="flex w-full flex-col items-center gap-[2px]">
          <Lines count={2} center />
          <span className="block size-[5px] rounded-full bg-foreground/45" />
        </span>
      );
    case "faq":
      return (
        <span className="flex w-full flex-col gap-[3px]">
          {[0, 1, 2].map((index) => (
            <span key={index} className="block h-px w-full bg-foreground/35" />
          ))}
        </span>
      );
    case "logos":
      return (
        <span className="flex w-full justify-center gap-1">
          {[0, 1, 2, 3].map((index) => (
            <span
              key={index}
              className="block h-[5px] w-[11px] rounded-[2px] bg-foreground/30"
            />
          ))}
        </span>
      );
  }
}

/** A thumbnail of one block type per column cell; columns sit side by side. */
export const LayoutThumb = memo(function LayoutThumb({
  columns,
}: {
  columns: readonly (readonly BlockType[])[];
}) {
  return (
    <span
      aria-hidden
      className="flex h-14 w-full items-center overflow-hidden rounded-md bg-muted px-2.5 ring-1 ring-border/70 ring-inset"
    >
      <span className="flex w-full gap-2">
        {columns.map((column, index) => (
          <span key={index} className="flex min-w-0 flex-1 flex-col gap-1.5">
            {column.map((type, shapeIndex) => (
              <Shape key={shapeIndex} type={type} />
            ))}
          </span>
        ))}
      </span>
    </span>
  );
});
