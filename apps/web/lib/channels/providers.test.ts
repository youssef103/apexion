import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import {
  downloadChannelAttachment,
  metaSignature,
  secretsEqual,
  sendToChannel,
  twilioSignature,
  verifySvixSignature,
} from "./providers.ts";
import type { ChannelCredentials } from "@systemcraft/shared";

const credentials = {
  telegram: { channel: "telegram", botToken: "telegram-token" },
  whatsapp: {
    channel: "whatsapp",
    phoneNumberId: "phone-id",
    accessToken: "whatsapp-token",
    appSecret: "app-secret",
    verifyToken: "verify",
  },
  messenger: {
    channel: "messenger",
    pageId: "page-id",
    pageAccessToken: "page-token",
    appSecret: "app-secret",
    verifyToken: "verify",
  },
  sms: {
    channel: "sms",
    accountSid: "account-id",
    authToken: "sms-token",
    fromNumber: "+1000",
  },
  email: {
    channel: "email",
    apiKey: "resend-token",
    fromEmail: "support@example.com",
    webhookSecret: "secret",
  },
} satisfies Record<string, ChannelCredentials>;

function mockFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
) {
  const original = globalThis.fetch;
  globalThis.fetch = ((input: URL | RequestInfo, init?: RequestInit) =>
    handler(String(input), init)) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

function response(body: unknown = {}, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

describe("webhook verification", () => {
  it("accepts an identical secret and rejects a different one", () => {
    assert.equal(secretsEqual("secret", "secret"), true);
    assert.equal(secretsEqual("secret", "secrex"), false);
    assert.equal(secretsEqual("secret", "secretlonger"), false);
  });

  it("computes the Meta sha256 signature over the raw body", () => {
    const raw = '{"object":"page"}';
    const expected = `sha256=${createHmac("sha256", "app-secret")
      .update(raw)
      .digest("hex")}`;
    assert.equal(metaSignature("app-secret", raw), expected);
    assert.notEqual(metaSignature("app-secret", `${raw} `), expected);
  });

  it("builds the Twilio signature over the URL and sorted form params", () => {
    const sig = twilioSignature("token", "https://x.dev/hook", {
      Body: "hi",
      From: "+1",
    });
    const expected = createHmac("sha1", "token")
      .update("https://x.dev/hookBodyhiFrom+1")
      .digest("base64");
    assert.equal(sig, expected);
  });

  it("verifies and rejects Resend Svix signatures", () => {
    const secret = `whsec_${Buffer.from("a-32-byte-long-signing-secret-key").toString("base64")}`;
    const timestamp = String(Math.floor(Date.now() / 1000));
    const id = "msg_1";
    const body = '{"type":"email.received"}';
    const expected = createHmac(
      "sha256",
      Buffer.from(secret.slice(6), "base64"),
    )
      .update(`${id}.${timestamp}.${body}`)
      .digest("base64");
    assert.equal(
      verifySvixSignature({
        secret,
        id,
        timestamp,
        signatureHeader: `v1,${expected}`,
        rawBody: body,
      }),
      true,
    );
    assert.equal(
      verifySvixSignature({
        secret,
        id,
        timestamp,
        signatureHeader: "v1,bogus",
        rawBody: body,
      }),
      false,
    );
    assert.equal(
      verifySvixSignature({
        secret,
        id,
        timestamp: String(Number(timestamp) - 1000),
        signatureHeader: `v1,${expected}`,
        rawBody: body,
      }),
      false,
    );
  });
});

describe("channel transport contract", () => {
  it("sends Telegram text and attachments in order, stopping at a failed part", async () => {
    const requests: Array<{ url: string; body: string }> = [];
    const restore = mockFetch((url, init) => {
      requests.push({ url, body: String(init?.body) });
      return response({ ok: true });
    });
    try {
      assert.deepEqual(
        await sendToChannel({
          credentials: credentials.telegram,
          to: "chat-1",
          text: "hello",
          attachmentUrls: ["https://files.test/a.png"],
          attachmentMimes: ["image/png"],
        }),
        { ok: true },
      );
      assert.equal(requests.length, 2);
      assert.match(requests[0]!.url, /sendMessage$/);
      assert.match(requests[1]!.url, /sendPhoto$/);
      assert.equal(JSON.parse(requests[0]!.body).text, "hello");
    } finally {
      restore();
    }
  });

  it("sends WhatsApp text and media using the existing Graph payloads", async () => {
    const requests: Array<{ url: string; body: string }> = [];
    const restore = mockFetch((url, init) => {
      requests.push({ url, body: String(init?.body) });
      return response();
    });
    try {
      assert.deepEqual(
        await sendToChannel({
          credentials: credentials.whatsapp,
          to: "+1555",
          text: "hello",
          attachmentUrls: ["https://files.test/a.pdf"],
          attachmentMimes: ["application/pdf"],
        }),
        { ok: true },
      );
      assert.equal(requests.length, 2);
      assert.equal(JSON.parse(requests[0]!.body).text.body, "hello");
      assert.equal(
        JSON.parse(requests[1]!.body).document.link,
        "https://files.test/a.pdf",
      );
      assert.ok(requests.every(({ url }) => url.includes("phone-id/messages")));
    } finally {
      restore();
    }
  });

  it("sends Messenger attachments as image or file payloads", async () => {
    const requests: string[] = [];
    const restore = mockFetch((url, init) => {
      requests.push(String(init?.body));
      return response();
    });
    try {
      assert.deepEqual(
        await sendToChannel({
          credentials: credentials.messenger,
          to: "psid-1",
          text: "",
          attachmentUrls: ["https://files.test/a.png"],
          attachmentMimes: ["image/png"],
        }),
        { ok: true },
      );
      assert.equal(JSON.parse(requests[0]!).message.attachment.type, "image");
    } finally {
      restore();
    }
  });

  it("sends SMS with Basic auth and form-encoded media URLs", async () => {
    let request: { url: string; init?: RequestInit } | undefined;
    const restore = mockFetch((url, init) => {
      request = { url, init };
      return response();
    });
    try {
      assert.deepEqual(
        await sendToChannel({
          credentials: credentials.sms,
          to: "+1555",
          text: "hello",
          attachmentUrls: ["https://files.test/a.png"],
          attachmentMimes: ["image/png"],
        }),
        { ok: true },
      );
      assert.match(request!.url, /api\.twilio\.com/);
      assert.equal(
        new Headers(request!.init?.headers).get("authorization"),
        `Basic ${Buffer.from("account-id:sms-token").toString("base64")}`,
      );
      assert.match(
        String(request!.init?.body),
        /MediaUrl0=https%3A%2F%2Ffiles\.test/,
      );
    } finally {
      restore();
    }
  });

  it("sends Resend email with reply metadata and attachment names", async () => {
    let payload: Record<string, unknown> = {};
    const restore = mockFetch((url, init) => {
      if (url === "https://files.test/a.pdf") return new Response("file-bytes");
      payload = JSON.parse(String(init?.body));
      return response();
    });
    try {
      assert.deepEqual(
        await sendToChannel({
          credentials: credentials.email,
          to: "visitor@example.com",
          text: "hello",
          subject: "Re: question",
          inReplyTo: "email-id",
          attachmentUrls: ["https://files.test/a.pdf"],
          attachmentMimes: ["application/pdf"],
          attachmentNames: ["answer.pdf"],
        }),
        { ok: true },
      );
      assert.equal(payload.subject, "Re: question");
      assert.deepEqual(payload.attachments, [
        {
          filename: "answer.pdf",
          content: Buffer.from("file-bytes").toString("base64"),
        },
      ]);
    } finally {
      restore();
    }
  });

  it("downloads authenticated Telegram and WhatsApp attachments", async () => {
    const requests: Array<{ url: string; authorization?: string }> = [];
    const restore = mockFetch((url, init) => {
      requests.push({
        url,
        authorization:
          new Headers(init?.headers).get("authorization") ?? undefined,
      });
      if (url.endsWith("getFile"))
        return response({ ok: true, result: { file_path: "docs/a.pdf" } });
      if (url === "https://graph.facebook.com/v23.0/media-id")
        return response({
          url: "https://files.test/media",
          mime_type: "application/pdf",
          filename: "a.pdf",
        });
      return new Response("attachment");
    });
    try {
      const telegram = await downloadChannelAttachment({
        credentials: credentials.telegram,
        ref: "file-1",
      });
      assert.equal(telegram.name, "a.pdf");
      assert.equal(
        requests[0]!.url,
        "https://api.telegram.org/bottelegram-token/getFile",
      );
      const whatsapp = await downloadChannelAttachment({
        credentials: credentials.whatsapp,
        ref: "media-id",
      });
      assert.equal(whatsapp.mime, "application/pdf");
      assert.equal(requests[2]!.authorization, "Bearer whatsapp-token");
    } finally {
      restore();
    }
  });

  it("downloads Messenger, Twilio, and Resend attachments through their provider paths", async () => {
    const requests: Array<{ url: string; authorization?: string }> = [];
    const restore = mockFetch((url, init) => {
      requests.push({
        url,
        authorization:
          new Headers(init?.headers).get("authorization") ?? undefined,
      });
      return new Response("attachment");
    });
    try {
      await downloadChannelAttachment({
        credentials: credentials.messenger,
        ref: "https://files.test/messenger",
      });
      await downloadChannelAttachment({
        credentials: credentials.sms,
        ref: "https://files.test/twilio",
      });
      await downloadChannelAttachment({
        credentials: credentials.email,
        ref: "email-id:attachment-id",
      });
      assert.equal(requests[0]!.authorization, undefined);
      assert.equal(
        requests[1]!.authorization,
        `Basic ${Buffer.from("account-id:sms-token").toString("base64")}`,
      );
      assert.equal(requests[2]!.authorization, "Bearer resend-token");
      assert.match(
        requests[2]!.url,
        /emails\/email-id\/attachments\/attachment-id$/,
      );
    } finally {
      restore();
    }
  });

  it("returns the provider failure for a partially delivered message", async () => {
    let calls = 0;
    const restore = mockFetch(() =>
      ++calls === 1 ? response({ ok: true }) : response({}, 500),
    );
    try {
      assert.deepEqual(
        await sendToChannel({
          credentials: credentials.telegram,
          to: "chat-1",
          text: "hello",
          attachmentUrls: ["https://files.test/a.png"],
          attachmentMimes: ["image/png"],
        }),
        { ok: false, error: "500: {}" },
      );
    } finally {
      restore();
    }
  });
});
