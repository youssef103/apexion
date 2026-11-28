import Link from "next/link";
import { Button, Card } from "@systemcraft/design-system/components";

export default function PortalExpiredPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted/20 px-4">
      <Card className="w-full max-w-md p-6 text-center">
        <h1 className="font-display text-2xl tracking-[-0.04em]">
          This link has expired
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Ask the workspace owner for a new Client Portal invite link.
        </p>
        <Button
          className="mt-5"
          render={<Link href="/" />}
          nativeButton={false}
        >
          Go to homepage
        </Button>
      </Card>
    </div>
  );
}
