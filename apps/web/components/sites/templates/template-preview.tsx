import { memo, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type {
  SiteTemplatePagePayload,
  SiteTemplateSection,
} from "@systemcraft/shared";
import {
  wirePage,
  wireSection,
  type WireAlign,
  type WireSection,
  type WireShape,
} from "./wireframe";

const bar = "block rounded-[2px] bg-current";
const alignClass: Record<WireAlign, string> = {
  left: "self-start",
  center: "self-center",
  right: "self-end",
};
const itemsClass: Record<WireAlign, string> = {
  left: "items-start",
  center: "items-center",
  right: "items-end",
};

function Lines({ lines, align }: { lines: number; align: WireAlign }) {
  const widths = ["92%", "84%", "58%"];
  return (
    <span
      className={cn(
        "flex w-full flex-col gap-[3px] opacity-35",
        itemsClass[align],
      )}
    >
      {Array.from({ length: lines }, (_, index) => (
        <span
          key={index}
          className={cn(bar, "h-[3px]")}
          style={{
            width:
              index === lines - 1 && lines > 1 ? widths[2] : widths[index % 2],
          }}
        />
      ))}
    </span>
  );
}

function Shape({ shape }: { shape: WireShape }): ReactNode {
  switch (shape.kind) {
    case "heading":
      return (
        <span
          className={cn(
            bar,
            "opacity-80",
            alignClass[shape.align],
            shape.size === "large" ? "h-[7px] w-[78%]" : "h-[5px] w-[56%]",
          )}
        />
      );
    case "text":
      return <Lines lines={shape.lines} align={shape.align} />;
    case "button":
      return (
        <span
          className={cn(
            "h-[9px] w-[34%] rounded-full",
            alignClass[shape.align],
            !shape.fill && "bg-current opacity-90",
          )}
          style={shape.fill ? { backgroundColor: shape.fill } : undefined}
        />
      );
    case "image":
    case "video":
      return (
        <span className="block h-9 w-full rounded-[3px] bg-current opacity-15" />
      );
    case "form":
      return (
        <span className="flex w-full flex-col gap-[3px]">
          {Array.from({ length: shape.fields }, (_, index) => (
            <span
              key={index}
              className="block h-[7px] w-full rounded-[2px] border border-current opacity-35"
            />
          ))}
          <span className="block h-[8px] w-1/2 rounded-full bg-current opacity-90" />
        </span>
      );
    case "divider":
      return <span className="block h-px w-full bg-current opacity-30" />;
    case "spacer":
      return <span className="block w-full" style={{ height: shape.height }} />;
    case "countdown":
      return (
        <span className="flex gap-[3px] self-center">
          {[0, 1, 2, 3].map((index) => (
            <span
              key={index}
              className="block h-[10px] w-[14px] rounded-[2px] bg-current opacity-30"
            />
          ))}
        </span>
      );
    case "popup":
      return (
        <span
          className={cn(
            "h-[9px] w-[30%] rounded-full border border-current opacity-60",
            alignClass[shape.align],
          )}
        />
      );
    case "testimonial":
      return (
        <span className="flex w-full flex-col items-center gap-[3px]">
          <Lines lines={2} align="center" />
          <span className="flex items-center gap-1 opacity-60">
            <span className="block size-[7px] rounded-full bg-current" />
            <span className={cn(bar, "h-[3px] w-5")} />
          </span>
        </span>
      );
    case "faq":
      return (
        <span className="flex w-full flex-col gap-[3px]">
          {Array.from({ length: shape.rows }, (_, index) => (
            <span
              key={index}
              className="flex items-center justify-between gap-2 border-b border-current/30 pb-[2px] opacity-60"
            >
              <span
                className={cn(bar, "h-[3px]")}
                style={{ width: `${55 - (index % 3) * 8}%` }}
              />
              <span className={cn(bar, "h-[3px] w-[3px]")} />
            </span>
          ))}
        </span>
      );
    case "logos":
      return (
        <span className="flex w-full items-center justify-center gap-1.5 opacity-35">
          {Array.from({ length: shape.count }, (_, index) => (
            <span
              key={index}
              className="block h-[7px] w-[16px] rounded-[2px] bg-current"
            />
          ))}
        </span>
      );
  }
}

function WireSectionView({ wire }: { wire: WireSection }) {
  const style: CSSProperties = {
    paddingBlock: wire.paddingY,
    paddingInline: 8,
    backgroundColor: wire.background ?? undefined,
    color: wire.color ?? undefined,
  };
  return (
    <div
      className={cn(
        "w-full",
        !wire.background && "bg-white",
        !wire.color && "text-slate-900",
      )}
      style={style}
    >
      <div className="flex" style={{ gap: wire.gap }}>
        {wire.columns.map((column, index) => (
          <div key={index} className="flex min-w-0 flex-1 flex-col gap-[5px]">
            {column.map((shape, shapeIndex) => (
              <Shape key={shapeIndex} shape={shape} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * A cheap wireframe of one section. Decorative: the card that holds it carries
 * the name, so it is hidden from assistive tech.
 */
export const SectionWireframe = memo(function SectionWireframe({
  section,
  className,
}: {
  section: SiteTemplateSection;
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none overflow-hidden rounded-md border bg-white",
        className,
      )}
    >
      <WireSectionView wire={wireSection(section)} />
    </div>
  );
});

/** A cheap wireframe of a page: the first few sections, clipped. */
export const PageWireframe = memo(function PageWireframe({
  payload,
  className,
}: {
  payload: SiteTemplatePagePayload;
  className?: string;
}) {
  const sections = wirePage(payload).slice(0, 5);
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none max-h-44 overflow-hidden rounded-md border bg-white",
        className,
      )}
    >
      {sections.map((wire, index) => (
        <WireSectionView key={index} wire={wire} />
      ))}
    </div>
  );
});
