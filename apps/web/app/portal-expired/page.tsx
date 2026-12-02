import Link from "next/link";
import { Button, Card } from "@systemcraft/design-system/components";

import { LogoMark } from "@/components/brand/logo-mark";

export default function PortalExpiredPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/20 px-4">
      <div className="flex w-full max-w-md flex-col items-center gap-6">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-foreground text-background [--logo-dots:var(--background)]">
            <LogoMark className="size-5" />
          </span>
          <span className="font-display text-lg tracking-[-0.02em]">
            systemcraft
          </span>
        </div>
        <Card className="w-full p-6 text-center">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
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
    </main>
  );
}
