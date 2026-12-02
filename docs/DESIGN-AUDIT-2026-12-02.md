# Design and technical audit — 2026-12-02

Scope: the whole `apps/web` surface (62 static pages, 24 dynamic routes, 314 `.tsx` components) plus `packages/design-system`.

Method: `impeccable detect` over source and live URLs (1440×900, 768×1024, 390×844), axe-core 4.x over rendered routes with the saved owner session, full-page screenshots reviewed surface by surface, and a code pass for contrast, tokens, i18n, semantics, and motion. Light and dark themes were sampled; Arabic RTL was attempted.

> **Blocking caveat found during the audit.** The current working tree does not compile. The dev server that was already running served several routes from cache, then returned 500 for every freshly compiled route:
>
> `Module not found: Can't resolve '@ai-sdk/gateway'`
> `apps/web/lib/voice/adapters.ts:3` → `lib/orpc/handlers/voice-ai.ts` → `lib/orpc/router.ts` → `lib/auth/viewer.ts` → pages.
>
> `@ai-sdk/gateway` is not in `apps/web/package.json` (`@ai-sdk/google` and `@ai-sdk/openai` are), and it does not resolve from `apps/web` (`ERR_MODULE_NOT_FOUND`). This is uncommitted voice-AI work, not a design defect, but it blocks the production build and prevented rendered checks on `/ar/*`, agency settings, and the widget session. Findings below come from routes that rendered before the break plus code review; coverage gaps are listed at the end.

---

## Audit Health Score

| #   | Dimension                 | Score | Key finding                                                                                          |
| --- | ------------------------- | ----- | ---------------------------------------------------------------------------------------------------- |
| 1   | Accessibility             | 2     | Critical unlabeled controls, missing separator values, 80 English `aria-label`s in an Arabic UI       |
| 2   | Performance               | 3     | No `next/image`/lazy loading on any of the 9 images; every dashboard route blocks on an inbox prefetch |
| 3   | Theming                   | 3     | Token system and dark mode hold up; 65 raw palette colours in 27 files and a split page-title scale   |
| 4   | Responsive Design         | 3     | No horizontal overflow across ~50 desktop routes and clean mobile auth/widget preview; 20 px targets   |
| 5   | Implementation Integrity  | 2     | Bilingual UI ships English-only strings; template copy and chart bugs in marketing/reports            |
|     | **Total**                 | **13/20** | **Acceptable — significant work needed**                                                           |

Rating bands: 18–20 excellent, 14–17 good, 10–13 acceptable, 6–9 poor, 0–5 critical.

## Implementation Integrity Verdict

**Fail (partial).** The product has a real design system — one token file, one component library, documented motion, accent colours derived from the owner's widget colour with automatic foreground contrast. But the system is not enforced. A second generation of pages (knowledge, appointments, media, agency, portal) uses `text-3xl` page titles where `docs/DESIGN.md:248` specifies `text-2xl`, and 65 status colours bypass the semantic tokens. More seriously, the product is sold as bilingual (`en`/`ar` catalogs exist and are complete) while large surfaces — inbox tabs and states, breadcrumbs, portal nav, media dialogs, booking copy, 80 accessible names — are hardcoded English. That is not a polish gap; it is a different product for Arabic users.

---

## Executive summary

- **Score 13/20 (Acceptable).** 1 P0, 6 P1, 14 P2, 6 P3.
- **P0:** the working tree does not build (`@ai-sdk/gateway` missing).
- **Top issues:** low-contrast headline over the landing video (1.6–1.8:1), unlabeled workflow form controls, missing values on the inbox split-pane separator, white chart numerals on amber/cyan series (2.1–2.4:1), and English-only accessible names in the Arabic UI.
- **What is working:** the design system, dark mode, accent contrast, keyboard-accessible drag-and-drop, motion-reduce discipline, and the overall dashboard coherence are genuinely good.
- **Recommended first pass:** fix the build, then `/impeccable harden` (ARIA + i18n), `/impeccable polish` (contrast + dark panels), `/impeccable clarify` (ad-manager copy), `/impeccable typeset` (heading scale + 9 px text), `/impeccable optimize` (images + prefetch), and re-run `/impeccable audit`.

---

## Detailed findings

### P0 — Blocking

