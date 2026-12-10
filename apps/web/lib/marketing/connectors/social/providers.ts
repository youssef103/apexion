import "server-only";
import type {
  SocialConnectMode,
  SocialProviderStatus,
} from "@systemcraft/shared";
import { env } from "@/platform/config/env";

export type SocialPlatformId = SocialProviderStatus["platform"];

export type SocialOAuthConfig = {
  authorizeUrl: string;
  tokenUrl: string;
  scopes: readonly string[];
  /** RFC 7636 PKCE; sent only where the provider documents support. */
  pkce: boolean;
  clientIdEnv: string;
  clientSecretEnv: string;
  /** Param name for the client id (TikTok uses client_key). */
  clientIdParam: "client_id" | "client_key";
  scopeSeparator: " " | ",";
  /** Extra authorize-URL params, e.g. offline access for Google. */
  authorizeParams?: Record<string, string>;
  /** Pinterest wants HTTP Basic client auth at the token endpoint. */
  tokenClientAuth: "body" | "basic";
  clientId(): string | undefined;
  clientSecret(): string | undefined;
};

export type SocialProviderDefinition = {
  platform: SocialPlatformId;
  mode: SocialConnectMode;
  oauth?: SocialOAuthConfig;
  supportsSchedule: boolean;
  supportsMedia: boolean;
  supportsInsights: boolean;
  maxContentLength: number;
  maxMedia: number;
  requiresMedia: boolean;
};

const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";

/**
 * Capabilities are what the *queue plus connector* deliver. Scheduling is
 * always handled by our own queue, so `supportsSchedule` is true wherever a
 * connector can publish at all.
 */
