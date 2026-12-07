"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { Button } from "@systemcraft/design-system/components";
import { authClient } from "@/platform/auth/client";
import { getDashboard, getSignIn } from "./content";

export function AccountButton({
  className,
  style,
  onNavigate,
}: {
  className?: string;
  style?: CSSProperties;
  onNavigate?: () => void;
}) {
  const t = useTranslations("landing");
  const { data: session, isPending } = authClient.useSession();
  if (isPending) return null;

  const link = session ? getDashboard(t) : getSignIn(t);
  return (
    <Button
      variant="ink"
      size="pill"
      className={className}
      style={style}
      nativeButton={false}
      render={<Link href={link.href} onClick={onNavigate} />}
    >
      {link.label}
    </Button>
  );
}