**1. Production build is broken by an undeclared dependency**
- **Location:** `apps/web/lib/voice/adapters.ts:3`; also `lib/orpc/handlers/voice-ai.ts`, `lib/orpc/router.ts`.
- **Category:** Implementation integrity (build).
- **Impact:** every route that triggers a fresh compile returns 500; `pnpm build` will fail. The audit itself lost `/{ar}/*`, agency settings, and the live widget because of it.
- **Standard:** n/a (build correctness).
- **Recommendation:** add `@ai-sdk/gateway` to `apps/web/package.json` at the version the `ai` SDK expects (the lockfile resolves 4.0.146 / 4.0.102), or drop the direct import and use the gateway through `ai`. Then `pnpm install` and re-run `pnpm build`.
- **This is outside the Impeccable command set**; fix it before any design work is verified.

### P1 — Major

**2. Landing headline fails contrast over bright video frames**
- **Location:** `apps/web/components/landing/hero.tsx:17`, over `components/landing/background-video.tsx`.
- **Category:** Accessibility.
- **Evidence:** detector measured **1.6:1 at 390×844** and **1.8:1 at 1440×900** on the first headline line ("Stop answering"); 3:1 is required for large text.
- **Impact:** the product promise is intermittently unreadable depending on the loop frame; this is the first thing a visitor sees.
- **Standard:** WCAG 1.4.3.
- **Recommendation:** add a top-down scrim (e.g. `bg-linear-to-b from-black/55 via-black/20 to-transparent`) or a soft text shadow, or dim the video behind the hero band. Keep the glow CTA untouched.
- **Suggested command:** `/impeccable polish`

**3. White chart numerals on amber/cyan/green series fail contrast**
- **Location:** `apps/web/components/reports/widgets/report-charts.tsx:66` (funnel value uses `text-primary-foreground` on `--series-*`).
- **Category:** Accessibility / Theming.
- **Evidence:** computed contrast against `#f59e0b` **2.15:1**, `#06b6d4` **2.43:1**, `#16a34a` **3.30:1**, `#8b5cf6` **4.23:1**. All below 4.5:1 at 12 px.
- **Impact:** funnel values disappear for low-vision users and in glare; the chart's only quantitative labels are the numbers.
- **Standard:** WCAG 1.4.3.
- **Recommendation:** pick the foreground per series (reuse `readableTextColor` from `@systemcraft/shared`) or darken series-1/2/4 and keep white.
- **Suggested command:** `/impeccable polish`

**4. Amber status badges fail contrast in reports and source rows**
- **Location:** `components/reports/prebuilt/ads.tsx:166`, `components/reports/prebuilt/appointment.tsx:172`, `components/knowledge/source-row.tsx:230`, `components/settings/email-services-screen.tsx:247`.
- **Category:** Accessibility / Theming.
- **Evidence:** axe-core `color-contrast` (serious) on `/dashboard/reports/google-ads-report` and `/dashboard/reports/meta-ads-report`, two rows each. Class pair `text-amber-700` on `bg-amber-500/15`.
- **Impact:** status text ("Pending", "Processing") is the only thing distinguishing states; it is hard to read.
- **Standard:** WCAG 1.4.3.
- **Recommendation:** use `text-amber-900`/`text-warning-text` (as `reports/prebuilt/table-parts.tsx:537` already does) or a solid amber chip.
- **Suggested command:** `/impeccable polish`

**5. Unlabeled form controls (critical)**
- **Location:** `components/workflows/workflows-settings-screen.tsx:185,195` (date inputs) and `components/workflows/workflows-overview-screen.tsx:167,189` (select triggers).
- **Category:** Accessibility.
- **Evidence:** axe `label` (critical) ×2 and `button-name` (critical) ×2. `FieldLabel` is rendered without `htmlFor` and the control has no `id`/`aria-label`. Systemically, **156 of 313 `FieldLabel` uses** have no `htmlFor`; only 157 do (some of the rest are implicitly associated by wrapping the control).
- **Impact:** screen readers announce "edit text, blank" / "combobox" with no name; voice control cannot target the field.
- **Standard:** WCAG 1.3.1, 4.1.2.
- **Recommendation:** give every control an `id`, pass it to `FieldLabel htmlFor`, or wrap the control inside the label. Add an axe check to CI over the top 20 routes.
- **Suggested command:** `/impeccable harden`

