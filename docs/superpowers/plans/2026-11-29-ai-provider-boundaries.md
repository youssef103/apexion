# AI Provider Boundaries Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make chat, embedding, and voice provider construction easier to change while preserving current model behavior and API contracts.

**Architecture:** Keep provider-specific SDK construction in server-side factories and keep model capabilities/reasoning options next to each supported provider. Retain `languageModel` callers and the existing voice registry; do not add a provider picker or new vendor.

**Tech Stack:** TypeScript, Vercel AI SDK 7, Neon AI SDK provider, OpenAI and Google AI SDK providers.

**Spec:** `docs/superpowers/specs/2026-11-29-provider-boundaries-design.md`

## Global Constraints

- No model/provider behavior changes, new vendors, dependencies, API schema changes, or user-facing copy.
- Preserve AI grounding, classifier-before-retrieval behavior, tool handoff, streaming, retry bounds, and origin validation.
- TypeScript strict; no `any`; external provider data remains validated.

## Review Focus

- Neon, OpenAI, Gemini, custom endpoint, and ChatGPT-plan model selection preserve their current paths and reasoning options.
- Provider creation failures remain explicit and do not silently fall back to another provider.
- Embeddings in web and Functions keep identical dimensions and model ID; mismatched vectors must still fail validation.
- Voice provider unavailable/configuration errors retain their current behavior and provider registry.
- No provider metadata is added to public API or persisted settings in this refactor.

---

### Task 1: Isolate model-provider construction

**Files:**

- Create: `apps/web/lib/agent/model-providers.ts`
- Modify: `apps/web/lib/agent/models.ts`
- Modify: `apps/web/package.json` to include any new agent/voice tests in the existing test script
- Modify: `apps/functions/src/ai.ts`
- Test: create `apps/web/lib/agent/model-providers.test.ts` and `apps/functions/src/ai.test.ts`
- Modify: `docs/TECH-STACK.md` to state which AI surfaces are adapter-based and which remain fixed

**Interfaces:**

- Consumes: Existing `AgentModelSpec`, model IDs, reasoning settings, and gateway environment variables.
- Produces: Internal chat-provider strategy registry in `model-providers.ts`, re-exported through the existing `models.ts` facade. Functions `neon()` and embedding construction share a normalized gateway-config helper. Public call signatures remain stable.

- [ ] **Step 1: Add tests** covering each existing chat provider selection, reasoning-option mapping, custom API origin use, and missing key/gateway configuration; add Functions tests for gateway config normalization, provider cache reuse, and embedding model selection.
- [ ] **Step 2: Run** the focused tests and verify RED is caused by the missing provider module/test contract, not test setup.
- [ ] **Step 3: Extract the web provider constructors and reasoning capability selection** into `model-providers.ts`; re-export through `models.ts` without changing callers.
- [ ] **Step 4: Normalize the Functions gateway URL/token once** and use the same normalized config for Neon chat and OpenAI-compatible embeddings.
- [ ] **Step 5: Add `src/ai.test.ts` to the Functions test script and run** `pnpm --filter @systemcraft/web test` and `pnpm --filter @systemcraft/functions test`.
- [ ] **Step 6: Document** that chat model factories are strategy-based, while provider selection/UI schemas and the Functions embedding provider remain explicit integration work.
- [ ] **Step 7: Run** `pnpm typecheck` and `pnpm lint`.

### Task 2: Preserve the voice adapter contract

**Files:**

- Modify: `apps/web/lib/voice/adapters.ts` to use the shared provider ID type
- Modify: `apps/web/lib/voice/catalog.ts` to use the same shared provider ID type
- Modify: `apps/web/package.json` to include the adapter contract test
- Test: create `apps/web/lib/voice/adapters.test.ts`

**Interfaces:**

- Consumes: Existing `VoiceProviderDefinition`, `registerVoiceProvider`, `voiceProvider`, and voice catalog.
- Produces: A single provider ID union from `packages/shared/src/schemas/voice-ai.ts` consumed by both registry and catalog; keep the existing adapter API stable.

- [ ] **Step 1: Add contract tests** for built-in registration, unknown IDs, replacement/restoration, and Chatterbox transcription fallback; also assert catalog provider IDs validate against the shared schema.
- [ ] **Step 2: Run the focused test** and confirm RED is the Node runner's unsupported parameter-property syntax or a missing test contract, not a provider behavior mismatch.
- [ ] **Step 3: Replace the duplicated provider ID unions** with aliases of shared `VoiceProvider` and rewrite the unavailable-error constructor without changing its fields/message.
- [ ] **Step 4: Include the test in the web test script and run** `pnpm --filter @systemcraft/web test`, then `pnpm typecheck` and `pnpm lint`.
