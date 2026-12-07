/**
 * The absolute self-service link put into a Calendar event description.
 * The invite is the visitor's delivery channel, so a relative or malformed
 * link must never ship: a missing or non-https `NEXT_PUBLIC_APP_URL` fails
 * here, before any booking or Calendar call happens. Plain http is accepted
 * only for loopback origins (`localhost`, `127.0.0.1`, `[::1]`) outside
 * production — the local dev worktree runs on `http://localhost:3000`.
 */
export function bookingSelfServiceUrl(
  appOrigin: string | undefined,
  token: string,
): string {
  if (!appOrigin) {
    throw new Error(
      "NEXT_PUBLIC_APP_URL is not set; the booking link can't be built.",
    );
  }
  let origin: URL;
  try {
    origin = new URL(appOrigin);
  } catch {
    throw new Error("NEXT_PUBLIC_APP_URL must be an absolute https origin.");
  }
  const isProduction = process.env["NODE_ENV"] === "production";
  const isLoopbackHttp =
    origin.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  const httpAllowed = !isProduction && isLoopbackHttp;
  if (origin.protocol !== "https:" && !httpAllowed) {
    throw new Error("NEXT_PUBLIC_APP_URL must be an https origin.");
  }
  if (!token) {
    throw new Error("The booking link needs its self-service code.");
  }
  return new URL(
    `/booking?token=${encodeURIComponent(token)}`,
    origin,
  ).toString();
}