**6. Inbox split-pane separator is missing its ARIA values (critical)**
- **Location:** `components/inbox/inbox.tsx:437` (`PaneHandle` → `ResizableHandle` with only `aria-label`).
- **Category:** Accessibility.
- **Evidence:** axe `aria-required-attr` (critical) ×2 on `/dashboard/inbox`; the element is `role="separator"` with `aria-orientation` but no `aria-valuenow`/`aria-valuemin`/`aria-valuemax`.
- **Impact:** keyboard/screen-reader users cannot tell the pane sizes or operate the separator meaningfully.
- **Standard:** WCAG 4.1.2.
- **Recommendation:** feed the panel sizes into `aria-valuenow`/`min`/`max` (react-resizable-panels exposes them) and support arrow keys, or render a plain `div` if the handle is decorative.
- **Suggested command:** `/impeccable harden`

**7. Arabic locale ships English-only accessible names and UI strings**
- **Location:** representative: `components/dashboard/page-title.tsx:96–152` (breadcrumb labels + `aria-label="Breadcrumb"`), `components/inbox/inbox.tsx:135,412,438`, `components/inbox/composer.tsx:225–276`, `components/booking/slot-picker.tsx:87,118`, `app/portal/layout.tsx:18–47`, `components/knowledge/source-row.tsx:97–127`, `components/media/media-dialogs.tsx:676`, `components/dashboard/dropzone.tsx` ("or browse").
- **Category:** Accessibility / Implementation integrity.
- **Evidence:** **80 hardcoded English `aria-label` strings**; complete `ar` catalogs exist (`i18n/messages/ar/*.json`), so these are omissions, not policy. `pnpm i18n:check` passes because it only compares keys.
- **Impact:** an Arabic screen-reader user gets English control names; an Arabic owner sees English breadcrumbs, tabs, and dialog buttons.
- **Standard:** WCAG 3.1.2 (language of parts), 4.1.2.
- **Recommendation:** move every literal into the matching namespace (en + ar), localise breadcrumb labels from the route table rather than a second hardcoded map, and add a lint/test that flags string literals in `aria-label`, `placeholder`, and JSX text.
- **Suggested command:** `/impeccable harden`

### P2 — Minor (fix before release)

**8. `aria-label` on plain spans (avatar fallbacks, drag handles, loading containers)**
- **Location:** `components/landing/trust-row.tsx:34` (and the same TrustRow on every auth page), `components/crm/opportunities/pipelines-tab.tsx:368–375` (draggable span), `components/crm/merge/duplicates-screen.tsx:239` (loading div).
- **Evidence:** axe `aria-prohibited-attr` (serious) ×3 on `/`, `/auth/sign-in`, `/auth/sign-up`, `/auth/forgot-password`; plus x2 on `/dashboard/crm/opportunities/pipeline` and x1 on `/dashboard/crm/duplicates`.
- **Impact:** the accessible name is ignored by some AT; the trust row's "Knowledge base" / "Declines off-topic messages" labels are decorative to screen readers.
- **Standard:** WCAG 4.1.2.
- **Recommendation:** add `role="img"` to labelled `AvatarFallback`s, `role="button"` + keyboard handling to the reorder grips, and `role="status"`/`aria-busy` to the scanning container.
- **Suggested command:** `/impeccable harden`

**9. Two `<main>` landmarks on every agency route**
- **Location:** `apps/web/app/agency/layout.tsx:65` inside `DashboardChrome` → `SidebarInset` (a `<main>`).
- **Evidence:** axe `landmark-main-is-top-level`, `landmark-no-duplicate-main`, `landmark-unique` on `/agency`, `/agency/permissions`, `/agency/settings/features`.
- **Impact:** the landmark menu lists two "main" regions; keyboard users jump into the wrong one.
- **Standard:** WCAG 1.3.6 / 2.4.1.
- **Recommendation:** change the agency inner wrapper to `<div>` (or make `SidebarInset` configurable) so there is one `<main>`.
- **Suggested command:** `/impeccable harden`

**10. Invalid list structure in the agency settings sidebar**
- **Location:** `components/agency/agency-sidebar.tsx:129–161` — `<ul>` contains `<div>` group wrappers around `<li>` items.
- **Evidence:** axe `list` (serious) ×1 and `listitem` (serious) ×14 on `/agency/settings/features`.
- **Impact:** screen readers stop announcing the submenu as a list; counts are wrong.
- **Standard:** WCAG 1.3.1.
- **Recommendation:** make each group an `<li>` containing a nested `<ul>`, or flatten the header into an `<li role="presentation">`.
- **Suggested command:** `/impeccable harden`

