import type { ComponentProps } from "react";
import { Streamdown, type ExtraProps } from "streamdown";

/**
 * Remote images in model or visitor text are never fetched: a loaded URL can
 * carry conversation data out in its query string. The alt text stays visible.
 */
function TextOnlyImage({ alt }: ComponentProps<"img"> & ExtraProps) {
  return alt ? (
    <span className="text-muted-foreground italic">[{alt}]</span>
  ) : null;
}

export function SafeStreamdown(props: ComponentProps<typeof Streamdown>) {
  return (
    <Streamdown
      {...props}
      components={{ ...props.components, img: TextOnlyImage }}
    />
  );
}
