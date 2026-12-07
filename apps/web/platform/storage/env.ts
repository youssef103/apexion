import "server-only";
import { env, type ServerEnvName } from "@/platform/config/env";

function isServerEnvName(name: string): name is ServerEnvName {
  return Object.hasOwn(env, name);
}

export function requireEnv(name: string): string {
  const value = isServerEnvName(name) ? env[name] : undefined;
  if (!value) {
    throw new Error(`Missing environment variable ${name}`);
  }
  return value;
}
