import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { requireViewer } from "@/platform/auth/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("meta.signUp") };
}

export default async function SignUpPage() {
  await requireViewer(["signed-out"]);
  return <SignUpForm />;
}
