import "server-only";
import { createNeonAuth } from "@neondatabase/auth/next/server";
import { env, type ServerEnvName } from "@/platform/config/env";

function requireEnv(name: ServerEnvName): string {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}`);
  }
  return value;
}

export const auth = createNeonAuth({
  baseUrl: requireEnv("NEON_AUTH_BASE_URL"),
  cookies: { secret: requireEnv("NEON_AUTH_COOKIE_SECRET") },
});
