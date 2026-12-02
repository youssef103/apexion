import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LogoMark } from "@/components/brand/logo-mark";
import { AccountButton } from "./account-button";

export async function SiteHeader() {
  const t = await getTranslations("landing");

  return (
    <header className="relative z-60 flex w-full max-w-[720px] shrink-0 animate-slide-down items-center justify-between gap-[clamp(18px,2.8vw,28px)] motion-reduce:animate-none">
      <Link
        href="/"
        aria-label={t("homeAriaLabel")}
        className="grid size-12 shrink-0 place-items-center rounded-full bg-white text-black shadow-soft transition-transform duration-300 ease-out-expo outline-none hover:scale-104 focus-visible:ring-3 focus-visible:ring-white/50 nav:size-[clamp(40px,4.4vw,46px)]"
      >
        <LogoMark className="size-[72%]" />
      </Link>

      <AccountButton />
    </header>
  );
}
