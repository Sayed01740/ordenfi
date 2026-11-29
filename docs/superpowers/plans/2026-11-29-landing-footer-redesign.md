# Landing Footer Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the animated cinematic landing footer with the approved compact editorial contact card.

**Architecture:** Keep the existing `CinematicFooter` export so callers remain stable, but replace its internals with static, responsive React markup driven by the existing props and official contact constants. Remove footer-only GSAP, remote-font, marquee, and scroll-trigger code; verify the actual landing route in the browser.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind CSS, Lucide React, Vitest

**Spec:** `docs/superpowers/specs/2026-11-29-landing-footer-redesign.md`

## Global Constraints

- Do not invent follower counts, meeting links, social profiles, legal routes, or claims.
- Official destinations remain `mailto:support@ordenfi.xyz`, `/app`, `https://x.com/ordenfi`, and `/docs`.
- Use the existing Host Grotesk typography and Ordenfi graphite/lime tokens.
- Do not alter any landing section outside the footer integration.

## Review Focus

- At 390px, every long contact value wraps or fits without horizontal page overflow.
- The external X link opens a new tab with `rel="noreferrer"` and an accessible disclosure.
- The email link remains a direct `mailto:` destination.
- Keyboard focus is visible on every footer link.
- Reduced-motion users receive no new perpetual or scroll-triggered motion.

---

### Task 1: Replace the cinematic footer

**Files:**
- Modify: `src/components/ui/motion-footer.tsx`
- Modify: `src/components/landing/ordenfi-landing.tsx`
- Test: `src/lib/social.test.ts`

**Interfaces:**
- Consumes: `ORDENFI_X_URL`, `ORDENFI_X_HANDLE`, and `ORDENFI_SUPPORT_EMAIL` from `src/lib/social.ts`.
- Produces: the existing `CinematicFooter(props)` export with the same landing-compatible action props.

- [ ] **Step 1: Run the existing official-contact test as a baseline**

Run: `node --no-warnings --experimental-require-module node_modules/vitest/vitest.mjs run src/lib/social.test.ts --pool=threads '--execArgv=--experimental-require-module'`

Expected: PASS for the official X and support destinations.

- [ ] **Step 2: Replace `motion-footer.tsx` internals**

Remove the footer's GSAP/ScrollTrigger lifecycle, remote font import, marquee, and giant background wordmark. Render the approved headline, three action groups, Explore links, divider, and copyright inside one responsive rounded container. Keep external-link and mailto semantics explicit.

- [ ] **Step 3: Simplify the landing footer call**

Remove props whose content is now fixed by the approved Ordenfi footer structure while retaining official link props where needed.

- [ ] **Step 4: Run focused static verification**

Run: `npm run typecheck -- --incremental false`

Run: `npx --no-install eslint src/components/ui/motion-footer.tsx src/components/landing/ordenfi-landing.tsx src/lib/social.ts src/lib/social.test.ts`

Expected: no TypeScript or ESLint errors.

- [ ] **Step 5: Verify the rendered footer**

At `http://127.0.0.1:3001/`, inspect desktop and 390px mobile widths. Confirm all five Review Focus cases and both official contact destinations.

- [ ] **Step 6: Run regression verification**

Run the full Vitest suite and `git diff --check` on the changed files. Expected: zero test failures and no whitespace errors.

