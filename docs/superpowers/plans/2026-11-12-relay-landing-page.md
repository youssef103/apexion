# Relay Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the current one-viewport marketing home with a polished, responsive Relay-style workflow-automation showcase that has usable local demo interactions.

**Architecture:** Keep `app/page.tsx` server-rendered for metadata and isolate all browser state, animation lifecycle, dialog behavior, and canvas work in one client landing component. Use a page-scoped stylesheet for the intentionally distinct black-and-lime visual world, with semantic native controls and SVG/Canvas-built product illustrations rather than external assets.

**Tech Stack:** Next.js 16 App Router, React, TypeScript strict mode, Tailwind CSS, native HTML controls, inline SVG, Canvas 2D, CSS animations.

**Spec:** User-supplied Relay reconstruction brief in this conversation; `docs/PRD.md`, `docs/TECH-STACK.md`, `CONTEXT.md`, and `docs/DESIGN.md` remain the source of truth for the surrounding app.

## Global Constraints

- Preserve the existing Next.js 16 App Router and TypeScript strict setup; add no dependencies or services.
- The page is a fictional visual showcase, not a product claim for Systemcraft; label pricing, integrations, and the testimonial as illustrative demos.
- Use semantic HTML, visible focus, native buttons/select/range/details, and respect `prefers-reduced-motion`.
- Keep all simulated signup/walkthrough data in memory; do not add API calls, server actions, or network form submission.
- Use black surfaces, acid-lime active light, sharp HTML/SVG interfaces, sentence-case labels, and no external images.
- Verify desktop and mobile layouts without page-level horizontal scrolling.

## Review Focus

- Modal focus: keyboard users can open, tab within, dismiss, and return focus from each dialog.
- Motion preference: reduced-motion users see all content and retain every manual interaction without continuous animation.
- Responsive graph and dashboard: narrow phone widths do not clip node copy or create document-level overflow.
- Pricing arithmetic: each tier and billing mode presents the exact formatted monthly price and annual total.
- Simulation lifecycle: panel visibility and document visibility pause the workflow loop, preventing duplicate timers and unbounded log growth.

---

### Task 1: Establish the Relay page shell and visual language

**Files:**

- Modify: `apps/web/app/page.tsx`
- Create: `apps/web/components/landing/relay-landing.tsx`
- Create: `apps/web/components/landing/relay-landing.css`

**Interfaces:**

- Produces: `RelayLanding(): JSX.Element`, rendered by the server page.
- Produces: a page-local `.relay-page` namespace so the dashboard and widget tokens remain unaffected.

- [ ] **Step 1: Render the semantic page shell**

Create `RelayLanding` as a client component with skip link, sticky header, hero, named section anchors, footer, and only the final page namespace styles.

- [ ] **Step 2: Add the Relay visual primitives**

Implement CSS variables, responsive container/grid behavior, logo mark, high-contrast focus styles, section reveal fallback, dark/lime surfaces, and local light-stream SVG layers.

- [ ] **Step 3: Connect the root route and metadata**

Update `HomePage` metadata and render `RelayLanding` instead of the prior single-viewport landing composition.

- [ ] **Step 4: Verify static rendering**

Run: `pnpm --filter @systemcraft/web lint`

Expected: the route and client component compile with no lint failures.

### Task 2: Build hero, header, and working workflow demonstration

**Files:**

- Modify: `apps/web/components/landing/relay-landing.tsx`
- Modify: `apps/web/components/landing/relay-landing.css`

**Interfaces:**

- Consumes: `RelayLanding` shell from Task 1.
- Produces: `WorkflowDemo` internal state driven by `isPaused`, visibility, and an alternating demo event index.

- [ ] **Step 1: Implement header and mobile navigation state**

Add anchor navigation, responsive menu, Escape close, `aria-expanded`, and a scroll treatment without changing the application’s dashboard navigation.

- [ ] **Step 2: Implement hero visual and controls**

