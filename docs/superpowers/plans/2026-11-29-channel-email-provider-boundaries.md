# Channel and Email Provider Boundaries Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Isolate Telegram, WhatsApp, Messenger, SMS, and Resend email transport from normalized conversation handling.

**Architecture:** Keep current credential schemas and webhook routes, but route send/download operations through typed channel transport definitions. Normalize inbound provider payloads at each webhook before calling `handleInboundMessage`. Auth verification email remains Neon Auth's responsibility and is not part of channel email.

**Tech Stack:** TypeScript, Zod, Next.js route handlers, existing provider REST APIs.

**Spec:** `docs/superpowers/specs/2026-11-29-provider-boundaries-design.md`

## Global Constraints

- Keep all five existing channel integrations and their persisted credentials working; no new channel/provider or schema migration.
- Preserve webhook signature verification, idempotency, attachment size limits, tenant scoping, and save-before-publish ordering.
- Channel email (Resend) is distinct from Neon Auth verification email.
- No new dependencies or UI copy.

## Review Focus

- Retried inbound webhook events remain no-ops through `providerMessageId` deduplication.
- Invalid signatures remain rejected before inbound message persistence.
- Attachment downloads remain bounded and provider-authenticated where required.
- Partial outbound delivery failures continue to report failure without claiming all parts were sent.
- Credential secrets remain encrypted and never appear in account metadata.

---

### Task 1: Define and test the channel transport boundary

**Files:**

- Modify: `apps/web/lib/channels/providers.ts`
- Create: `apps/web/lib/channels/providers/{telegram,whatsapp,messenger,sms,email}.ts` only if extraction is needed to keep modules focused
- Modify: `apps/web/lib/channels/providers.test.ts`
- Modify: `apps/web/package.json` only if test file paths change
- Modify: `apps/web/lib/channels/deliver.ts` only if required to consume the boundary

**Interfaces:**

- Consumes: Existing `ChannelCredentials`, `SendResult`, attachment types, and webhook setup operations.
- Produces: A typed transport definition per existing channel, consumed by outbound send and attachment-download dispatch; public function signatures remain stable.

- [x] **Step 1: Add characterization tests** for send and download behavior for each channel plus typed-registry exhaustiveness via the channel-keyed mapped type.
- [x] **Step 2: Run the provider tests** and confirm current semantics are captured.
- [x] **Step 3: Extract per-channel send/download dispatch** into typed definitions while leaving webhook setup and account management APIs unchanged.
- [x] **Step 4: Run** `pnpm --filter @systemcraft/web test` and verify channel provider tests pass.
- [x] **Step 5: Run** `pnpm typecheck`, `pnpm lint`, and `pnpm i18n:check` if any user-facing copy changed (expected: no copy changes).

### Task 2: Keep inbound normalization separate from transport parsing

**Files:**

- Modify only if needed: `apps/web/app/webhooks/{telegram,whatsapp,messenger,sms,email}/route.ts`
- Modify: `apps/web/lib/channels/inbound.ts` only if the normalized input contract needs a small typed adjustment
- Test: existing route/inbound tests; add focused tests beside changed routes if absent

**Interfaces:**

- Consumes: Existing normalized `handleInboundMessage` input.
- Produces: Provider routes continue to pass normalized `{workspaceId, channel, externalId, providerMessageId, text, attachmentRefs}` values.

- [x] **Step 1: Inspect route coverage**; no route code changed, so no new route integration tests were added. The ruling and remaining coverage gap are recorded in the SDD ledger.
- [x] **Step 2: Confirm parsing/verification stays in provider routes** and every channel calls the same normalized `handleInboundMessage` input.
- [x] **Step 3: Run** `pnpm --filter @systemcraft/web test`, then `pnpm typecheck` and `pnpm lint`.