**11. Nested interactive control inside a button**
- **Location:** `components/crm/contact-detail/contact-identity.tsx:720–737` — `<span role="button" tabIndex={0}>` inside a `<button>` disclosure.
- **Impact:** focus order and activation are ambiguous; the inner "add opportunity" action can be swallowed by the outer toggle.
- **Standard:** WCAG 4.1.2 (nested interactive).
- **Recommendation:** move the action out of the button (sibling in a header row) or make the outer element a heading with a separate toggle button.
- **Suggested command:** `/impeccable harden`

**12. Heading hierarchy is inconsistent and sometimes missing**
- **Location:** `components/marketing/emails-screen.tsx:611`, `components/marketing/ad-manager-screen.tsx:460,519`, `components/marketing/social-planner-screen.tsx`, `components/reports/reports-screen.tsx:59`, `components/reports/report-builder.tsx:654,675`, `app/booking/booking-view.tsx` (invalid state), `app/portal-expired/page.tsx`, kanban `opportunities-tab.tsx:1310` (h3 under h1).
- **Evidence:** axe `page-has-heading-one` on `/dashboard/marketing/{ad-manager,emails,social-planner}`, `/booking`; `heading-order` on opportunities/tasks; reports mix h1/h2 for the same level.
- **Impact:** screen-reader navigation jumps levels; "Emails" and "Ad Manager" pages have no page title at all.
- **Standard:** WCAG 1.3.1, 2.4.6.
- **Recommendation:** one h1 per page (the visible page title), h2 for sections, h3 for cards. Add an axe `page-has-heading-one` gate to CI.
- **Suggested command:** `/impeccable typeset`

**13. Two page-header generations**
- **Location:** 29 pages use `font-display text-3xl` (knowledge, appointments, media, agency, portal) while `docs/DESIGN.md:248` and ~16 pages use `text-2xl`; `/dashboard/agent` also uses `text-2xl font-semibold` without the pixel face.
- **Impact:** the title size and weight jump as the owner moves between sections; the document is no longer the source of truth.
- **Standard:** implementation integrity (design-system drift).
- **Recommendation:** pick one (the doc says `text-2xl font-semibold tracking-[-0.03em]`) and apply it through a `PageHeader` component rather than per page.
- **Suggested command:** `/impeccable layout`

**14. Form-control and focus-indicator contrast below 3:1**
- **Location:** `apps/web/app/globals.css:22` (`--input: oklch(0.75 0 0)`) + `packages/design-system/src/components/ui/input.tsx` border; `--ring: oklch(0.708 0 0)` in `tokens.css`.
- **Evidence:** `#aeaeae` on white = **2.22:1**; dark `--input` `#5c5c5c` on card `#1d1d1d` = **2.58:1**; default `--ring` on white = 2.58:1. Dashboard overrides `--ring` with `color-mix`, but the shared theme does not.
- **Impact:** field boundaries and focus rings are hard to see; WCAG 1.4.11 requires 3:1 for UI component boundaries and states.
- **Standard:** WCAG 1.4.11.
- **Recommendation:** move `--input` to ~`oklch(0.62)` in light and `--ring` to ~`oklch(0.6)`, or add a 1 px inner border plus background fill for inputs.
- **Suggested command:** `/impeccable polish`

**15. Chart axes are broken or unreadable**
- **Location:** `components/workflows/workflows-overview-screen.tsx:42–88` (SVG `viewBox 0 0 560 160` with `h-40 w-full` → default `preserveAspectRatio` centres the plot, so points do not align with the full-width labels; no y-axis values) and the ads report line charts (`components/reports/prebuilt/ads.tsx`) where 28 daily ticks collapse to "O… N… N…".
- **Impact:** the chart is the main content on Overview and Ads reports, and it misrepresents where the data sits; the ads chart is not readable.
- **Recommendation:** stretch with `preserveAspectRatio="none"` (or a responsive wrapper), reduce tick density/format ("Oct 21" every 7 days rather than all 28), add y-axis values and a value tooltip. Move to one chart primitive instead of four bespoke SVGs.
- **Suggested command:** `/impeccable polish`

