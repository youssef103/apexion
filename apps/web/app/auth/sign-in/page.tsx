import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { type SignInNotice, SignInForm } from "@/components/auth/sign-in-form";
import { requireViewer } from "@/platform/auth/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("meta.signIn") };
}

// Better Auth's magic-link errors. Anything else on `error` came from Google.
const LINK_ERRORS = new Set([
  "INVALID_TOKEN",
  "EXPIRED_TOKEN",
  "ATTEMPTS_EXCEEDED",
]);

function noticeFor(error: unknown, reset: unknown): SignInNotice | null {
  if (typeof error === "string" && error) {
    return LINK_ERRORS.has(error.toUpperCase())
      ? "link-failed"
      : "sign-in-failed";
  }
  return reset === "1" ? "password-reset" : null;
}

export default async function SignInPage({
  searchParams,
}: PageProps<"/auth/sign-in">) {
  await requireViewer(["signed-out"]);
  const { error, reset } = await searchParams;
  const notice = noticeFor(error, reset);
  return <SignInForm key={notice ?? "none"} notice={notice} />;
}
