import type { ConversationState } from "@systemcraft/shared";
import { Badge } from "@systemcraft/design-system/components";
import { stateLabel } from "@/features/inbox/lib/format";
import { cn } from "@/lib/utils";

function variantFor(state: ConversationState) {
  switch (state) {
    case "waiting":
      return "default";
    case "ai":
      return "secondary";
    case "human":
      return "outline";
    case "closed":
      return "ghost";
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled state: ${String(unhandled)}`);
    }
  }
}

/**
 * `waiting` is the only filled badge, in the accent color, so what needs the
 * owner stands out without adding hues.
 */
export function StateBadge({
  state,
  className,
}: {
  state: ConversationState;
  className?: string;
}) {
  return (
    <Badge
      variant={variantFor(state)}
      className={cn(state === "closed" && "text-muted-foreground", className)}
    >
      {stateLabel(state)}
    </Badge>
  );
}