export const SOCIAL_PROVIDERS: Record<SocialPlatformId, SocialProviderDefinition> =
  {
    facebook: {
      platform: "facebook",
      mode: "oauth",
      oauth: {
        authorizeUrl: "https://www.facebook.com/v27.0/dialog/oauth",
        tokenUrl: "https://graph.facebook.com/v27.0/oauth/access_token",
        scopes: [
          "pages_show_list",
          "pages_manage_posts",
          "pages_read_engagement",
          "read_insights",
        ],
        pkce: false,
        clientIdEnv: "META_APP_ID",
        clientSecretEnv: "META_APP_SECRET",
        clientIdParam: "client_id",
        scopeSeparator: ",",
        tokenClientAuth: "body",
        clientId: () => env.META_APP_ID,
        clientSecret: () => env.META_APP_SECRET,
      },
      supportsSchedule: true,
      supportsMedia: true,
      supportsInsights: true,
      maxContentLength: 63206,
      maxMedia: 1,
      requiresMedia: false,
    },
    instagram: {
      platform: "instagram",
      mode: "oauth",
      oauth: {
        authorizeUrl: "https://www.facebook.com/v27.0/dialog/oauth",
        tokenUrl: "https://graph.facebook.com/v27.0/oauth/access_token",
        scopes: [
          "pages_show_list",
          "instagram_basic",
          "instagram_content_publish",
          "instagram_manage_insights",
          "pages_read_engagement",
        ],
        pkce: false,
        clientIdEnv: "META_APP_ID",
        clientSecretEnv: "META_APP_SECRET",
        clientIdParam: "client_id",
        scopeSeparator: ",",
        tokenClientAuth: "body",
        clientId: () => env.META_APP_ID,
        clientSecret: () => env.META_APP_SECRET,
      },
      supportsSchedule: true,
      supportsMedia: true,
      supportsInsights: true,
      maxContentLength: 2200,
      maxMedia: 10,
      requiresMedia: true,
    },
    linkedin: {
      platform: "linkedin",
      mode: "oauth",
      oauth: {
        authorizeUrl: "https://www.linkedin.com/oauth/v2/authorization",
        tokenUrl: "https://www.linkedin.com/oauth/v2/accessToken",
        scopes: ["w_organization_social", "r_organization_social", "rw_organization_admin"],
        pkce: false,
        clientIdEnv: "LINKEDIN_SOCIAL_CLIENT_ID",
        clientSecretEnv: "LINKEDIN_SOCIAL_CLIENT_SECRET",
        clientIdParam: "client_id",
        scopeSeparator: " ",
        tokenClientAuth: "body",
        clientId: () => env.LINKEDIN_SOCIAL_CLIENT_ID,
        clientSecret: () => env.LINKEDIN_SOCIAL_CLIENT_SECRET,
      },
      supportsSchedule: true,
      supportsMedia: true,
      supportsInsights: false,
      maxContentLength: 3000,
      maxMedia: 1,
      requiresMedia: false,
    },
    tiktok: {
      platform: "tiktok",
      mode: "oauth",
      oauth: {
        authorizeUrl: "https://www.tiktok.com/v2/auth/authorize/",
        tokenUrl: "https://open.tiktokapis.com/v2/oauth/token/",
        scopes: ["user.info.basic", "video.publish", "video.list"],
        pkce: true,
        clientIdEnv: "TIKTOK_CLIENT_KEY",
        clientSecretEnv: "TIKTOK_CLIENT_SECRET",
        clientIdParam: "client_key",
        scopeSeparator: ",",
        tokenClientAuth: "body",
        clientId: () => env.TIKTOK_CLIENT_KEY,
        clientSecret: () => env.TIKTOK_CLIENT_SECRET,
      },
      supportsSchedule: true,
      supportsMedia: true,
      supportsInsights: false,
      maxContentLength: 2200,
      maxMedia: 1,
      requiresMedia: true,
    },
    youtube: {
      platform: "youtube",
      mode: "oauth",
      oauth: {
        authorizeUrl: GOOGLE_AUTH,
        tokenUrl: GOOGLE_TOKEN,
        scopes: [
          "https://www.googleapis.com/auth/youtube.upload",
          "https://www.googleapis.com/auth/youtube.readonly",
        ],
        pkce: true,
        clientIdEnv: "GOOGLE_OAUTH_CLIENT_ID",
        clientSecretEnv: "GOOGLE_OAUTH_CLIENT_SECRET",
        clientIdParam: "client_id",
        scopeSeparator: " ",
        authorizeParams: { access_type: "offline", prompt: "consent" },
        tokenClientAuth: "body",
        clientId: () => env.GOOGLE_OAUTH_CLIENT_ID,
        clientSecret: () => env.GOOGLE_OAUTH_CLIENT_SECRET,
      },
      supportsSchedule: true,
      supportsMedia: true,
      supportsInsights: false,
      maxContentLength: 5000,
      maxMedia: 1,
      requiresMedia: true,
    },
    pinterest: {
      platform: "pinterest",
      mode: "oauth",
      oauth: {
        authorizeUrl: "https://www.pinterest.com/oauth/",
        tokenUrl: "https://api.pinterest.com/v5/oauth/token",
        scopes: ["boards:read", "pins:read", "pins:write", "user_accounts:read"],
        pkce: false,
        clientIdEnv: "PINTEREST_APP_ID",
        clientSecretEnv: "PINTEREST_APP_SECRET",
        clientIdParam: "client_id",
        scopeSeparator: ",",
        tokenClientAuth: "basic",
        clientId: () => env.PINTEREST_APP_ID,
        clientSecret: () => env.PINTEREST_APP_SECRET,
      },
      supportsSchedule: true,
      supportsMedia: true,
      supportsInsights: true,
      maxContentLength: 500,
      maxMedia: 1,
      requiresMedia: true,
    },
    threads: {
      platform: "threads",
      mode: "oauth",
      oauth: {
        authorizeUrl: "https://threads.net/oauth/authorize",
        tokenUrl: "https://graph.threads.net/oauth/access_token",
        scopes: [
          "threads_basic",
          "threads_content_publish",
          "threads_manage_insights",
          "threads_manage_replies",
        ],
        pkce: false,
        clientIdEnv: "THREADS_APP_ID",
        clientSecretEnv: "THREADS_APP_SECRET",
        clientIdParam: "client_id",
        scopeSeparator: ",",
        tokenClientAuth: "body",
        clientId: () => env.THREADS_APP_ID,
        clientSecret: () => env.THREADS_APP_SECRET,
      },
      supportsSchedule: true,
      supportsMedia: true,
      supportsInsights: true,
      maxContentLength: 500,
      maxMedia: 1,
      requiresMedia: false,
    },
    bluesky: {
      platform: "bluesky",
      mode: "app_password",
      supportsSchedule: true,
      supportsMedia: true,
      supportsInsights: true,
      maxContentLength: 300,
      maxMedia: 4,
      requiresMedia: false,
    },
    gbp: {
      platform: "gbp",
      mode: "oauth",
      oauth: {
        authorizeUrl: GOOGLE_AUTH,
        tokenUrl: GOOGLE_TOKEN,
        scopes: ["https://www.googleapis.com/auth/business.manage"],
        pkce: true,
        clientIdEnv: "GOOGLE_OAUTH_CLIENT_ID",
        clientSecretEnv: "GOOGLE_OAUTH_CLIENT_SECRET",
        clientIdParam: "client_id",
        scopeSeparator: " ",
        authorizeParams: { access_type: "offline", prompt: "consent" },
        tokenClientAuth: "body",
        clientId: () => env.GOOGLE_OAUTH_CLIENT_ID,
        clientSecret: () => env.GOOGLE_OAUTH_CLIENT_SECRET,
      },
      supportsSchedule: true,
      supportsMedia: true,
      supportsInsights: false,
      maxContentLength: 1500,
      maxMedia: 1,
      requiresMedia: false,
    },
    community: {
      platform: "community",
      mode: "internal",
      supportsSchedule: true,
      supportsMedia: true,
      supportsInsights: false,
      maxContentLength: 10000,
      maxMedia: 10,
      requiresMedia: false,
    },
  };

export function socialProvider(
  platform: string,
): SocialProviderDefinition | undefined {
  return (SOCIAL_PROVIDERS as Record<string, SocialProviderDefinition>)[
    platform
  ];
}

export function missingSocialEnv(def: SocialProviderDefinition): string[] {
  if (!def.oauth) return [];
  const missing: string[] = [];
  if (!def.oauth.clientId()) missing.push(def.oauth.clientIdEnv);
  if (!def.oauth.clientSecret()) missing.push(def.oauth.clientSecretEnv);
  if (!process.env["NEXT_PUBLIC_APP_URL"]) missing.push("NEXT_PUBLIC_APP_URL");
  return missing;
}

export function socialProviderStatuses(): SocialProviderStatus[] {
  return Object.values(SOCIAL_PROVIDERS).map((def) => {
    const missingEnv = missingSocialEnv(def);
    return {
      platform: def.platform,
      mode: def.mode,
      configured: missingEnv.length === 0,
      missingEnv,
      supportsSchedule: def.supportsSchedule,
      supportsMedia: def.supportsMedia,
      supportsInsights: def.supportsInsights,
      maxContentLength: def.maxContentLength,
      maxMedia: def.maxMedia,
      requiresMedia: def.requiresMedia,
    };
  });
}

export function socialRedirectUri(platform: string): string {
  const origin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!origin) throw new Error("The app origin isn't configured.");
  return new URL(`/auth/social/${platform}/callback`, origin).toString();
}
