import { sourceFileExtension, type SourceKind } from "@systemcraft/shared";
import {
  FileTextIcon,
  FileIcon,
  GlobeIcon,
  LinkIcon,
  MessageCircleQuestionIcon,
  TableIcon,
  TextIcon,
} from "lucide-react";

/** A small icon that tells the owner what kind of source a row is. */
export function SourceTypeIcon({
  kind,
  name,
}: {
  kind: SourceKind;
  name: string;
}) {
  const extension = kind === "file" ? sourceFileExtension(name) : null;
  const icon = (() => {
    switch (kind) {
      case "crawl":
        return <GlobeIcon className="size-4" aria-hidden />;
      case "faq":
        return <MessageCircleQuestionIcon className="size-4" aria-hidden />;
      case "table":
        return <TableIcon className="size-4" aria-hidden />;
      case "rich_text":
        return <FileTextIcon className="size-4" aria-hidden />;
      case "link":
        return <LinkIcon className="size-4" aria-hidden />;
      case "file":
      case "text":
        return <TextIcon className="size-4" aria-hidden />;
      default: {
        const unreachable: never = kind;
        return unreachable;
      }
    }
  })();

  return (
    <span className="relative grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
      {extension ? (
        <>
          <FileIcon className="size-5" strokeWidth={1.5} aria-hidden />
          <span className="absolute bottom-1 rounded-[3px] bg-foreground px-1 text-[8px] leading-3 font-semibold text-background">
            {extension.slice(1)}
          </span>
        </>
      ) : (
        icon
      )}
    </span>
  );
}