**16. Raw palette colours instead of semantic status tokens**
- **Location:** 65 occurrences across 27 files, e.g. `components/knowledge/source-row.tsx:115,230`, `components/inbox/message-thread.tsx:197`, `components/tenant/tenant-banner.tsx:26`, `components/crm/tasks/task-status.tsx:26`.
- **Impact:** status colour drifts between amber-700/800/900, and dark-mode variants are added ad hoc; the same "processing" state looks different on two screens.
- **Standard:** implementation integrity (theming drift).
- **Recommendation:** route statuses through `--warning`/`--warning-text`/`--destructive` plus a `StatusBadge` component; keep the raw pastels only for sticky notes, which are intentionally fixed.
- **Suggested command:** `/impeccable polish`

**17. 9–10 px labels in the workflow and report surfaces**
- **Location:** `components/workflows/builder-panels.tsx:395,417`, `components/workflows/sticky-notes.tsx:88,193`, `components/workflows/workflow-canvas.tsx:381,453`, `components/workflows/workflows-overview-screen.tsx:134`, `components/reports/prebuilt/audit.tsx:102`.
- **Impact:** below the 12 px floor used elsewhere; unreadable on a laptop at 100% and inaccessible when zoomed out.
- **Standard:** WCAG 1.4.4 (resize) is met, but legibility is not; the design doc's type floor is 11 px for meta text.
- **Recommendation:** raise to 11–12 px and reduce content instead of shrinking type; badges can be 11 px.
- **Suggested command:** `/impeccable typeset`

**18. Dark-mode inbox panels merge into the canvas**
- **Location:** `apps/web/app/globals.css:31–37` (`--background 0.185`, `--card 0.231`, `--border` 10% white) applied to `components/inbox/inbox.tsx` cards.
- **Evidence:** dark screenshot shows three panels with almost no edge against the page; light mode gets separation from white cards + 1 px border.
- **Impact:** the three-pane inbox loses its structure at night, the most-used surface after the dashboard.
- **Recommendation:** raise dark `--card` to ~0.25 and/or add a `ring-1 ring-white/8` on inbox cards; verify against the sidebar.
- **Suggested command:** `/impeccable polish`

**19. Ad Manager first-run screen reads as a template**
- **Location:** `components/marketing/ad-manager-screen.tsx:460–520`; copy in `i18n/messages/en/marketing.json:379–398`.
- **Evidence:** "Welcome To Ad Manager", "One Platform. Unlimited Possibilities", six identical feature cards with unverifiable claims ("Proven templates", "Detailed performance analytics", "Seamless conversion tracking").
- **Impact:** it breaks the sentence-case, plain-copy voice in DESIGN.md §4/§9, promises capabilities the product may not have, and looks interchangeable with any SaaS template — exactly what the design document says not to do.
- **Standard:** design/copy rules (`AGENTS.md`, DESIGN.md).
- **Recommendation:** replace with one honest activation screen: what the feature does today, the one action (connect an account), and the real prerequisites. Delete the six-card grid or make it a two-line summary.
- **Suggested command:** `/impeccable clarify` (then `/impeccable distill`)

**20. Sidebar expand/collapse targets are 20 × 20 px**
- **Location:** `packages/design-system/src/components/ui/sidebar.tsx:567` (`w-5`, `aspect-square`, `md:after:hidden`), used at `components/dashboard/nav-main.tsx:469`.
- **Impact:** the chevron is 20 px on desktop with the 12 px expanded hit area removed at `md`; WCAG 2.5.8 asks for 24 px minimum.
- **Recommendation:** make it 24 px (or `size-6`) and keep the pseudo-element hit area at all sizes.
- **Suggested command:** `/impeccable adapt`

**21. "Delivered" bar is hardcoded to 100 % while the value is 0**
- **Location:** `components/marketing/emails-screen.tsx:689–693` (`percent={100}`).
- **Impact:** the chart shows a full blue bar labelled 0 delivered; users read the bar, not the number.
- **Recommendation:** label it as a baseline ("all delivered") or derive the width from the value; if the intent is a 100 % reference, drop the bar and use a divider.
- **Suggested command:** `/impeccable clarify`

