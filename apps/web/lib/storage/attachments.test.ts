import assert from "node:assert/strict";
import { test } from "node:test";
import {
  attachmentKey,
  findForeignAttachmentKey,
  isAttachmentKey,
  isVisitorAttachmentKey,
  visitorAttachmentKey,
} from "./attachment-keys.ts";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const VISITOR = "33333333-3333-4333-8333-333333333333";
const OTHER_VISITOR = "44444444-4444-4444-8444-444444444444";

test("isAttachmentKey accepts only keys under the caller's own workspace", () => {
  const own = attachmentKey(WORKSPACE, "photo.png");
  assert.equal(isAttachmentKey(WORKSPACE, own), true);
  assert.equal(isAttachmentKey(OTHER, own), false);
});

test("isAttachmentKey rejects other prefixes in the same workspace", () => {
  assert.equal(
    isAttachmentKey(WORKSPACE, `workspaces/${WORKSPACE}/sources/doc.pdf`),
    false,
  );
  assert.equal(
    isAttachmentKey(WORKSPACE, `workspaces/${WORKSPACE}/agent-avatar/a.png`),
    false,
  );
});

test("isAttachmentKey rejects a key that only shares the workspace as a prefix", () => {
  assert.equal(
    isAttachmentKey(WORKSPACE, `workspaces/${OTHER}/attachments/x.png`),
    false,
  );
  assert.equal(
    isAttachmentKey(WORKSPACE, `../workspaces/${WORKSPACE}/attachments/x`),
    false,
  );
});

test("findForeignAttachmentKey returns null when every key is the caller's", () => {
  const keys = [
    attachmentKey(WORKSPACE, "a.png"),
    attachmentKey(WORKSPACE, "b.pdf"),
  ];
  assert.equal(findForeignAttachmentKey(WORKSPACE, keys), null);
  assert.equal(findForeignAttachmentKey(WORKSPACE, []), null);
});

test("findForeignAttachmentKey returns the first key outside the workspace", () => {
  const foreign = `workspaces/${OTHER}/attachments/secret.pdf`;
  const keys = [
    attachmentKey(WORKSPACE, "a.png"),
    foreign,
    attachmentKey(OTHER, "c.png"),
  ];
  assert.equal(findForeignAttachmentKey(WORKSPACE, keys), foreign);
});

test("isVisitorAttachmentKey accepts only keys under the caller's own visitor", () => {
  const own = visitorAttachmentKey(WORKSPACE, VISITOR, "photo.png");
  assert.equal(isVisitorAttachmentKey(WORKSPACE, VISITOR, own), true);
  assert.equal(isVisitorAttachmentKey(WORKSPACE, OTHER_VISITOR, own), false);
  assert.equal(isVisitorAttachmentKey(OTHER, VISITOR, own), false);
});

test("isVisitorAttachmentKey rejects a key that only shares the visitor as a prefix", () => {
  assert.equal(
    isVisitorAttachmentKey(
      WORKSPACE,
      VISITOR,
      `workspaces/${WORKSPACE}/attachments/${OTHER_VISITOR}/x.png`,
    ),
    false,
  );
  assert.equal(
    isVisitorAttachmentKey(
      WORKSPACE,
      VISITOR,
      `workspaces/${WORKSPACE}/attachments/x.png`,
    ),
    false,
  );
});
