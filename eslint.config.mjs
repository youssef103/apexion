import path from "node:path";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

/**
 * Feature boundaries. A feature is reachable from outside only through its
 * public entry points: `@/features/<name>` (client-safe barrel),
 * `@/features/<name>/server` (server barrel) and the listed extras. Anything
 * deeper is blocked everywhere except inside the owning feature's own files.
 */
const features = [
  { dir: "emails", label: "emails" },
  { dir: "agent-config", label: "agent config" },
  { dir: "workflows", label: "workflows", extra: ["dispatch", "navigation"] },
  { dir: "crm/opportunities", label: "CRM opportunities" },
  { dir: "crm/pipeline", label: "CRM pipeline" },
  { dir: "crm/contacts", label: "CRM contacts" },
  { dir: "crm/companies", label: "CRM companies" },
  { dir: "crm/tasks", label: "CRM tasks" },
  { dir: "crm/import", label: "CRM import" },
  { dir: "crm/merge", label: "CRM merge" },
  { dir: "crm/smart-lists", label: "CRM smart lists" },
  { dir: "crm/custom-fields", label: "CRM custom fields" },
  { dir: "crm/audit", label: "CRM audit" },
  { dir: "crm/shared", label: "shared CRM code" },
  {
    dir: "appointments",
    label: "appointments",
    extra: ["booking", "public-booking"],
  },
  { dir: "calendar-widgets", label: "calendar widgets", extra: ["embed"] },
  { dir: "inbox", label: "inbox", extra: ["realtime"] },
  { dir: "knowledge", label: "knowledge", extra: ["realtime", "helpers"] },
  { dir: "mailboxes", label: "mailboxes", extra: ["send", "oauth"] },
];

function boundaryPatterns(list) {
  return list.map(({ dir, label, extra = [] }) => ({
    // `/**` also covers `<dir>/server/<anything>`; the negations re-allow the
    // exact entry points only.
    group: [
      `@/features/${dir}/**`,
      `!@/features/${dir}/server`,
      ...extra.map((name) => `!@/features/${dir}/${name}`),
    ],
    message: `Import ${label} only through @/features/${dir} (or its /server entry).`,
  }));
}

/**
 * Dashboard-area code must link with the locale-aware `Link` from
 * `@/i18n/navigation`: plain `next/link` emits unprefixed hrefs such as
 * `/dashboard/crm`, which drops an explicit `/ar` URL back to the saved locale.
 * Files that build hrefs with `localizedHref` are the exception.
 */
const linkScope = [
  "apps/web/app/dashboard/**/*",
  "apps/web/components/{dashboard,reports,settings,sites,widget-settings,notifications}/**/*",
  "apps/web/features/**/*",
];
const linkExempt = [
  "apps/web/components/dashboard/command-palette.tsx",
  "apps/web/components/dashboard/dashboard-screen.tsx",
  "apps/web/components/dashboard/nav-main.tsx",
  "apps/web/components/dashboard/notification-bell.tsx",
  "apps/web/components/dashboard/page-title.tsx",
  "apps/web/components/notifications/notifications-screen.tsx",
  "apps/web/features/workflows/components/workflow-builder-sections.tsx",
  "apps/web/features/workflows/components/workflows-subnav.tsx",
];
const localeLinkPath = {
  name: "next/link",
  message:
    "Use `Link` from @/i18n/navigation so hrefs keep the locale (or build the href with localizedHref and add the file to linkExempt).",
};

function featureBoundaryConfigs() {
  const rule = (list, banLink) => ({
    "no-restricted-imports": [
      "error",
      {
        patterns: boundaryPatterns(list),
        ...(banLink ? { paths: [localeLinkPath] } : {}),
      },
    ],
  });
  const nonFeature = features.map(({ dir }) => `apps/web/features/${dir}/**`);
  return [
    // Files outside every feature.
    {
      files: ["apps/web/**/*"],
      ignores: nonFeature,
      rules: rule(features, false),
    },
    {
      files: linkScope.filter((glob) => !glob.includes("/features/")),
      ignores: [...nonFeature, ...linkExempt],
      rules: rule(features, true),
    },
    // Each feature: may import its own files, nothing deep in the others.
    ...features.flatMap((owner) => {
      const own = `apps/web/features/${owner.dir}`;
      const others = features.filter((f) => f !== owner);
      const exempt = linkExempt.filter((file) => file.startsWith(`${own}/`));
      return [
        {
          files: [`${own}/**/*`],
          ignores: exempt,
          rules: rule(others, true),
        },
        ...(exempt.length > 0
          ? [{ files: exempt, rules: rule(others, false) }]
          : []),
      ];
    }),
    // Exempt files outside features that sit inside the link scope.
    {
      files: linkExempt.filter((file) => !file.includes("/features/")),
      rules: rule(features, false),
    },
  ].filter(Boolean);
}

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    settings: {
      next: { rootDir: path.join(import.meta.dirname, "apps/web") },
      react: { version: "19" },
    },
  },
  ...featureBoundaryConfigs(),
  prettier,
  globalIgnores([
    "**/node_modules/**",
    "**/.next/**",
    "**/out/**",
    "**/build/**",
    "**/dist/**",
    "**/next-env.d.ts",
    "packages/db/src/prisma/contract.d.ts",
    "packages/db/migrations/**",
    "apps/web/public/embed.js",
    "apps/web/playwright-report/**",
    "**/.wrangler/**",
    "apps/realtime/worker-configuration.d.ts",
  ]),
]);
