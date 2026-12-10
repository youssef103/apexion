import "server-only";
import { sleep } from "../types";

/** Poll settings; exported so tests can shrink them. */
export const containerPolling = { attempts: 10, intervalMs: 2000 };

/**
 * Instagram and Threads build media server-side. Publishing before the
 * container reports FINISHED fails intermittently, so wait for it.
 */
export async function waitForContainer(
  readStatus: () => Promise<string | null>,
  label: string,
): Promise<void> {
  for (let attempt = 0; attempt < containerPolling.attempts; attempt++) {
    const status = await readStatus();
    // Text-only Threads containers may omit a status; treat as ready.
    if (status === null || status === "FINISHED" || status === "PUBLISHED") return;
    if (status === "ERROR" || status === "EXPIRED") {
      throw new Error(`${label} couldn't process the media (${status.toLowerCase()}).`);
    }
    await sleep(containerPolling.intervalMs);
  }
  throw new Error(`${label} is still processing the media. It will be retried.`);
}
