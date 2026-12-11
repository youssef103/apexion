import "server-only";

/**
 * Every server-side environment variable the web app reads, in one place.
 *
 * Each property reads `process.env` when accessed, so a changed or stubbed
 * variable is picked up on the next read. `NODE_ENV` and `NEXT_PUBLIC_*` stay
 * as literal `process.env` reads because Next.js inlines them into the client
 * bundle by name.
 */
export const env = {
  get AWS_ACCESS_KEY_ID(): string | undefined {
    return process.env["AWS_ACCESS_KEY_ID"];
  },
  get AWS_ENDPOINT_URL_S3(): string | undefined {
    return process.env["AWS_ENDPOINT_URL_S3"];
  },
  get AWS_REGION(): string | undefined {
    return process.env["AWS_REGION"];
  },
  get AWS_S3_FORCE_PATH_STYLE(): string | undefined {
    return process.env["AWS_S3_FORCE_PATH_STYLE"];
  },
  get AWS_SECRET_ACCESS_KEY(): string | undefined {
    return process.env["AWS_SECRET_ACCESS_KEY"];
  },
  get AGENT_CONFIG_SECRET(): string | undefined {
    return process.env["AGENT_CONFIG_SECRET"];
  },
  get AI_GATEWAY_API_KEY(): string | undefined {
    return process.env["AI_GATEWAY_API_KEY"];
  },
  get AI_PROVIDER_ALLOWED_ORIGINS(): string | undefined {
    return process.env["AI_PROVIDER_ALLOWED_ORIGINS"];
  },
  get FUNCTIONS_SECRET(): string | undefined {
    return process.env["FUNCTIONS_SECRET"];
  },
  get FUNCTIONS_URL(): string | undefined {
    return process.env["FUNCTIONS_URL"];
  },
  get GOOGLE_OAUTH_CLIENT_ID(): string | undefined {
    return process.env["GOOGLE_OAUTH_CLIENT_ID"];
  },
  get GOOGLE_OAUTH_CLIENT_SECRET(): string | undefined {
    return process.env["GOOGLE_OAUTH_CLIENT_SECRET"];
  },
  get GOOGLE_OAUTH_REDIRECT_URI(): string | undefined {
    return process.env["GOOGLE_OAUTH_REDIRECT_URI"];
  },
  /** Pub/Sub topic Gmail publishes mailbox changes to, like projects/<id>/topics/<name>. */
  get GOOGLE_PUBSUB_TOPIC(): string | undefined {
    return process.env["GOOGLE_PUBSUB_TOPIC"];
  },
  /** Shared token in the Pub/Sub push endpoint URL that proves a push came from our subscription. */
  get GOOGLE_PUBSUB_VERIFICATION_TOKEN(): string | undefined {
    return process.env["GOOGLE_PUBSUB_VERIFICATION_TOKEN"];
  },
  get MICROSOFT_OAUTH_CLIENT_ID(): string | undefined {
    return process.env["MICROSOFT_OAUTH_CLIENT_ID"];
  },
  get MICROSOFT_OAUTH_CLIENT_SECRET(): string | undefined {
    return process.env["MICROSOFT_OAUTH_CLIENT_SECRET"];
  },
  get MICROSOFT_OAUTH_REDIRECT_URI(): string | undefined {
    return process.env["MICROSOFT_OAUTH_REDIRECT_URI"];
  },
  /** Yahoo developer app for Yahoo Mail mailboxes; needs Yahoo's approved mail-w access. */
  get YAHOO_OAUTH_CLIENT_ID(): string | undefined {
    return process.env["YAHOO_OAUTH_CLIENT_ID"];
  },
  get YAHOO_OAUTH_CLIENT_SECRET(): string | undefined {
    return process.env["YAHOO_OAUTH_CLIENT_SECRET"];
  },
  /** Social Planner developer apps; a network without its pair shows as not configured. */
  get META_APP_ID(): string | undefined {
    return process.env["META_APP_ID"];
  },
  get META_APP_SECRET(): string | undefined {
    return process.env["META_APP_SECRET"];
  },
  get THREADS_APP_ID(): string | undefined {
    return process.env["THREADS_APP_ID"];
  },
  get THREADS_APP_SECRET(): string | undefined {
    return process.env["THREADS_APP_SECRET"];
  },
  get LINKEDIN_SOCIAL_CLIENT_ID(): string | undefined {
    return process.env["LINKEDIN_SOCIAL_CLIENT_ID"];
  },
  get LINKEDIN_SOCIAL_CLIENT_SECRET(): string | undefined {
    return process.env["LINKEDIN_SOCIAL_CLIENT_SECRET"];
  },
  get TIKTOK_CLIENT_KEY(): string | undefined {
    return process.env["TIKTOK_CLIENT_KEY"];
  },
  get TIKTOK_CLIENT_SECRET(): string | undefined {
    return process.env["TIKTOK_CLIENT_SECRET"];
  },
  get PINTEREST_APP_ID(): string | undefined {
    return process.env["PINTEREST_APP_ID"];
  },
  get PINTEREST_APP_SECRET(): string | undefined {
    return process.env["PINTEREST_APP_SECRET"];
  },
  get MCP_TOKEN_SECRET(): string | undefined {
    return process.env["MCP_TOKEN_SECRET"];
  },
  get MODAL_CHATTERBOX_ENDPOINT(): string | undefined {
    return process.env["MODAL_CHATTERBOX_ENDPOINT"];
  },
  get MODAL_CHATTERBOX_TOKEN(): string | undefined {
    return process.env["MODAL_CHATTERBOX_TOKEN"];
  },
  get NEON_AUTH_BASE_URL(): string | undefined {
    return process.env["NEON_AUTH_BASE_URL"];
  },
  get NEON_AUTH_COOKIE_SECRET(): string | undefined {
    return process.env["NEON_AUTH_COOKIE_SECRET"];
  },
  get NEON_AI_GATEWAY_BASE_URL(): string | undefined {
    return process.env["NEON_AI_GATEWAY_BASE_URL"];
  },
  get NEON_AI_GATEWAY_TOKEN(): string | undefined {
    return process.env["NEON_AI_GATEWAY_TOKEN"];
  },
  get NEON_REALTIME_SECRET(): string | undefined {
    return process.env["NEON_REALTIME_SECRET"];
  },
  get OPENAI_OAUTH_CLIENT_ID(): string | undefined {
    return process.env["OPENAI_OAUTH_CLIENT_ID"];
  },
  get OPENAI_OAUTH_CLIENT_SECRET(): string | undefined {
    return process.env["OPENAI_OAUTH_CLIENT_SECRET"];
  },
  get OPENAI_OAUTH_HOST_ID(): string | undefined {
    return process.env["OPENAI_OAUTH_HOST_ID"];
  },
  get OPENAI_OAUTH_REDIRECT_URI(): string | undefined {
    return process.env["OPENAI_OAUTH_REDIRECT_URI"];
  },
  get REALTIME_PUBLISH_SECRET(): string | undefined {
    return process.env["REALTIME_PUBLISH_SECRET"];
  },
  get REALTIME_TOKEN_SECRET(): string | undefined {
    return process.env["REALTIME_TOKEN_SECRET"];
  },
  get REALTIME_URL(): string | undefined {
    return process.env["REALTIME_URL"];
  },
  /** Folder of predefined template JSON files (default: `templates/` in the repo). */
  get TEMPLATES_DIR(): string | undefined {
    return process.env["TEMPLATES_DIR"];
  },
  get SITE_AI_MONTHLY_LIMIT(): string | undefined {
    return process.env["SITE_AI_MONTHLY_LIMIT"];
  },
  get STORAGE_ATTACHMENTS_BUCKET(): string | undefined {
    return process.env["STORAGE_ATTACHMENTS_BUCKET"];
  },
  get STORAGE_PROFILE_IMAGES_BUCKET(): string | undefined {
    return process.env["STORAGE_PROFILE_IMAGES_BUCKET"];
  },
  get STORAGE_PUBLIC_BASE_URL(): string | undefined {
    return process.env["STORAGE_PUBLIC_BASE_URL"];
  },
  get STORAGE_UPLOADS_BUCKET(): string | undefined {
    return process.env["STORAGE_UPLOADS_BUCKET"];
  },
  get STRIPE_PRICE_ID(): string | undefined {
    return process.env["STRIPE_PRICE_ID"];
  },
  get STRIPE_SECRET_KEY(): string | undefined {
    return process.env["STRIPE_SECRET_KEY"];
  },
  get STRIPE_WEBHOOK_SECRET(): string | undefined {
    return process.env["STRIPE_WEBHOOK_SECRET"];
  },
  get SUPERADMIN_EMAILS(): string | undefined {
    return process.env["SUPERADMIN_EMAILS"];
  },
  get TWILIO_ACCOUNT_SID(): string | undefined {
    return process.env["TWILIO_ACCOUNT_SID"];
  },
  get TWILIO_AUTH_TOKEN(): string | undefined {
    return process.env["TWILIO_AUTH_TOKEN"];
  },
  get TWILIO_WEBHOOK_URL(): string | undefined {
    return process.env["TWILIO_WEBHOOK_URL"];
  },
  get VERCEL_OIDC_TOKEN(): string | undefined {
    return process.env["VERCEL_OIDC_TOKEN"];
  },
  get VISITOR_TOKEN_SECRET(): string | undefined {
    return process.env["VISITOR_TOKEN_SECRET"];
  },
  get VOICE_HANDOFF_NUMBER(): string | undefined {
    return process.env["VOICE_HANDOFF_NUMBER"];
  },
} as const;

export type ServerEnvName = keyof typeof env;
