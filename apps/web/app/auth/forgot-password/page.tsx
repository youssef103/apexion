import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { requireViewer } from "@/platform/auth/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("meta.forgotPassword") };
}

export default async function ForgotPasswordPage() {
  await requireViewer(["signed-out"]);
  return <ForgotPasswordForm />;
}
