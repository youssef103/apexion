import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@systemcraft/design-system/components";
import { cn } from "@/lib/utils";

export function WidgetAvatar({
  name,
  src,
  className,
}: {
  name: string;
  src: string;
  className?: string;
}) {
  return (
    <Avatar aria-hidden className={cn("size-7", className)}>
      <AvatarImage src={src} alt="" />
      <AvatarFallback className="text-xs text-foreground">
        {name.trim().charAt(0).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}
