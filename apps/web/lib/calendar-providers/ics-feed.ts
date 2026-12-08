import "server-only";
import { fetchPublicText, PublicFetchError } from "@/lib/net/public-text-fetch";
import {
  IcsUnsupportedError,
  icsBusyIntervals,
  icsCalendarName,
  looksLikeIcs,
} from "./ics.ts";

const CACHE_MS = 5_000;
const cache = new Map<string, { at: number; text: string }>();

/** The feed couldn't be read as a calendar. */
export class IcsFeedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IcsFeedError";
  }
}

async function readFeed(url: string, fresh = false): Promise<string> {
  const hit = cache.get(url);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.text;
  let text: string;
  try {
    text = await fetchPublicText(url, { maxBytes: 5 * 1024 * 1024 });
  } catch (error) {
    if (error instanceof PublicFetchError)
      throw new IcsFeedError(error.message);
    throw error;
  }
  if (!looksLikeIcs(text)) {
    throw new IcsFeedError("That link isn't a calendar (.ics) feed.");
  }
  if (cache.size > 200) cache.clear();
  cache.set(url, { at: Date.now(), text });
  return text;
}

/** Checks a pasted link and reads the calendar's own name when it has one. */
export async function inspectIcsFeed(
  url: string,
): Promise<{ name: string | null }> {
  const text = await readFeed(url, true);
  return { name: icsCalendarName(text) };
}

/** Busy time from a public feed. Fails closed: a broken feed throws. */
export async function icsFeedBusy(url: string, from: string, to: string) {
  const text = await readFeed(url);
  try {
    return icsBusyIntervals(text, from, to);
  } catch (error) {
    // A feed that can't be read exactly must never look free.
    if (error instanceof IcsUnsupportedError)
      throw new IcsFeedError(error.message);
    throw error;
  }
}
