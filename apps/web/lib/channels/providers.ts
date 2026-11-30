import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import type { ChannelCredentials } from "@systemcraft/shared";

const GRAPH = "https://graph.facebook.com/v23.0";
const TELEGRAM = "https://api.telegram.org";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024;

export type SendResult = { ok: true } | { ok: false; error: string };
export type DownloadedAttachment = {
  bytes: Buffer;
  mime: string;
  name: string;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function postJson(
  url: string,
  body: unknown,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.ok) return { ok: true };
    return {
      ok: false,
      error: `${response.status}: ${(await response.text()).slice(0, 400)}`,
    };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

async function fetchWithLimit(
  url: string,
  headers?: Record<string, string>,
): Promise<Buffer> {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Provider returned ${response.status} for attachment`);
  }
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_DOWNLOAD_BYTES) {
    throw new Error("Attachment is larger than 10 MB");
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > MAX_DOWNLOAD_BYTES) {
    throw new Error("Attachment is larger than 10 MB");
  }
  return bytes;
}

function attachmentKind(mime: string): "photo" | "document" {
  return mime.startsWith("image/") ? "photo" : "document";
}

// ---------------------------------------------------------------------------
// Telegram

export async function telegramGetMe(
  token: string,
): Promise<{ id: string } | null> {
  try {
    const response = await fetch(`${TELEGRAM}/bot${token}/getMe`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const json = (await response.json()) as {
      ok?: boolean;
      result?: { id?: number };
    };
    if (!json.ok || !json.result?.id) return null;
    return { id: String(json.result.id) };
  } catch {
    return null;
  }
}

export function telegramWebhookSecret(): string {
  return randomBytes(24).toString("hex");
}

export async function telegramSetWebhook(
  token: string,
  url: string,
  secretToken: string,
): Promise<SendResult> {
  const result = await postJson(`${TELEGRAM}/bot${token}/setWebhook`, {
    url,
    secret_token: secretToken,
    allowed_updates: ["message"],
  });
  return result.ok ? { ok: true } : { ok: false, error: result.error ?? "" };
}

export async function telegramDeleteWebhook(token: string): Promise<void> {
  await postJson(`${TELEGRAM}/bot${token}/deleteWebhook`, {});
}

async function telegramSend(
  token: string,
  chatId: string,
  body: Record<string, unknown>,
  method: string,
): Promise<SendResult> {
  const result = await postJson(`${TELEGRAM}/bot${token}/${method}`, {
    chat_id: chatId,
    ...body,
  });
  return result.ok ? { ok: true } : { ok: false, error: result.error ?? "" };
}

async function telegramDownload(
  token: string,
  fileId: string,
): Promise<DownloadedAttachment> {
  const response = await fetch(`${TELEGRAM}/bot${token}/getFile`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const json = (await response.json()) as {
    ok?: boolean;
    result?: { file_path?: string };
  };
  if (!json.ok || !json.result?.file_path) {
    throw new Error("Telegram file is no longer available");
  }
  const path = json.result.file_path;
  return {
    bytes: await fetchWithLimit(`${TELEGRAM}/file/bot${token}/${path}`),
    mime: "application/octet-stream",
    name: path.split("/").at(-1) ?? "attachment",
  };
}

// ---------------------------------------------------------------------------
// WhatsApp Cloud

async function whatsappRequest(
  credentials: Extract<ChannelCredentials, { channel: "whatsapp" }>,
  path: string,
  body: unknown,
): Promise<SendResult> {
  try {
    const response = await fetch(`${GRAPH}/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${credentials.accessToken}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.ok) return { ok: true };
    return {
      ok: false,
      error: `${response.status}: ${(await response.text()).slice(0, 400)}`,
    };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

async function whatsappDownload(
  credentials: Extract<ChannelCredentials, { channel: "whatsapp" }>,
  mediaId: string,
): Promise<DownloadedAttachment> {
  const info = await fetch(`${GRAPH}/${mediaId}`, {
    headers: { Authorization: `Bearer ${credentials.accessToken}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!info.ok)
    throw new Error(`WhatsApp media lookup returned ${info.status}`);
  const json = (await info.json()) as {
    url?: string;
    mime_type?: string;
    filename?: string;
  };
  if (!json.url) throw new Error("WhatsApp media URL is missing");
  return {
    bytes: await fetchWithLimit(json.url, {
      Authorization: `Bearer ${credentials.accessToken}`,
    }),
    mime: json.mime_type ?? "application/octet-stream",
    name: json.filename ?? "attachment",
  };
}

// ---------------------------------------------------------------------------
// Messenger

async function messengerSend(
  credentials: Extract<ChannelCredentials, { channel: "messenger" }>,
  psid: string,
  message: Record<string, unknown>,
): Promise<SendResult> {
  try {
    const response = await fetch(`${GRAPH}/me/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${credentials.pageAccessToken}`,
      },
      body: JSON.stringify({ recipient: { id: psid }, message }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.ok) return { ok: true };
    return {
      ok: false,
      error: `${response.status}: ${(await response.text()).slice(0, 400)}`,
    };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

// ---------------------------------------------------------------------------
// Twilio SMS

async function smsSend(input: {
  credentials: Extract<ChannelCredentials, { channel: "sms" }>;
  to: string;
  text: string;
  attachmentUrls: readonly string[];
}): Promise<SendResult> {
  const { credentials, to, text, attachmentUrls } = input;
  const params = new URLSearchParams({
    From: credentials.fromNumber,
    To: to,
    Body: text,
  });
  attachmentUrls.slice(0, 10).forEach((url, index) => {
    params.set(`MediaUrl${index}`, url);
  });
  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${credentials.accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(
            `${credentials.accountSid}:${credentials.authToken}`,
          ).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (response.ok) return { ok: true };
    return {
      ok: false,
      error: `${response.status}: ${(await response.text()).slice(0, 400)}`,
    };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

// ---------------------------------------------------------------------------
// Resend email

async function emailSend(input: {
  credentials: Extract<ChannelCredentials, { channel: "email" }>;
  to: string;
  text: string;
  subject: string;
  inReplyTo?: string;
  attachmentUrls: readonly string[];
  attachmentNames: readonly string[];
}): Promise<SendResult> {
  const { credentials, to, text, subject, inReplyTo } = input;
  const attachments: { filename: string; content: string }[] = [];
  for (const [index, url] of input.attachmentUrls.entries()) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) continue;
      const bytes = Buffer.from(await response.arrayBuffer());
      attachments.push({
        filename: input.attachmentNames[index] ?? "attachment",
        content: bytes.toString("base64"),
      });
    } catch {
      // A missing attachment shouldn't block the reply: send the text anyway.
    }
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: credentials.fromEmail,
        to: [to],
        subject,
        text,
        ...(inReplyTo ? { reply_to: credentials.fromEmail } : {}),
        ...(attachments.length ? { attachments } : {}),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.ok) return { ok: true };
    return {
      ok: false,
      error: `${response.status}: ${(await response.text()).slice(0, 400)}`,
    };
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
}

// ---------------------------------------------------------------------------
// Public outbound API

type SendChannelInput = {
  to: string;
  text: string;
  attachmentUrls: readonly string[];
  attachmentMimes: readonly string[];
  attachmentNames?: readonly string[];
  subject?: string;
  inReplyTo?: string;
};

type ChannelTransport<C extends ChannelCredentials["channel"]> = {
  send: (
    credentials: Extract<ChannelCredentials, { channel: C }>,
    input: SendChannelInput,
  ) => Promise<SendResult>;
  download: (
    credentials: Extract<ChannelCredentials, { channel: C }>,
    ref: string,
  ) => Promise<DownloadedAttachment>;
};

type ChannelTransports = {
  [C in ChannelCredentials["channel"]]: ChannelTransport<C>;
};

const channelTransports: ChannelTransports = {
  telegram: {
    async send(credentials, input) {
      const { to, text, attachmentUrls, attachmentMimes } = input;
      if (text) {
        const sent = await telegramSend(
          credentials.botToken,
          to,
          { text },
          "sendMessage",
        );
        if (!sent.ok) return sent;
      }
      for (const [index, url] of attachmentUrls.entries()) {
        const kind = attachmentKind(attachmentMimes[index] ?? "");
        const sent = await telegramSend(
          credentials.botToken,
          to,
          { [kind]: url },
          kind === "photo" ? "sendPhoto" : "sendDocument",
        );
        if (!sent.ok) return sent;
      }
      return { ok: true };
    },
    download: (credentials, ref) => telegramDownload(credentials.botToken, ref),
  },
  whatsapp: {
    async send(credentials, input) {
      const { to, text, attachmentUrls, attachmentMimes } = input;
      if (text) {
        const sent = await whatsappRequest(
          credentials,
          `${credentials.phoneNumberId}/messages`,
          {
            messaging_product: "whatsapp",
            to,
            type: "text",
            text: { body: text },
          },
        );
        if (!sent.ok) return sent;
      }
      for (const [index, url] of attachmentUrls.entries()) {
        const mime = attachmentMimes[index] ?? "";
        const type = mime.startsWith("image/") ? "image" : "document";
        const sent = await whatsappRequest(
          credentials,
          `${credentials.phoneNumberId}/messages`,
          {
            messaging_product: "whatsapp",
            to,
            type,
            [type]: { link: url },
          },
        );
        if (!sent.ok) return sent;
      }
      return { ok: true };
    },
    download: whatsappDownload,
  },
  messenger: {
    async send(credentials, input) {
      const { to, text, attachmentUrls, attachmentMimes } = input;
      if (text) {
        const sent = await messengerSend(credentials, to, { text });
        if (!sent.ok) return sent;
      }
      for (const [index, url] of attachmentUrls.entries()) {
        const type =
          attachmentKind(attachmentMimes[index] ?? "") === "photo"
            ? "image"
            : "file";
        const sent = await messengerSend(credentials, to, {
          attachment: { type, payload: { url } },
        });
        if (!sent.ok) return sent;
      }
      return { ok: true };
    },
    async download(_credentials, ref) {
      let url: URL;
      try {
        url = new URL(ref);
      } catch {
        throw new Error("Invalid attachment URL");
      }
      if (url.protocol !== "https:" || url.username || url.password) {
        throw new Error("Unsupported attachment URL");
      }
      return {
        bytes: await fetchWithLimit(url.toString()),
        mime: "application/octet-stream",
        name: "attachment",
      };
    },
  },
  sms: {
    send: (credentials, input) =>
      smsSend({
        credentials,
        to: input.to,
        text: input.text || "(attachment)",
        attachmentUrls: input.attachmentUrls,
      }),
    async download(credentials, ref) {
      // Twilio media URLs require Basic auth with the account credentials.
      let url: URL;
      try {
        url = new URL(ref);
      } catch {
        throw new Error("Invalid media URL");
      }
      if (url.protocol !== "https:") throw new Error("Unsupported media URL");
      const auth = Buffer.from(
        `${credentials.accountSid}:${credentials.authToken}`,
      ).toString("base64");
      const response = await fetch(url.toString(), {
        headers: { Authorization: `Basic ${auth}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok)
        throw new Error(`Twilio media returned ${response.status}`);
      return {
        bytes: Buffer.from(await response.arrayBuffer()),
        mime: "application/octet-stream",
        name: "attachment",
      };
    },
  },
  email: {
    send: (credentials, input) =>
      emailSend({
        credentials,
        to: input.to,
        text: input.text,
        subject: input.subject ?? "Your conversation with us",
        inReplyTo: input.inReplyTo,
        attachmentUrls: input.attachmentUrls,
        attachmentNames: input.attachmentNames ?? [],
      }),
    async download(credentials, ref) {
      // Resend attachment ids are `emailId:attachmentId`.
      const [emailId, attachmentId] = ref.split(":");
      if (!emailId || !attachmentId)
        throw new Error("Invalid email attachment");
      const response = await fetch(
        `https://api.resend.com/emails/${encodeURIComponent(emailId)}/attachments/${encodeURIComponent(attachmentId)}`,
        {
          headers: { Authorization: `Bearer ${credentials.apiKey}` },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        },
      );
      if (!response.ok)
        throw new Error(`Resend attachment returned ${response.status}`);
      return {
        bytes: Buffer.from(await response.arrayBuffer()),
        mime: "application/octet-stream",
        name: "attachment",
      };
    },
  },
};

export async function sendToChannel(input: {
  credentials: ChannelCredentials;
  to: string;
  text: string;
  attachmentUrls: readonly string[];
  attachmentMimes: readonly string[];
  attachmentNames?: readonly string[];
  subject?: string;
  inReplyTo?: string;
}): Promise<SendResult> {
  return channelTransports[input.credentials.channel].send(
    input.credentials as never,
    input,
  );
}

export async function downloadChannelAttachment(input: {
  credentials: ChannelCredentials;
  ref: string;
}): Promise<DownloadedAttachment> {
  return channelTransports[input.credentials.channel].download(
    input.credentials as never,
    input.ref,
  );
}

/**
 * Proves the supplied token can actually read the Page or phone number being
 * connected. Without this, any owner could claim another workspace's Meta id
 * and receive its webhooks.
 */
export async function verifyMetaIdentifier(input: {
  identifier: string;
  accessToken: string;
}): Promise<boolean> {
  try {
    const response = await fetch(
      `${GRAPH}/${encodeURIComponent(input.identifier)}?fields=id`,
      {
        headers: { Authorization: `Bearer ${input.accessToken}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!response.ok) return false;
    const json = (await response.json()) as { id?: string };
    return json.id === input.identifier;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Webhook verification (pure, so it can be tested)

/** Constant-time comparison of a webhook secret or signature. */
export function secretsEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function metaSignature(appSecret: string, rawBody: string): string {
  return `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;
}

/** Twilio signs `url + sorted(form params)` with HMAC-SHA1 and the auth token. */
export function twilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
): string {
  const sorted = Object.keys(params)
    .sort()
    .map((key) => `${key}${params[key] ?? ""}`)
    .join("");
  return createHmac("sha1", authToken)
    .update(url + sorted)
    .digest("base64");
}

const SVIX_TOLERANCE_SECONDS = 300;

/**
 * Verifies a Resend (Svix) webhook signature: `id.timestamp.body` signed with
 * HMAC-SHA256. The secret is base64-encoded and prefixed with `whsec_`.
 */
export function verifySvixSignature(input: {
  secret: string;
  id: string;
  timestamp: string;
  signatureHeader: string;
  rawBody: string;
}): boolean {
  const timestamp = Number(input.timestamp);
  if (!Number.isFinite(timestamp)) return false;
  if (Math.abs(Date.now() / 1000 - timestamp) > SVIX_TOLERANCE_SECONDS) {
    return false;
  }
  const base64 = input.secret.startsWith("whsec_")
    ? input.secret.slice(6)
    : input.secret;
  let key: Buffer;
  try {
    key = Buffer.from(base64, "base64");
  } catch {
    return false;
  }
  const expected = createHmac("sha256", key)
    .update(`${input.id}.${input.timestamp}.${input.rawBody}`)
    .digest("base64");
  return input.signatureHeader.split(" ").some((part) => {
    const value = part.startsWith("v1,") ? part.slice(3) : part;
    return secretsEqual(value, expected);
  });
}
