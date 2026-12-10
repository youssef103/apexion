import { defineConfig } from "@neon/config/v1";

// Function env is baked in at deploy time; load it with
// `neon deploy --env apps/web/.env.local`.
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is not set. Deploy with --env apps/web/.env.local.`,
    );
  }
  return value;
}

const uploadsBucket = process.env["STORAGE_UPLOADS_BUCKET"] ?? "uploads";
// Conversation attachments have their own bucket: the uploads bucket has a
// source-ingest trigger on `workspaces/`, which must never see chat files.
const attachmentsBucket =
  process.env["STORAGE_ATTACHMENTS_BUCKET"] ?? "attachments";

export default defineConfig({
  auth: true,
  aiGateway: true,
  functions: {
    jobs: {
      name: "systemcraft jobs",
      source: "./apps/functions/src/index.ts",
      env: {
        FUNCTIONS_SECRET: requireEnv("FUNCTIONS_SECRET"),
        NEXT_PUBLIC_APP_URL: process.env["NEXT_PUBLIC_APP_URL"] ?? "",
        ...(process.env["VISITOR_TOKEN_SECRET"]
          ? { VISITOR_TOKEN_SECRET: process.env["VISITOR_TOKEN_SECRET"] }
          : {}),
        REALTIME_URL: process.env["REALTIME_URL"] ?? "",
        REALTIME_PUBLISH_SECRET: requireEnv("REALTIME_PUBLISH_SECRET"),
        STORAGE_UPLOADS_BUCKET: uploadsBucket,
      },
      dev: { port: 8788 },
    },
    agent: {
      name: "systemcraft agent",
      source: "./apps/functions/src/agent.ts",
    },
  },
  buckets: {
    [uploadsBucket]: {},
    [attachmentsBucket]: {},
    "profile-images": { access: "public_read" },
  },
  triggers: {
    "source-uploaded": {
      type: "storage_object_created",
      function: "jobs",
      bucket: uploadsBucket,
      prefix: "workspaces/",
      functionPath: "/triggers/source-uploaded",
    },
    "auto-close": {
      type: "schedule",
      function: "jobs",
      cron: "*/15 * * * *",
      functionPath: "/triggers/auto-close",
    },
    "bulk-jobs": {
      type: "schedule",
      function: "jobs",
      cron: "* * * * *",
      functionPath: "/triggers/bulk-jobs",
    },
    workflows: {
      type: "schedule",
      function: "jobs",
      cron: "* * * * *",
      functionPath: "/triggers/workflows",
    },
    // New mail in, campaign batches out, booking reminders: the web app does
    // the work (it holds the mailbox credentials); this only wakes it.
    mailboxes: {
      type: "schedule",
      function: "jobs",
      cron: "* * * * *",
      functionPath: "/triggers/mailboxes",
    },
    // Social planner publish queue, RSS and metrics. The single scheduler for
    // it: there is deliberately no Vercel cron, or posts would be claimed twice.
    social: {
      type: "schedule",
      function: "jobs",
      cron: "* * * * *",
      functionPath: "/triggers/social",
    },
    // Approves affiliate commissions whose hold period has elapsed.
    affiliates: {
      type: "schedule",
      function: "jobs",
      cron: "*/5 * * * *",
      functionPath: "/triggers/affiliates",
    },
    // Batch, RSS, Smart Send, A/B and automatic resend-to-unopened sends of
    // email campaigns the owner activated. The only scheduler for them, so a
    // campaign is never claimed by two schedulers.
    // Deletes audit events past each workspace's retention (default 30 days).
    "audit-log-cleanup": {
      type: "schedule",
      function: "jobs",
      cron: "17 * * * *",
      functionPath: "/triggers/audit-log-cleanup",
    },
    "email-dispatch": {
      type: "schedule",
      function: "jobs",
      cron: "*/5 * * * *",
      functionPath: "/triggers/email-dispatch",
    },
  },
  preview: {
    realtime: true,
  },
});
