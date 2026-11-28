import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  // typedRoutes: true,
  transpilePackages: [
    "@systemcraft/shared",
    "@systemcraft/db",
    "@systemcraft/design-system",
  ],
  serverExternalPackages: ["@prisma/orm-postgres", "pg"],
  // Only user-facing page trees are localized. Endpoints and iframe/public
  // permalinks keep their stable unprefixed URLs.
  async rewrites() {
    const pages = [
      "dashboard/:path*",
      "auth/:path*",
      "agency/:path*",
      "superadmin/:path*",
      "portal/:path*",
      "portal-expired",
      "booking",
    ];
    return [
      { source: "/en", destination: "/" },
      { source: "/ar", destination: "/" },
      ...["en", "ar"].flatMap((locale) =>
        pages.map((page) => ({
          source: `/${locale}/${page}`,
          destination: `/${page}`,
        })),
      ),
    ];
  },
  async headers() {
    return [
      {
        // The widget route sets its own frame-ancestors from the allowed domains (proxy.ts),
        // and published Sites snapshots set a stricter per-response CSP in their route handler.
        source: "/((?!widget/|s/).*)",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
      {
        // Customers paste a fixed URL, so updates must reach them quickly.
        source: "/embed.js",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=300, stale-while-revalidate=86400",
          },
        ],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