Add the exact Relay headline/copy, two primary actions, safe light-stream canvas/SVG presentation, and a pointer-limited workflow panel tilt only for fine hover pointers.

- [ ] **Step 3: Implement the refund-workflow simulation**

Build positioned nodes, SVG connectors, accessible zoom and pause controls, alternating above/below-threshold synthetic events, and a capped three-row event log; pause automatically when hidden/offscreen or motion is paused.

- [ ] **Step 4: Verify interaction behavior manually**

Check desktop and 390px viewport navigation, workflow pause/play, zoom limits, and no graph overflow.

### Task 3: Build the product and mechanism storytelling sections

**Files:**

- Modify: `apps/web/components/landing/relay-landing.tsx`
- Modify: `apps/web/components/landing/relay-landing.css`

**Interfaces:**

- Produces: local `selectedTool`, `ruleField`, `approvalStatus`, and `activeMechanismStep` state.

- [ ] **Step 1: Add the illustrative tool strip and product cards**

Render six text wordmarks, selectable tool chips with contextual detail, a native select-backed condition builder, and approve/request-changes/reset controls.

- [ ] **Step 2: Add the folding Relay mechanism**

Render a CSS perspective plate with Receive/Decide/Act/Review steps, explanation controls, static mobile presentation, and a reduced-motion-safe open state.

- [ ] **Step 3: Add restrained reveals**

Use IntersectionObserver/CSS classes for once-only blur-to-focus section entrance states that degrade to immediately visible content when unsupported or reduced-motion is active.

- [ ] **Step 4: Verify local controls**

Check that tool selection, select values, approval controls, and mechanism buttons update only their intended local interfaces.

### Task 4: Build dashboard, pricing, FAQ, and conversion surfaces

**Files:**

- Modify: `apps/web/components/landing/relay-landing.tsx`
- Modify: `apps/web/components/landing/relay-landing.css`

**Interfaces:**

- Produces: `pricingTiers`, selected billing period/range/view state, and exact `Intl.NumberFormat` price presentation.

- [ ] **Step 1: Implement the illustrative Tuesday dashboard**

Build Overview/Activity tabs, a select-backed range toggle, fixed summary tile data, an accessible SVG area chart, and horizontally contained mobile table behavior.

- [ ] **Step 2: Implement pricing meter arithmetic**

Use a native five-step range with optional increment/decrement helpers; calculate prices from integer cents, state the annual billed total exactly, and announce settled changes via a polite live region.

- [ ] **Step 3: Implement FAQ and closing CTA**

Use native `details` for the four specified answers, then render final light convergence, CTA, and anchor footer with the motion pause preference control.

- [ ] **Step 4: Verify data variants**

Manually test all range positions and both billing modes; confirm the Activity tab hides the chart and preserves the activity table.

### Task 5: Implement safe dialogs, motion preferences, and final verification

**Files:**

- Modify: `apps/web/components/landing/relay-landing.tsx`
- Modify: `apps/web/components/landing/relay-landing.css`

**Interfaces:**

- Produces: shared dialog open/close helpers that restore trigger focus and hold no submitted personal data after close.

- [ ] **Step 1: Add the trial dialog**

Create a native-dialog-backed name/email form with local validation, focus management, local-only success copy, backdrop/Escape dismissal, and reset on close.

- [ ] **Step 2: Add the product walkthrough dialog**

Create a larger interactive workflow demonstration with four manual walkthrough steps and play/pause controls; never represent it as a video.

- [ ] **Step 3: Implement motion preference and persisted ambient pause**

Read/write the user’s pause choice through guarded local storage, disable automatic animation for reduced motion, and retain all manual controls.

- [ ] **Step 4: Run repository verification**

Run: `pnpm typecheck && pnpm lint && pnpm build`

Expected: all commands exit successfully.

- [ ] **Step 5: Perform responsive smoke checks**

Inspect 1440×900, 1024×768, 768×1024, 390×844, and 360×800 for overflow, overlapping text, modal focus, mobile menu, and all requested controls.