**22. Images bypass optimisation everywhere**
- **Location:** 9 `<img>` with `eslint-disable @next/next/no-img-element`: `components/media/file-thumbnail.tsx:33`, `file-preview.tsx:47`, `widget/widget-attachments.tsx:42`, `inbox/message-attachments.tsx:26`, `reports/widgets/widget-view.tsx:312`, `reports/report-builder.tsx:647`, `settings/company-settings-screen.tsx:338`, `sites/page-builder.tsx:329`, `app/media/shared/[token]/page.tsx:33`.
- **Impact:** no lazy loading, no `srcset`, no width/height → CLS in media grids and chat attachments; 0 images have `loading="lazy"`.
- **Recommendation:** use `next/image` with `unoptimized` for presigned S3 URLs, or at minimum add `loading="lazy"` + `decoding="async"` + explicit dimensions to list/grid images.
- **Suggested command:** `/impeccable optimize`

**23. Every dashboard route blocks on an inbox prefetch**
- **Location:** `apps/web/app/dashboard/layout.tsx:50–54` — `fetchQuery(widgetSettings.get)` then `prefetchQuery(inbox.list)` for any workspace with inbox enabled.
- **Impact:** a full conversation list is fetched before any dashboard page can render, even on Reports or Settings; adds latency and DB work to every navigation.
- **Recommendation:** move the inbox prefetch into the inbox route/layout and let the badge fetch independently.
- **Suggested command:** `/impeccable optimize`

### P3 — Polish

**24. Empty action-column headers in marketing tables** — `empty-table-header` (minor) on countdown timers, snippets, trigger links. Add an `sr-only` "Actions" header. `/impeccable harden`

**25. Auth and dead-end pages have no landmarks or brand** — axe `region` ×2 on all auth pages (brand link + showcase panel outside landmarks), no `<main>` on `/portal-expired`; booking-invalid and portal-expired are generic cards with no logo. Wrap in `<main>`, mark the showcase `aria-hidden`, and reuse the logo mark. `/impeccable harden`

**26. Report tab strip wraps to a second line** — `components/reports/reports-screen.tsx` tabs at 1440 px break "Local Marketing Audit" onto its own row. Use a scrollable `TabsList` or an overflow menu. `/impeccable layout`

**27. Ads report copy and dates** — "Cost per conversion" and "Spend per conversion" are synonyms with different values ($46.73 vs $271); the banner uses ISO dates (`2026-10-29 – 2026-11-27`) while the table uses US dates (`11/27/2026`). Rename the metrics and use one date format. `/impeccable clarify`

**28. Animated surfaces without `motion-reduce`** — `components/landing/mobile-menu.tsx:62–63` are the only entrance animations without a reduced-motion guard (91 of 124 animation usages are guarded — good coverage otherwise). `/impeccable polish`

**29. 177 hand-written `<button>` elements** — 63 files bypass `Button`/`IconButton`, and a fair share omit an explicit `type`. Most are legitimate row/breadcrumb controls, but interaction states (focus rings, press scale) drift from the design system. Add `type="button"` and use `Button variant="ghost"`/`IconButton` where possible. `/impeccable polish`

---

## Patterns and systemic issues

1. **i18n is a catalog, not a product.** Arabic catalogs are complete, but English literals are scattered across components and accessible names. The parity check cannot see them. This is the single biggest integrity gap.
2. **Field labels are frequently unassociated.** 156 `FieldLabel` uses without `htmlFor` produce the two critical axe findings and will produce more as pages are added. Fix the primitive (auto-id via `useId`) rather than each call site.
3. **Two design generations.** Page titles (2xl vs 3xl), brand colours (tokens vs raw palette), and chart primitives (four bespoke SVGs) split the app into "old" (dashboard, reports) and "new" (knowledge, agency, media, portal) styling.
4. **Marketing/product copy drift.** Title-case slogans and six-card feature grids belong to a template, not to the documented sentence-case voice.
5. **Dark mode is one shade too flat.** Panels rely on a 10 % white border that disappears on OLED/low-brightness screens.

## Positive findings

