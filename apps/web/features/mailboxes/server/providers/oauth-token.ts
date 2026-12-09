import "server-only";
import { MailboxReconnectError, refreshMailboxTokens } from "../oauth";
import { MailboxProviderError, type ProviderContext } from "./types";

const REFRESH_MARGIN_MS = 2 * 60 * 1000;

/**
 * A valid access token for an OAuth mailbox, refreshed and saved when close
 * to expiry. `force` refreshes even an unexpired token: for a server that
 * just turned the current one down.
 */
export async function oauthAccessToken(
  context: ProviderContext,
  now = Date.now(),
  { force = false }: { force?: boolean } = {},
): Promise<string> {
  const credentials = context.credentials;
  if (
    credentials.provider !== "outlook" &&
    credentials.provider !== "google" &&
    credentials.provider !== "yahoo"
  ) {
    throw new MailboxProviderError("permanent", "Not an OAuth mailbox.");
  }
  if (!force && credentials.expiresAt - REFRESH_MARGIN_MS > now) {
    return credentials.accessToken;
  }
  try {
    const tokens = await refreshMailboxTokens(
      credentials.provider,
      credentials.refreshToken,
      context.fetch,
      now,
    );
    const next = { ...credentials, ...tokens };
    await context.saveCredentials(next);
    context.credentials = next;
    return tokens.accessToken;
  } catch (error) {
    if (error instanceof MailboxReconnectError) {
      const recovered = await savedByAnotherRefresh(
        context,
        credentials.refreshToken,
        now,
      );
      if (recovered) return recovered;
      throw new MailboxProviderError("auth", error.message);
    }
    throw new MailboxProviderError(
      "temporary",
      error instanceof Error ? error.message : "Token refresh failed.",
    );
  }
}

/**
 * Yahoo (and others) revoke a refresh token once they issue a new one. When a
 * sync and a send refresh at the same moment, one of them loses; if another
 * refresh already saved a newer token, use that instead of asking the owner
 * to reconnect.
 */
async function savedByAnotherRefresh(
  context: ProviderContext,
  rejectedRefreshToken: string,
  now: number,
): Promise<string | null> {
  const saved = await context.loadSavedCredentials?.().catch(() => null);
  if (
    !saved ||
    saved.provider !== context.credentials.provider ||
    !("refreshToken" in saved) ||
    saved.refreshToken === rejectedRefreshToken
  ) {
    return null;
  }
  context.credentials = saved;
  if (saved.expiresAt - REFRESH_MARGIN_MS > now) return saved.accessToken;
  try {
    const tokens = await refreshMailboxTokens(
      saved.provider,
      saved.refreshToken,
      context.fetch,
      now,
    );
    const next = { ...saved, ...tokens };
    await context.saveCredentials(next);
    context.credentials = next;
    return tokens.accessToken;
  } catch {
    return null;
  }
}
