import type { TemplateThumb as Thumb } from "@systemcraft/shared";
import {
  CheckSquareIcon,
  ClockIcon,
  GitBranchIcon,
  MailIcon,
  PlayIcon,
  ZapIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A thumbnail drawn from a template's own structure (see
 * `templates-thumb.ts`). Decorative only: the card's text names the template.
 * Colours arrive as validated #rrggbb values; everything else is a layout code.
 */
export function TemplateThumb({ thumb, className }: { thumb: Thumb; className?: string }) {
  return (
    <div
      aria-hidden
      dir="ltr"
      className={cn(
        "relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-border/60 bg-gradient-to-br from-muted/70 to-muted/30",
        className,
      )}
    >
      {thumb.type === "email" ? <EmailThumb thumb={thumb} /> : null}
      {thumb.type === "page" ? <PageThumb thumb={thumb} /> : null}
      {thumb.type === "form" ? <FormThumb thumb={thumb} /> : null}
      {thumb.type === "store" ? <StoreThumb thumb={thumb} /> : null}
      {thumb.type === "workflow" ? <WorkflowThumb thumb={thumb} /> : null}
      {thumb.type === "snippet" ? <SnippetThumb thumb={thumb} /> : null}
    </div>
  );
}

const bar = "rounded-full";
const alignClass = (align?: "left" | "center" | "right") =>
  align === "center" ? "mx-auto" : align === "right" ? "ml-auto" : "";

function EmailThumb({ thumb }: { thumb: Extract<Thumb, { type: "email" }> }) {
  return (
    <div className="absolute inset-0 flex justify-center overflow-hidden px-[14%] pt-3" style={{ backgroundColor: thumb.bg ?? "#eef0f4" }}>
      <div className="w-full space-y-[5px] rounded-t-md bg-white px-3 pt-3 shadow-md ring-1 ring-black/5">
        {thumb.rows.map((row, i) => {
          const tone = row.color ?? "#94a3b8";
          switch (row.k) {
            case "h":
              return <div key={i} className={cn(bar, alignClass(row.align), row.big ? "h-[7px] w-[78%]" : "h-[5px] w-[56%]")} style={{ backgroundColor: row.color ?? "#1e293b" }} />;
            case "p":
              return (
                <div key={i} className="space-y-[3px]">
                  {Array.from({ length: row.n ?? 2 }, (_, l) => (
                    <div key={l} className={cn(bar, "h-[3px] bg-slate-300", alignClass(row.align))} style={{ width: l === (row.n ?? 2) - 1 ? "58%" : "92%" }} />
                  ))}
                </div>
              );
            case "b":
              return <div key={i} className={cn("h-[9px] w-[34%] rounded-[3px]", alignClass(row.align))} style={{ backgroundColor: tone === "#94a3b8" ? "#334155" : tone }} />;
            case "q":
              return <div key={i} className="h-[14px] rounded-[3px] border border-slate-200 bg-slate-50" />;
            case "l":
              return (
                <div key={i} className="space-y-[3px]">
                  {Array.from({ length: row.n ?? 3 }, (_, l) => (
                    <div key={l} className="flex items-center gap-1">
                      <span className="size-[3px] rounded-full bg-slate-400" />
                      <span className={cn(bar, "h-[3px] bg-slate-300")} style={{ width: `${70 - l * 8}%` }} />
                    </div>
                  ))}
                </div>
              );
            case "d":
              return <div key={i} className="h-px bg-slate-200" />;
            case "i":
              return <div key={i} className="h-[22px] rounded-[3px] bg-slate-200" />;
            case "c":
              return (
                <div key={i} className="flex gap-1">
                  {Array.from({ length: row.n ?? 2 }, (_, c) => (
                    <div key={c} className="flex-1 space-y-[3px] rounded-[3px] bg-slate-50 p-[3px] ring-1 ring-slate-200">
                      <div className={cn(bar, "h-[3px] w-[60%] bg-slate-500")} />
                      <div className={cn(bar, "h-[2px] w-[90%] bg-slate-300")} />
                      <div className={cn(bar, "h-[2px] w-[70%] bg-slate-300")} />
                    </div>
                  ))}
                </div>
              );
          }
        })}
      </div>
    </div>
  );
}

