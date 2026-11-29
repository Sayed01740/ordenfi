# Landing Theme Alignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Align the landing footer with Ordenfi's theme and remove the alternating solid section backgrounds.

**Architecture:** CSS module controls landing section canvases. The existing footer component keeps its markup and destinations while replacing one-off presentation with semantic theme classes.

**Tech Stack:** Next.js, React, Tailwind CSS, CSS module.

**Spec:** `docs/superpowers/specs/2026-11-29-landing-theme-alignment-design.md`

## Global Constraints
- Keep existing footer content, URLs, section IDs, and interaction semantics.
- Preserve graphite canvas, lime action, visible focus, and responsive layout.

## Review Focus
- Desktop and mobile section transitions should show the same page canvas.
- Footer links should remain readable, focusable, and route to their existing targets.
- Footer should fit narrow widths without horizontal overflow.

---

### Task 1: Align section and footer presentation

**Files:**
- Modify: `src/components/landing/ordenfi-landing.module.css`
- Modify: `src/components/ui/motion-footer.tsx`

**Interfaces:** Existing `CinematicFooter` props and link data stay unchanged.

- [x] Remove the `.pageSection:nth-of-type(even)` fill; keep section rules and content surfaces.
- [x] Replace footer custom dark fill, glow, dot texture, large radius, white controls, and white rules with existing theme tokens and lime app action.
- [x] Verify `npm run typecheck -- --incremental false`, focused ESLint, and `git diff --check`.
- [x] Inspect rendered page at desktop and mobile widths, checking transitions, hierarchy, links, and overflow.
