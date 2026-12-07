import path from "node:path";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    settings: {
      next: { rootDir: path.join(import.meta.dirname, "apps/web") },
      react: { version: "19" },
    },
  },
  {
    files: ["apps/web/**/*"],
    ignores: [
      "apps/web/features/emails/**",
      "apps/web/features/agent-config/**",
      "apps/web/features/workflows/**",
      "apps/web/features/crm/opportunities/**",
      "apps/web/features/crm/pipeline/**",
      "apps/web/features/crm/contacts/**",
      "apps/web/features/crm/companies/**",
      "apps/web/features/crm/tasks/**",
      "apps/web/features/crm/import/**",
      "apps/web/features/crm/merge/**",
      "apps/web/features/crm/smart-lists/**",
      "apps/web/features/crm/custom-fields/**",
      "apps/web/features/crm/audit/**",
      "apps/web/features/crm/shared/**",
      "apps/web/features/appointments/**",
      "apps/web/features/inbox/**",
      "apps/web/features/knowledge/**",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/features/emails/*", "!@/features/emails/server"],
              message: "Import emails through @/features/emails.",
            },
            {
              group: ["@/features/agent-config/*", "!@/features/agent-config/server"],
              message: "Import agent config through @/features/agent-config.",
            },
            {
              group: ["@/features/workflows/*", "!@/features/workflows/server"],
              message: "Import workflows through @/features/workflows.",
            },
            {
              group: ["@/features/crm/opportunities/*", "!@/features/crm/opportunities/server"],
              message: "Import CRM opportunities through @/features/crm/opportunities.",
            },
            {
              group: ["@/features/crm/pipeline/*", "!@/features/crm/pipeline/server"],
              message: "Import CRM pipeline through @/features/crm/pipeline.",
            },
            {
              group: ["@/features/crm/contacts/*", "!@/features/crm/contacts/server"],
              message: "Import CRM contacts through @/features/crm/contacts.",
            },
            {
              group: ["@/features/crm/companies/*", "!@/features/crm/companies/server"],
              message: "Import CRM companies through @/features/crm/companies.",
            },
            {
              group: ["@/features/crm/tasks/*", "!@/features/crm/tasks/server"],
              message: "Import CRM tasks through @/features/crm/tasks.",
            },
            {
              group: ["@/features/crm/import/*", "!@/features/crm/import/server"],
              message: "Import CRM import through @/features/crm/import.",
            },
            {
              group: ["@/features/crm/merge/*", "!@/features/crm/merge/server"],
              message: "Import CRM merge through @/features/crm/merge.",
            },
            {
              group: ["@/features/crm/smart-lists/*", "!@/features/crm/smart-lists/server"],
              message: "Import CRM smart lists through @/features/crm/smart-lists.",
            },
            {
              group: ["@/features/crm/custom-fields/*", "!@/features/crm/custom-fields/server"],
              message: "Import CRM custom fields through @/features/crm/custom-fields.",
            },
            {
              group: ["@/features/crm/audit/*", "!@/features/crm/audit/server"],
              message: "Import CRM audit through @/features/crm/audit.",
            },
            {
              group: ["@/features/crm/shared/*", "!@/features/crm/shared/server"],
              message: "Import shared CRM code through @/features/crm/shared.",
            },
            {
              group: ["@/features/appointments/*", "!@/features/appointments/server"],
              message: "Import appointments through @/features/appointments.",
            },
            {
              group: ["@/features/inbox/*", "!@/features/inbox/server"],
              message: "Import inbox through @/features/inbox.",
            },
            {
              group: ["@/features/knowledge/*", "!@/features/knowledge/server"],
              message: "Import knowledge through @/features/knowledge.",
            },
          ],
        },
      ],
    },
  },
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
