import "server-only";
import * as z from "zod";
import { env } from "@/platform/config/env";
import { composeRawEmail, newMessageId, parseRawEmail } from "../mime";
import { oauthAccessToken } from "./oauth-token";
import {
  failFromResponse,
  MailboxProviderError,
  numberState,
  stringState,
  type FetchedEmail,
  type MailboxAdapter,
  type ProviderContext,
} from "./types";

const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
const TIMEOUT_MS = 20_000;
const MAX_PER_SYNC = 25;
// Gmail's watch lasts 7 days; Google recommends renewing it daily.
const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;

async function gmail(
  context: ProviderContext,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const token = await oauthAccessToken(context);
  try {
    return await context.fetch(`${GMAIL}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new MailboxProviderError(
      "temporary",
      error instanceof Error ? error.message : "Gmail is unreachable.",
    );
  }
}

const labelsSchema = z.object({
  labels: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        type: z.string().optional(),
      }),
    )
    .default([]),
});

const profileSchema = z.object({
  emailAddress: z.string(),
  historyId: z.string(),
});

const historySchema = z.object({
  history: z
    .array(
      z.object({
        id: z.string(),
        messagesAdded: z
          .array(
            z.object({
              message: z.object({
                id: z.string(),
                labelIds: z.array(z.string()).default([]),
              }),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
  historyId: z.string(),
  nextPageToken: z.string().optional(),
});

const rawSchema = z.object({ raw: z.string(), threadId: z.string() });

/** Labels Gmail shows as folders; the owner picks one (or Inbox). */
const SYSTEM_LABELS_SHOWN = new Set(["INBOX", "IMPORTANT", "STARRED"]);

async function threadIdFor(
  context: ProviderContext,
  messageId: string,
): Promise<string | null> {
  const query = new URLSearchParams({
    q: `rfc822msgid:${messageId.replace(/[<>]/g, "")}`,
    maxResults: "1",
  });
  const response = await gmail(context, `/messages?${query.toString()}`);
  if (!response.ok) return null;
  const json = z
    .object({
      messages: z.array(z.object({ threadId: z.string() })).optional(),
    })
    .safeParse(await response.json());
  return json.success ? (json.data.messages?.[0]?.threadId ?? null) : null;
}

async function currentHistoryId(context: ProviderContext): Promise<string> {
  const response = await gmail(context, "/profile");
  if (!response.ok)
    await failFromResponse(response, "Reading the Gmail profile");
  return profileSchema.parse(await response.json()).historyId;
}

export const googleAdapter: MailboxAdapter = {
  async listFolders(context) {
    const response = await gmail(context, "/labels");
    if (!response.ok) await failFromResponse(response, "Listing Gmail labels");
    return labelsSchema
      .parse(await response.json())
      .labels.filter(
        (label) => label.type === "user" || SYSTEM_LABELS_SHOWN.has(label.id),
      )
      .map((label) => ({
        id: label.id,
        name: label.id === "INBOX" ? "Inbox" : label.name,
      }))
      .sort((a, b) =>
        a.id === "INBOX"
          ? -1
          : b.id === "INBOX"
            ? 1
            : a.name.localeCompare(b.name),
      );
  },

  async send(context, email) {
    const messageId = newMessageId(email.from.address);
    const raw = await composeRawEmail(email, messageId, { keepBcc: true });
    // Gmail files a reply into the owner's thread only when it's given the
    // thread id; the headers alone thread it for the customer.
    const threadId = email.inReplyTo
      ? await threadIdFor(context, email.inReplyTo)
      : null;
    const response = await gmail(context, "/messages/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        raw: raw.toString("base64url"),
        ...(threadId ? { threadId } : {}),
      }),
    });
    if (!response.ok) await failFromResponse(response, "Sending through Gmail");
    return messageId;
  },

  async sync(context, state) {
    const label = context.mailbox.inboundFolderId;
    const start = stringState(state, "historyId");
    if (!label) return { messages: [], syncState: state ?? {} };
    if (!start) {
      return {
        messages: [],
        syncState: {
          ...(state ?? {}),
          historyId: await currentHistoryId(context),
        },
      };
    }
    // The cursor only moves past history records whose messages were all
    // collected, so a backlog larger than one run is read over several runs.
    const ids: string[] = [];
    let pageToken: string | undefined;
    let cursor = start;
    let full = false;
    do {
      const query = new URLSearchParams({
        startHistoryId: start,
        historyTypes: "messageAdded",
        labelId: label,
        ...(pageToken ? { pageToken } : {}),
      });
      const response = await gmail(context, `/history?${query.toString()}`);
      if (response.status === 404) {
        // The cursor is older than Gmail keeps history: start again from now.
        return {
          messages: [],
          syncState: {
            ...(state ?? {}),
            historyId: await currentHistoryId(context),
          },
        };
      }
      if (!response.ok)
        await failFromResponse(response, "Reading Gmail history");
      const page = historySchema.parse(await response.json());
      for (const entry of page.history) {
        const added = entry.messagesAdded
          .filter(
            ({ message }) =>
              !message.labelIds.includes("SENT") &&
              !message.labelIds.includes("DRAFT"),
          )
          .map(({ message }) => message.id)
          .filter((id) => !ids.includes(id));
        if (ids.length + added.length > MAX_PER_SYNC && ids.length > 0) {
          full = true;
          break;
        }
        ids.push(...added);
        cursor = entry.id;
      }
      pageToken = page.nextPageToken;
      // Every record was read: the mailbox's current history id is safe.
      if (!full && !pageToken) cursor = page.historyId;
    } while (pageToken && !full);

    const messages: FetchedEmail[] = [];
    for (const id of ids) {
      const response = await gmail(
        context,
        `/messages/${encodeURIComponent(id)}?format=raw`,
      );
      if (response.status === 404) continue;
      if (!response.ok)
        await failFromResponse(response, "Downloading a Gmail message");
      const { raw } = rawSchema.parse(await response.json());
      const parsed = await parseRawEmail(Buffer.from(raw, "base64url"));
      messages.push({ ...parsed, providerMessageId: `gmail:${id}` });
    }
    return { messages, syncState: { ...(state ?? {}), historyId: cursor } };
  },

  async ensurePush(context, state) {
    const topic = env.GOOGLE_PUBSUB_TOPIC;
    const label = context.mailbox.inboundFolderId;
    if (!topic || !label) return state;
    const renewedAt = numberState(state, "watchRenewedAt");
    if (renewedAt && Date.now() - renewedAt < RENEW_AFTER_MS) return state;
    const response = await gmail(context, "/watch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topicName: topic,
        labelIds: [label],
        labelFilterBehavior: "include",
      }),
    });
    if (!response.ok) await failFromResponse(response, "Subscribing to Gmail");
    return { ...(state ?? {}), watchRenewedAt: Date.now() };
  },

  async stopPush(context) {
    if (!env.GOOGLE_PUBSUB_TOPIC) return;
    await gmail(context, "/stop", { method: "POST" }).catch(() => undefined);
  },
};

export async function googleAddress(context: ProviderContext): Promise<string> {
  const response = await gmail(context, "/profile");
  if (!response.ok)
    await failFromResponse(response, "Reading the Gmail profile");
  return profileSchema.parse(await response.json()).emailAddress.toLowerCase();
}
