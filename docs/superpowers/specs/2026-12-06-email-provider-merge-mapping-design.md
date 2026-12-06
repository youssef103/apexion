# Email provider merge-field mapping

## Status

Product direction approved by Youssef on 2026-12-06. Builder-check questions are resolved against the current connector code and provider API documentation; implementation has not started. Do not commit, apply database migrations, or deploy without explicit approval.

## Intent

Let workspace owners use recipient-dependent merge tokens in email campaigns without sending literal tokens or building an app-side per-recipient delivery loop. Owners map SystemCraft custom fields to native fields in each connected email provider; provider campaigns then resolve those fields at delivery time.

## Product decisions

- Use provider-native campaign personalization, not an app-side send loop.
- Put custom-field mappings inside each provider's settings, not in a cross-provider CRM matrix.
- Map only to existing provider fields. Do not create provider fields automatically.
- Keep blocking sends with unmapped, unsupported, or otherwise unsafe recipient tokens; never deliver raw braces or silently strip them.
- Reuse the existing `marketingEmails` workspace feature flag; do not add another flag.
- Permit recipient-token campaigns only for explicit CRM contact selections. A one-campaign provider audience is built from exactly those contacts; provider-managed lists/segments are never substituted. Plain campaigns retain their existing audience options.
- Customer.io has dynamic profile attributes and no account-wide custom-field catalog; let the owner enter the attribute key manually and write the mapped value only to the selected profiles. Do not create a global field definition.
- Workspace custom values continue to resolve in SystemCraft before campaign creation.
- Mailchimp merge fields are audience-specific, so its settings must scope mappings to a selected audience/list. Other providers may use account-level mappings if their field model is account-wide.

## Proposed experience

The Emails area gains a connected-provider settings surface. Each provider has a settings action; its settings show SystemCraft custom fields as rows and provider fields as selectable targets. Providers with audience-specific fields also require the owner to select the audience before editing mappings. Catalog-backed provider choices are fetched through the server using that workspace's stored credential. Customer.io uses a manually entered attribute key because its profile attributes have no account-wide catalog; explain that the mapping writes the key/value to selected profiles but does not define a global property. The browser never receives provider credentials.

Standard contact tokens (`contact.email`, `contact.first_name`, and `contact.last_name`) use fixed connector mappings where the provider supports them. Custom-field mappings are explicit and use stable SystemCraft field IDs internally so changing a display name does not break the mapping. The owner can refresh the remote-field list and save mappings. Remote field creation and custom-value mapping are out of scope.

## Send behavior

At send time, parse tokens from subject, HTML, and text. Resolve workspace custom values locally. Translate supported contact and custom-field tokens into the selected provider's documented native syntax. Preserve fallback behavior only where that connector can express it safely; if a fallback or token cannot be represented without risking a blank or literal value, block the send with localized, generic guidance.

For recipient-token campaigns, create an isolated campaign audience containing exactly the explicitly selected CRM contacts, and sync their mapped CRM values before sending. Use a disposable provider list/segment where required; Loops can use its campaign-level audience filter to target the exact selected email addresses. Never substitute a workspace/provider list or segment. If any requested contact cannot be resolved, has no usable email, or cannot be synced, block the entire send before creating a campaign; never partially send. Reject duplicate selected contacts whose emails normalize to the same address, because provider audiences deduplicate by email and cannot safely render two contact records for one address. Non-personalized campaigns retain existing audience behavior.

For Customer.io, a private `sk_` API key is required for the App and Track API operations used by this flow. After adding selected IDs to a manual segment, fetch every page of segment membership and compare the complete normalized recipient set before creating the newsletter; the add-members endpoint alone does not verify that those profiles exist. If credentials or membership results cannot prove the exact set, refuse the tokenized send.

Persist any provider-created audience reference with the campaign while it is needed. Retain it until the provider confirms the campaign is terminal (sent or failed), then delete only the temporary list/segment/membership, never the provider contact records. Mapped CRM values update only the explicitly selected provider contacts and remain on those contacts after audience cleanup. For scheduled campaigns, keep the audience through scheduled delivery. On ambiguous timeouts or unknown status, do not delete the audience prematurely; retry status checks and cleanup through the existing scheduled jobs path. If a provider cannot guarantee exact recipients, report campaign completion, or safely remove a persistent temporary audience, refuse recipient-token sends through that connector rather than weakening the recipient-scope guarantee. Send failures must not mark the campaign sent.

Before any provider side effect, validate that each token has a valid mapping for the chosen provider and (when applicable) audience, that the provider supports that token's context (subject/body/URL), and that the required audience can be resolved. Return a safe actionable error; do not expose raw provider diagnostics.

## Provider scope

