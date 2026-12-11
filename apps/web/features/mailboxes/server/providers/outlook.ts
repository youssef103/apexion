import "server-only";
import * as z from "zod";
import type { MailboxFolder } from "@systemcraft/shared";
import { composeRawEmail, newMessageId, parseRawEmail } from "../mime";
import { oauthAccessToken } from "./oauth-token";
import {
  failFromResponse,
  MailboxProviderError,
  stringState,
  type FetchedEmail,
  type MailboxAdapter,
  type ProviderContext,
} from "./types";

const GRAPH = "https://graph.microsoft.com/v1.0";
const TIMEOUT_MS = 20_000;
const PAGE = 25;
// Kept well under Graph's maximum lifetime for message subscriptions and
// renewed when less than half a day is left.
const SUBSCRIPTION_MINUTES = 2 * 24 * 60;
const RENEW_BEFORE_MS = 12 * 60 * 60 * 1000;

async function graph(
  context: ProviderContext,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const token = await oauthAccessToken(context);
  try {
    return await context.fetch(`${GRAPH}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new MailboxProviderError(
      "temporary",
      error instanceof Error
        ? error.message
        : "Microsoft Graph is unreachable.",
    );
  }
}

const folderListSchema = z.object({
  value: z.array(z.object({ id: z.string(), displayName: z.string() })),
});

const messageListSchema = z.object({
  value: z.array(z.object({ id: z.string(), receivedDateTime: z.string() })),
});

const subscriptionSchema = z.object({
  id: z.string(),
  expirationDateTime: z.string(),
});

export const outlookAdapter: MailboxAdapter = {
  async listFolders(context) {
    const top = await graph(context, "/me/mailFolders?$top=100");
    if (!top.ok) await failFromResponse(top, "Listing Outlook folders");
    const folders: MailboxFolder[] = folderListSchema
      .parse(await top.json())
      .value.map((folder) => ({ id: folder.id, name: folder.displayName }));
    // Support mail often lives in a folder under Inbox.
    const children = await graph(
      context,
      "/me/mailFolders/inbox/childFolders?$top=100",
    );
    if (children.ok) {
      for (const folder of folderListSchema.parse(await children.json())
        .value) {
        folders.push({ id: folder.id, name: `Inbox / ${folder.displayName}` });
      }
    }
    return folders;
  },

  async send(context, email) {
    const messageId = newMessageId(email.from.address);
    const raw = await composeRawEmail(email, messageId, { keepBcc: true });
    // Sending the MIME keeps our Message-ID and the In-Reply-To/References
    // threading headers, which Graph's JSON message shape can't set.
    const response = await graph(context, "/me/sendMail", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: raw.toString("base64"),
    });
    if (!response.ok)
      await failFromResponse(response, "Sending through Outlook");
    return messageId;
  },

  async sync(context, state) {
    const folderId = context.mailbox.inboundFolderId;
    const since = stringState(state, "since");
    if (!folderId) return { messages: [], syncState: state ?? {} };
    if (!since) {
      return {
        messages: [],
        syncState: { since: new Date().toISOString(), lastIds: "" },
      };
    }
    const seen = new Set(
      (stringState(state, "lastIds") ?? "").split(",").filter(Boolean),
    );
    const query = new URLSearchParams({
      $select: "id,receivedDateTime",
      $filter: `receivedDateTime ge ${since}`,
      $orderby: "receivedDateTime asc",
      $top: String(PAGE),
    });
    const list = await graph(
      context,
      `/me/mailFolders/${encodeURIComponent(folderId)}/messages?${query.toString()}`,
    );
    if (!list.ok) await failFromResponse(list, "Reading the Outlook folder");
    const items = messageListSchema.parse(await list.json()).value;
    const messages: FetchedEmail[] = [];
    let cursor = since;
    let idsAtCursor = new Set(seen);
    for (const item of items) {
      if (seen.has(item.id)) continue;
      const mime = await graph(
        context,
        `/me/messages/${encodeURIComponent(item.id)}/$value`,
      );
      if (!mime.ok)
        await failFromResponse(mime, "Downloading an Outlook message");
      const parsed = await parseRawEmail(Buffer.from(await mime.arrayBuffer()));
      messages.push({ ...parsed, providerMessageId: `outlook:${item.id}` });
      if (item.receivedDateTime !== cursor) {
        cursor = item.receivedDateTime;
        idsAtCursor = new Set();
      }
      idsAtCursor.add(item.id);
    }
    return {
      messages,
      syncState: {
        ...(state ?? {}),
        since: cursor,
        lastIds: [...idsAtCursor].slice(-50).join(","),
      },
    };
  },

  async ensurePush(context, state) {
    const folderId = context.mailbox.inboundFolderId;
    const origin = process.env["NEXT_PUBLIC_APP_URL"];
    // Graph only calls https endpoints; without one the minute sync still runs.
    if (!folderId || !origin?.startsWith("https://")) return state;
    const id = stringState(state, "subscriptionId");
    const expires = stringState(state, "subscriptionExpires");
    const expiration = new Date(
      Date.now() + SUBSCRIPTION_MINUTES * 60 * 1000,
    ).toISOString();
    if (id && expires && Date.parse(expires) - Date.now() > RENEW_BEFORE_MS) {
      return state;
    }
    if (id) {
      const renewed = await graph(
        context,
        `/subscriptions/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expirationDateTime: expiration }),
        },
      );
      if (renewed.ok) {
        const parsed = subscriptionSchema.parse(await renewed.json());
        return {
          ...(state ?? {}),
          subscriptionExpires: parsed.expirationDateTime,
        };
      }
    }
    const created = await graph(context, "/subscriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        changeType: "created",
        notificationUrl: new URL(
          "/webhooks/mailboxes/outlook",
          origin,
        ).toString(),
        resource: `me/mailFolders('${folderId}')/messages`,
        expirationDateTime: expiration,
        clientState: context.mailbox.webhookToken,
      }),
    });
    if (!created.ok)
      await failFromResponse(created, "Subscribing to Outlook mail");
    const parsed = subscriptionSchema.parse(await created.json());
    return {
      ...(state ?? {}),
      subscriptionId: parsed.id,
      subscriptionExpires: parsed.expirationDateTime,
    };
  },

  async stopPush(context, state) {
    const id = stringState(state, "subscriptionId");
    if (!id) return;
    await graph(context, `/subscriptions/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }).catch(() => undefined);
  },
};

/** The signed-in account's address, used when the mailbox is first connected. */
export async function outlookAddress(context: ProviderContext): Promise<{
  address: string;
  name: string | null;
}> {
  const response = await graph(
    context,
    "/me?$select=mail,userPrincipalName,displayName",
  );
  if (!response.ok)
    await failFromResponse(response, "Reading the Microsoft account");
  const me = z
    .object({
      mail: z.string().nullable().optional(),
      userPrincipalName: z.string(),
      displayName: z.string().nullable().optional(),
    })
    .parse(await response.json());
  return {
    address: (me.mail || me.userPrincipalName).toLowerCase(),
    name: me.displayName ?? null,
  };
}
