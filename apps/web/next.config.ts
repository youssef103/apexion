import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Next.js needs inline scripts and styles, and React's development tooling
// needs eval. Everything else is locked to the app's own origin and HTTPS
// endpoints (storage uploads, realtime sockets, Neon Auth).
const nextConfig: NextConfig = {
  // typedRoutes: true,
  transpilePackages: [
    "@systemcraft/shared",
    "@systemcraft/db",
    "@systemcraft/design-system",
  ],
  // imapflow and nodemailer open sockets and load their logger at runtime;
  // they run from node_modules instead of being bundled.
  serverExternalPackages: [
    "@prisma/orm-postgres",
    "pg",
    "imapflow",
    "nodemailer",
  ],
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
        // CSP is set in proxy.ts so each response can carry a script nonce.
        // Published Sites snapshots set their own policy in the route handler.
        // Media preview is framed by the dashboard dialog, so it sets its own
        // same-origin framing headers instead of this deny rule.
        source: "/((?!s/|api/media/).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(self), geolocation=(), payment=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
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
      {
        // The calendar widget loader is pasted as a fixed URL too.
        source: "/calendar-embed.js",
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
