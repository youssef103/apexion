import "server-only";
import { env } from "@/platform/config/env";

const officialOrigins = new Set([
  "https://api.openai.com",
  "https://generativelanguage.googleapis.com",
]);

export class AgentProviderOriginError extends Error {
  constructor() {
    super("AI provider origin isn't allowed. Use an approved HTTPS endpoint.");
  }
}

export async function fetchAgentProvider(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const url = URL.parse(input instanceof Request ? input.url : input);
  const allowed = env.AI_PROVIDER_ALLOWED_ORIGINS?.split(",").map((origin) =>
    origin.trim(),
  );
  if (
    !url ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (!officialOrigins.has(url.origin) && !allowed?.includes(url.origin))
  ) {
    throw new AgentProviderOriginError();
  }

  return fetch(input, { ...init, redirect: "error" });
}
