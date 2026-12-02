import Link from "next/link";
import { Button } from "@systemcraft/design-system/components";
import { routes } from "@/lib/routes";

/** Honest denial state, used when a viewer lacks the agency or capability. */
export function PermissionDenied({
  title = "You don't have access",
  description,
}: {
  title?: string;
  description: string;
}) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-start gap-4 px-4 py-16">
      <h1 className="font-display text-2xl tracking-[-0.03em]">{title}</h1>
      <p className="text-sm text-muted-foreground">{description}</p>
      <Button
        variant="outline"
        nativeButton={false}
        render={<Link href={routes.dashboard} />}
      >
        Back to dashboard
      </Button>
    </div>
  );
}