Initial adapters are the existing Mailchimp, Brevo, Customer.io, and Loops email connectors. Use an audience-scoped static segment in Mailchimp, a temporary list in Brevo, a temporary manual segment in Customer.io, and a campaign-level exact-recipient filter in Loops. Each adapter must document and test field discovery, exact recipient membership, mapped contact updates, native token syntax, terminal-state checks, persistent-audience cleanup, and fallback support. Confirm the provider APIs at implementation time; a connector that cannot meet the safety contract must refuse recipient-dependent sends rather than claim support.

## Data and API design

- Keep all reads and writes workspace-scoped through the existing `ownerProcedure` and `packages/db` patterns.
- Store mappings with the workspace/provider credential; represent audience-scoped mappings with an audience key. Persist the temporary audience identifier and cleanup state with the campaign so scheduled sends survive restarts. Do not return or log encrypted credentials.
- Add contract-first oRPC input/output schemas for listing provider fields and reading/writing mappings. Provider field discovery and mapping writes must be authenticated and gated by `marketingEmails`; validate Customer.io's manually entered attribute key against the provider's documented naming rules.
- Any required schema change must be a new reviewed migration. The existing development migration is still unapplied; do not apply either migration without explicit approval.
- Data sync must use only requested workspace contacts and mapped fields; do not fetch or export unrelated CRM records.

## Goals

1. Owners can map custom fields per connected provider without leaving the email integration area.
2. A campaign's recipient-dependent tokens are either rendered by the provider from the correct contact fields or rejected before send.
3. Standard contact tokens and custom-field tokens behave consistently across every adapter that advertises support.
4. No provider credentials or raw provider errors are exposed to clients.

## Non-goals

- Per-recipient sending from SystemCraft.
- Automatic creation or mutation of provider field definitions.
- Importing provider audience data into the CRM or syncing unmapped fields.
- Adding a new email provider, multi-account-per-provider support, or general-purpose integration mapping UI.
- Changing the existing behavior for campaigns without recipient-dependent tokens.

## Acceptance criteria

- Mapping settings work in English and Arabic (RTL) and show connection, loading, empty, stale-field, manual-key, and error/retry states.
- Mapping changes are isolated by workspace, provider, and audience when required.
- Tests cover each provider's documented native syntax, exact recipient membership in the campaign audience, duplicate-email refusal, mapped field updates, supported fallback cases, unsupported-token refusal, stale/missing mappings, workspace isolation, whole-send refusal on incomplete CRM recipient resolution, safe cleanup after terminal sends, retention of scheduled/unknown-status audiences, and no provider side effects on preflight failure.
- Campaign tokens are never sent literally when mapping or provider support is absent.
- Existing non-personalized campaign sends and scheduling are unchanged.
- `pnpm verify` passes. Signed-in browser QA exercises mapping setup and a safe test campaign for every supported provider without sending real campaigns to recipients.

## Builder-owned details

Choose the smallest settings placement consistent with the existing Emails screen, exact mapping persistence shape, provider field discovery methods, safe localized copy, and per-provider token/fallback coverage. Report connector gaps explicitly rather than weakening the refusal behavior.

## Provider API references

- Mailchimp: [static segments](https://mailchimp.com/developer/marketing/concepts/audiences/segments), [add member to segment](https://mailchimp.com/developer/marketing/api/lists/segments/create-segment-member/), [delete segment](https://mailchimp.com/developer/marketing/api/lists/segments/delete-segment/).
- Brevo: [create contact](https://developers.brevo.com/reference/create-contact), [get contacts in a list](https://developers.brevo.com/reference/get-contacts-from-list), [get campaign status](https://developers.brevo.com/reference/get-email-campaign).
- Customer.io: [manual segments](https://docs.customer.io/messaging/segmentation/manual-segments/), [create manual segment](https://docs.customer.io/integrations/api/app/tag/segments/createmansegment/), [add contacts to a segment](https://docs.customer.io/integrations/api/track/tag/track-segments/add_to_segment/), [get one-time send status](https://docs.customer.io/integrations/api/app/tag/newsletters/getNewsletters/).
- Customer.io auth and verification: [private keys work across App and Track APIs](https://docs.customer.io/accounts/settings/managing-credentials/#public-and-private-keys), [list segment membership](https://docs.customer.io/integrations/api/app/tag/segments/getsegmentmembership/).
- Loops: [campaign targeting](https://loops.so/docs/api-reference/update-campaign), [get campaign status](https://loops.so/docs/api-reference/get-campaign), [contact properties](https://loops.so/docs/api-reference/list-contact-properties), [personalization syntax](https://loops.so/docs/creating-emails/personalizing-emails).

These establish the intended provider-side primitives, not an unconditional guarantee that every credential/account supports them. Adapters must verify provider responses and refuse unsupported behavior safely.
