import type { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { Route } from "next";
import { BookOpenIcon, ShieldCheckIcon, UserRoundIcon } from "lucide-react";

export type Translator = ReturnType<typeof useTranslations>;

export type NavLink = { label: string; href: Route };

export type TrustLogo = { label: string; icon: ReactNode };

export type Stat = {
  glyph: string;
  value: number;
  suffix: string;
  decimals: number;
  label: string;
};

export function getNavLinks(t: Translator): NavLink[] {
  return [
    { label: t("nav.dashboard"), href: "/" },
    { label: t("nav.product"), href: "#product" },
    { label: t("nav.howItWorks"), href: "#how-it-works" },
    { label: t("nav.contact"), href: "#contact" },
  ];
}

export function getSignIn(t: Translator): NavLink {
  return { label: t("signIn"), href: "/auth/sign-in" };
}

export function getDashboard(t: Translator): NavLink {
  return { label: t("dashboard"), href: "/dashboard" };
}

export function getTrust(t: Translator): { label: string; logos: TrustLogo[] } {
  return {
    label: t("trust.label"),
    logos: [
      { label: t("trust.knowledgeBase"), icon: <BookOpenIcon /> },
      { label: t("trust.declinesOffTopic"), icon: <ShieldCheckIcon /> },
      { label: t("trust.handsOff"), icon: <UserRoundIcon /> },
    ],
  };
}

export function getHero(t: Translator) {
  return {
    headline: [t("hero.line1"), t("hero.line2")],
    subhead: t("hero.subhead"),
    cta: { label: t("hero.cta"), href: "/auth/sign-up" as Route },
  };
}

export function getAuthShowcase(t: Translator) {
  return {
    headline: [t("showcase.line1"), t("showcase.line2")],
    subhead: t("showcase.subhead"),
  };
}

const statData = [
  {
    glyph: "<",
    value: 10,
    decimals: 0,
    suffix: null,
    labelKey: "stats.fromSignup",
  },
  {
    glyph: "%",
    value: 100,
    decimals: 0,
    suffix: "%",
    labelKey: "stats.classified",
  },
  {
    glyph: "*",
    value: 24,
    decimals: 0,
    suffix: "/7",
    labelKey: "stats.answers",
  },
  {
    glyph: "#",
    value: 1,
    decimals: 0,
    suffix: "",
    labelKey: "stats.snippet",
  },
] as const;

export const statCounts = statData.map(({ value, decimals }) => ({
  value,
  decimals,
}));

export function getStats(t: Translator): Stat[] {
  return statData.map((stat) => ({
    glyph: stat.glyph,
    value: stat.value,
    decimals: stat.decimals,
    suffix: stat.suffix ?? t("stats.minSuffix"),
    label: t(stat.labelKey),
  }));
}

export const backgroundVideoUrl =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260809_012548_ef22562c-c0ae-4816-ad9d-f8922af4e6a7.mp4";