- **Token architecture is real:** `packages/design-system/src/styles/tokens.css` centralises color, radius, motion, breakpoints, and shadow; marketing/auth/app themes coexist cleanly, and the `/booking` page is correctly pinned to `.light`.
- **Accent accessibility is handled properly:** `readableTextColor` picks the widget foreground, `DashboardAccentProvider` derives `--brand`, `--primary`, and a mixed `--ring`, so a yellow widget still yields readable buttons.
- **Motion discipline is above average:** 91 `motion-reduce` guards, entrance animations use transform/opacity/filter only, no global `0.01 ms` kill, no `will-change`, no animated icon library.
- **Keyboard drag-and-drop:** all four dnd-kit surfaces (`crm/pipeline-tab.tsx:264`, `tasks-tab.tsx:780`, `opportunities-tab.tsx:428`, `sites/page-builder.tsx:188`) include `KeyboardSensor` + `sortableKeyboardCoordinates` and screen-reader instructions.
- **Icon buttons are labelled by construction:** `IconButton` makes the accessible name and tooltip the same required prop; axe found no unnamed buttons outside the one workflow select.
- **Semantics are mostly right:** one `<main>` on dashboard routes, labelled navs, `<table>` with `th`, real `<label>`/`FieldError` + `aria-invalid` on forms, `aria-current` on nav, `aria-expanded` on disclosures.
- **No uppercase tracking labels, one font family, Lucide only, zero `console.log`, zero `any` type annotations.** The code conventions in `AGENTS.md` are largely honoured.
- **Empty and error states are written, not blank:** inbox, knowledge, duplicates, reports, workflows all carry explicit empty-state copy.
- **No horizontal overflow** on any of the ~50 rendered desktop routes at 1440, and mobile auth at 390 is clean.

## Recommended actions

1. **[P0] Fix the build** — declare `@ai-sdk/gateway` (or remove the import) before anything else; the audit's rendered evidence stops at this break.
2. **[P1] `/impeccable harden`** — associate form labels, fix the separator ARIA, `aria-prohibited-attr` spans, duplicate `<main>`, the agency list markup, and the English accessible names (start with inbox, breadcrumbs, portal).
3. **[P1] `/impeccable polish`** — landing hero scrim, chart series foregrounds, amber badges, input/ring contrast, dark inbox panel separation.
4. **[P2] `/impeccable typeset`** — one page-title scale, one h1 per page, raise 9 px labels.
5. **[P2] `/impeccable clarify`** — Ad Manager activation screen, ads-report metric labels and dates, "Delivered" bar.
6. **[P2] `/impeccable optimize`** — lazy-load the 9 images, move the inbox prefetch out of the dashboard layout.
7. **[P3] `/impeccable adapt`** — 24 px sidebar expand targets.
8. **Re-run `/impeccable audit`** after the fixes to measure the delta.

---

## Coverage and limits

- **Rendered + axe:** ~50 of 62 static routes (landing, auth, booking invalid, portal-expired, dashboard, agency, inbox, knowledge, appointments, channels, CRM tabs, marketing tabs, reports tabs, workflows tabs, media, notifications) at 1440; signed-out auth at 1440 and 390; dark mode on dashboard and inbox.
- **Not render-verified (blocked by the P0 build error, auth tokens, or missing fixtures):** `/ar/*` (RTL), `/dashboard/settings/*` and `/agency/settings/*` (redirect to `agency/settings/company`, which fails to compile), `/dashboard/sites/*`, `/portal/*` (needs a portal token), `/superadmin` (needs superadmin), contact/conversation/source/workflow-builder/report-builder detail pages, `/media/shared/[token]`, and the live widget session. These were covered by code review, not screenshots.
- **Widget:** verified through the real component in the Inbox → Settings preview; the live `/widget/[widgetId]?host=…` session fails on the build error, so touch behaviour and realtime states are untested.
- **False positives verified:** the `meta-refresh` and missing-h1 findings on `/auth/sign-in` came from scanning while authenticated (Next renders a redirect stub); `/dashboard/agent` and `/dashboard/live-demo` "no h1" came from scanning before their skeletons resolved. The `overused-font` advisory on Geist is the committed brand choice, not a defect.
- Tooling: dev server was started by the user before the session; no repository files were modified by this audit.

> Run as a subagent brief, so Impeccable's decision probe could not be answered interactively; the audit proceeded on the brief ("whole app, all components, all pages") and on the documented product context. This is the substitution the autonomy directive asks to disclose.

You can ask me to run these one at a time, all at once, or in any order you prefer.

Re-run `/impeccable audit` after fixes to see your score improve.
