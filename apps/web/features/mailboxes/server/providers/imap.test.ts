import assert from "node:assert/strict";
import test from "node:test";
import { isAuthFailure } from "./imap.ts";

const imapRefusal = (serverResponseCode?: string) =>
  Object.assign(new Error("Command failed"), {
    authenticationFailed: true,
    responseStatus: "NO",
    ...(serverResponseCode ? { serverResponseCode } : {}),
  });

const smtpError = (responseCode?: number) =>
  Object.assign(new Error("Invalid login"), {
    code: "EAUTH",
    ...(responseCode ? { responseCode } : {}),
  });

test("a login the server turned down asks for a reconnect", () => {
  assert.equal(isAuthFailure(imapRefusal()), true);
  assert.equal(isAuthFailure(imapRefusal("AUTHENTICATIONFAILED")), true);
  assert.equal(isAuthFailure(smtpError(535)), true);
  assert.equal(isAuthFailure(smtpError()), true);
});

test("a login refused only for now is not an auth failure", () => {
  for (const code of ["UNAVAILABLE", "LIMIT", "INUSE", "SERVERBUG"]) {
    assert.equal(isAuthFailure(imapRefusal(code)), false, code);
  }
  assert.equal(isAuthFailure(smtpError(454)), false);
  assert.equal(isAuthFailure(new Error("socket closed")), false);
  assert.equal(isAuthFailure(null), false);
});
