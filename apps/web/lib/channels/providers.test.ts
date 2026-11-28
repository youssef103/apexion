import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import {
  metaSignature,
  secretsEqual,
  twilioSignature,
  verifySvixSignature,
} from "./providers.ts";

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
