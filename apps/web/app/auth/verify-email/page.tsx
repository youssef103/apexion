import { emailSchema } from "@systemcraft/shared";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";
import { requireViewer } from "@/platform/auth/viewer";
import { routes } from "@/lib/routes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("meta.verifyEmail") };
}

export default async function VerifyEmailPage({
  searchParams,
}: PageProps<"/auth/verify-email">) {
  const viewer = await requireViewer(["signed-out", "unverified"]);
  const { email: queryEmail } = await searchParams;
  const parsed = emailSchema.safeParse(queryEmail);
  const email =
    viewer.status === "unverified"
      ? viewer.email
      : parsed.success
        ? parsed.data
        : null;

  if (!email) {
    redirect(routes.signUp);
  }

  return (
    <VerifyEmailForm
      key={email}
      email={email}
      signedIn={viewer.status === "unverified"}
    />
  );
}
