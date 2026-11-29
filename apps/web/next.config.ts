import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Next.js needs inline scripts and styles, and React's development tooling
// needs eval. Everything else is locked to the app's own origin and HTTPS
// endpoints (storage uploads, realtime sockets, Neon Auth).
const isDevelopment = process.env.NODE_ENV !== "production";
const APP_CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss:",
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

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
          { key: "Content-Security-Policy", value: APP_CSP },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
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
    ];
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
