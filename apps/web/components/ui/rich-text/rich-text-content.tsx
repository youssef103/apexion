import { richValueToHtml } from "@/lib/rich-text/rich-text";
import { cn } from "@/lib/utils";

/**
 * Renders a stored rich value: editor HTML, or legacy plain text (shown as
 * paragraphs). Stored HTML can come from any member, an import or the API, so
 * it is always re-serialised through the allowlist sanitizer.
 */
export function RichTextContent({
  html,
  className,
}: {
  html: string;
  className?: string;
}) {
  return (
    <div
      dir="auto"
      className={cn(
        "rich-text-prose text-sm break-words [&_a]:text-primary [&_a]:underline [&_blockquote]:border-s-2 [&_blockquote]:ps-3 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:ps-5 [&_p]:my-1 [&_ul]:list-disc [&_ul]:ps-5",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: richValueToHtml(html) }}
    />
  );
}