const SITE_BLOCK: Record<string, string> = { h: "h-[5px] w-[70%]", p: "h-[3px] w-[85%]", b: "h-[8px] w-[38%] rounded-[3px]", i: "h-[18px] w-full rounded-[3px]", l: "h-[4px] w-[80%]", c: "h-[10px] w-[60%] rounded-[3px]" };

function PageThumb({ thumb }: { thumb: Extract<Thumb, { type: "page" }> }) {
  return (
    <div className="absolute inset-0 flex justify-center px-[10%] pt-2">
      <div className="flex w-full flex-col overflow-hidden rounded-t-md bg-white shadow-md ring-1 ring-black/5">
        <div className="flex h-[10px] shrink-0 items-center gap-[3px] border-b border-slate-100 bg-slate-50 px-1.5">
          <span className="size-[3px] rounded-full bg-slate-300" />
          <span className="size-[3px] rounded-full bg-slate-300" />
          <span className="size-[3px] rounded-full bg-slate-300" />
        </div>
        {thumb.sections.map((section, i) => {
          const dark = Boolean(section.bg) && section.fg !== undefined;
          const ink = section.fg ?? (dark ? "#ffffff" : "#1e293b");
          return (
            <div key={i} className={cn("flex gap-2 px-2 py-[7px]", section.center && "text-center")} style={{ backgroundColor: section.bg ?? "#ffffff" }}>
              {Array.from({ length: section.cols }, (_, col) => {
                const blocks = section.cols === 1 ? section.blocks : section.blocks.filter((_, idx) => idx % section.cols === col);
                return (
                  <div key={col} className={cn("flex flex-1 flex-col gap-[3px]", section.center && "items-center")}>
                    {blocks.map((code, idx) =>
                      code === "f" ? (
                        <div key={idx} className="w-full space-y-[2px] rounded-[3px] bg-white/90 p-[3px] ring-1 ring-black/10">
                          <div className="h-[3px] rounded bg-slate-300" />
                          <div className="h-[3px] rounded bg-slate-300" />
                          <div className="h-[5px] w-1/2 rounded-[2px] bg-slate-700" />
                        </div>
                      ) : code === "t" ? (
                        <div key={idx} className="w-[80%] space-y-[2px] rounded-[3px] bg-white/80 p-[3px] ring-1 ring-black/5">
                          <div className="h-[3px] rounded bg-slate-300" />
                          <div className="h-[2px] w-1/2 rounded bg-slate-400" />
                        </div>
                      ) : code === "q" ? (
                        <div key={idx} className="w-full space-y-[2px]">
                          {[0, 1, 2].map((n) => <div key={n} className="h-[4px] rounded-[2px] bg-slate-200" />)}
                        </div>
                      ) : (
                        <div
                          key={idx}
                          className={cn(bar, SITE_BLOCK[code] ?? SITE_BLOCK["p"])}
                          style={{ backgroundColor: code === "b" ? (dark ? "#ffffff" : "#2563eb") : code === "h" ? ink : dark ? `${ink}99` : "#cbd5e1", opacity: code === "p" ? 0.8 : 1 }}
                        />
                      ),
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FormThumb({ thumb }: { thumb: Extract<Thumb, { type: "form" }> }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center px-[18%] py-3">
      <div className="w-full space-y-[5px] rounded-lg bg-white p-2.5 shadow-md ring-1 ring-black/5">
        {thumb.slides > 1 ? (
          <div className="flex gap-[3px]">
            {Array.from({ length: thumb.slides }, (_, i) => (
              <span key={i} className={cn("h-[3px] flex-1 rounded-full", i === 0 ? "bg-blue-500" : "bg-slate-200")} />
            ))}
          </div>
        ) : null}
        {thumb.fields.map((field, i) => (
          <div key={i} className="space-y-[2px]">
            <div className="h-[3px] w-[30%] rounded-full bg-slate-400" />
            {field === "check" ? (
              <div className="flex items-center gap-1">
                <CheckSquareIcon className="size-[8px] text-blue-500" />
                <div className="h-[3px] w-[55%] rounded-full bg-slate-300" />
              </div>
            ) : (
              <div className={cn("rounded-[3px] border border-slate-200 bg-slate-50", field === "area" ? "h-[14px]" : "h-[8px]")} />
            )}
          </div>
        ))}
        <div className="h-[9px] w-[46%] rounded-[3px] bg-slate-800" />
      </div>
    </div>
  );
}

function StoreThumb({ thumb }: { thumb: Extract<Thumb, { type: "store" }> }) {
  const count = Math.min(6, thumb.products);
  const tints = ["#dbeafe", "#fde68a", "#fecdd3", "#bbf7d0", "#e9d5ff", "#fed7aa"];
  return (
    <div className="absolute inset-0 flex justify-center px-[10%] pt-2">
      <div className="w-full space-y-2 rounded-t-md bg-white p-2 shadow-md ring-1 ring-black/5">
        <div className="flex items-center justify-between">
          <div className="h-[5px] w-[28%] rounded-full bg-slate-700" />
          <div className="size-[8px] rounded-full bg-slate-300" />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className="space-y-[3px]">
              <div className="aspect-square rounded-[4px]" style={{ backgroundColor: tints[i % tints.length] }} />
              <div className="h-[3px] w-[80%] rounded-full bg-slate-400" />
              <div className="h-[3px] w-[40%] rounded-full bg-blue-400" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function WorkflowThumb({ thumb }: { thumb: Extract<Thumb, { type: "workflow" }> }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-0 px-[14%] py-2">
      {thumb.steps.map((step, i) => {
        const Icon = step.k === "trigger" ? ZapIcon : step.k === "wait" ? ClockIcon : step.k === "branch" ? GitBranchIcon : MailIcon;
        return (
          <div key={i} className="flex w-full flex-col items-center">
            {i > 0 ? <span className="h-[5px] w-px bg-slate-300" /> : null}
            <div
              className={cn(
                "flex w-[88%] items-center gap-1.5 rounded-md px-1.5 py-[3px] text-[8px] leading-tight font-medium shadow-sm ring-1",
                step.k === "trigger" ? "bg-blue-600 text-white ring-blue-700/30" : step.k === "branch" ? "bg-amber-50 text-amber-900 ring-amber-200" : "bg-white text-slate-700 ring-black/5",
                step.k === "wait" && "border-dashed",
              )}
            >
              <Icon className="size-[9px] shrink-0 opacity-80" />
              <span className="truncate">{step.label}</span>
            </div>
          </div>
        );
      })}
      {thumb.more > 0 ? <span className="mt-[2px] text-[8px] font-medium text-muted-foreground">+{thumb.more}</span> : null}
    </div>
  );
}

function SnippetThumb({ thumb }: { thumb: Extract<Thumb, { type: "snippet" }> }) {
  if (thumb.email) {
    return (
      <div className="absolute inset-0 flex items-center justify-center px-[14%] py-3">
        <div className="w-full space-y-1.5 rounded-lg bg-white p-2.5 shadow-md ring-1 ring-black/5">
          <div className="flex items-center gap-1.5">
            <MailIcon className="size-[9px] text-blue-500" />
            <span className="truncate text-[8px] font-semibold text-slate-800">{thumb.subject}</span>
          </div>
          <div className="h-px bg-slate-100" />
          <p className="line-clamp-4 text-[7px] leading-[1.35] text-slate-500">{thumb.text}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="absolute inset-0 flex flex-col justify-center gap-1.5 px-[12%] py-3">
      <div className="ml-auto flex max-w-[70%] items-center gap-1 rounded-xl rounded-br-sm bg-muted-foreground/10 px-2 py-1">
        <PlayIcon className="size-[7px] text-slate-400" />
        <span className="h-[3px] w-10 rounded-full bg-slate-300" />
      </div>
      <div className="max-w-[82%] rounded-xl rounded-bl-sm bg-blue-600 px-2 py-1.5 shadow-sm">
        <p className="line-clamp-4 text-[7.5px] leading-[1.35] text-white">{thumb.text}</p>
      </div>
    </div>
  );
}
