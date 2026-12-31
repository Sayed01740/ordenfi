---
name: Ordenfi
description: A composed workspace for wallet-confirmed stablecoin operations.
colors:
  background: "#070a08"
  foreground: "#f2f5ee"
  card: "#101611"
  muted: "#1a221c"
  muted-foreground: "#a3b0a4"
  border: "#26302a"
  primary: "#b9fa0a"
  primary-foreground: "#111609"
  secondary: "#1c251f"
  secondary-foreground: "#dbe3da"
  success: "#86c9ac"
  danger: "#ee9b98"
  info: "#97b8d6"
  inset: "#0b100c"
  field-border: "#5f6d62"
  surface-raised: "#182019"
  surface-hover: "#222c25"
  rule-soft: "#1d2620"
  ink-secondary: "#c5d0c4"
  accent-soft: "#1f2c10"
typography:
  display:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.35rem, 4.6vw, 3.9rem)"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.045em"
  title:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 500
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
  data:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    letterSpacing: "0"
rounded:
  sm: "4px"
  control: "8px"
  xl: "14px"
  2xl: "24px"
  3xl: "28px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.secondary-foreground}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "44px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.muted-foreground}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "44px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "44px"
  button-danger:
    backgroundColor: "color-mix(in oklab, #ee9b98 15%, transparent)"
    textColor: "{colors.danger}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "44px"
  input:
    backgroundColor: "{colors.inset}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "44px"
  nav-link:
    textColor: "{colors.muted-foreground}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "44px"
  network-label:
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.sm}"
    padding: "4px 8px"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.2xl}"
---
# Design System: Ordenfi

## Overview

**Creative North Star: "The Operator’s Ledger"**

The owner-supplied logo and dark green-black surfaces give Ordenfi the character of an operator’s ledger: precise, composed, and assured. Frosted dark tiles frame amounts, routes, and approvals; lime green marks the action to take, while cool information colors explain system state.

Manrope carries the interface and JetBrains Mono carries measured data. The reusable signature is a readable progression from request through review to wallet confirmation. Visual emphasis belongs to the operation and its amount.

**Key Characteristics:**

- Slow folds of green cloth behind every page, with frosted tiles on top.
- Lime green actions and visible keyboard focus.
- Readable amounts, named controls, and wallet-confirmed execution.

## Colors

The palette combines graphite neutrals, lime-green operator actions, and restrained cool system information. The frontmatter records the normative values extracted from `src/app/ordenfi-theme.css`; the accent alias shares the primary lime green. Warning amber is reserved for actual warning states.

### Primary

- **Logo Green** (`primary`): primary actions, focus outlines, selections, and assistant accents; pair with `primary-foreground` for text on lime green.

### Secondary

- **System Blue** (`info`): informational status and chart context, rather than competing calls to action.
- **Settlement Mint** (`success`): successful or reassuring system state.
- **Risk Rose** (`danger`): destructive actions and error states. Warnings use amber, distinct from the lime-green brand action.

### Neutral

- **Graphite Canvas** (`background`): the application ground.
- **Panel Graphite** (`card`) and **Inset Graphite** (`inset`): opaque container and field layers.
- **Raised Graphite** (`surface-raised`), **Hover Graphite** (`surface-hover`), and **Muted Graphite** (`muted`): state and surface separation.
- **Chalk Ink** (`foreground`), **Secondary Ink** (`ink-secondary`), and **Muted Ink** (`muted-foreground`): text hierarchy.
- **Structural Rule** (`border`), **Soft Rule** (`rule-soft`), and **Field Rule** (`field-border`): containers, quiet dividers, and visible input boundaries.
- **Secondary Surface / Ink** (`secondary`, `secondary-foreground`): neutral secondary controls; **Green Inset** (`accent-soft`) supports restrained accent context.

**The Action Rule.** Use lime green for primary actions and focus; use cool information and semantic status colors to explain state.

## Typography

**Display and Body Font:** Manrope, followed by UI sans-serif and system fallbacks. The root loads the variable font.

**Measured-data Font:** JetBrains Mono, followed by UI monospace and monospace fallbacks. The root loads weights 400 and 500. Code, preformatted text, keyboard labels, and mono utilities use tabular numerals with zero tracking.

Titles are large and centred; controls and amounts keep a calm working scale.

- **Display:** page and section titles, centred under a small spaced label, with a mint to lime to white gradient that sweeps in once. The home page heading reaches 84px.
- **Title:** trade toolbar heading. Shared card titles separately use 16px semibold text; assistant headings use 16px medium.
- **Body:** the 16px base uses a 1.55 line-height. Workspace supporting copy uses 14px.
- **Label:** desktop navigation uses 13px medium; small network and assurance text uses 12px. No text is smaller than 12px.
- **Amounts:** trade modules render input amounts at 36px with a 1.2 line-height, reduced to 32px on mobile. The amount input inherits the interface font unless its component explicitly opts into mono.

**The Measured Data Rule.** Use JetBrains Mono with tabular numerals for code, addresses, and measured data; keep navigation and prose in Manrope.

## Layout

The home page at `/` introduces Ordenfi. The operating workspace is at `/app`, with `/dashboard` and `/welcome` available for existing links. The floating bar caps at 992px. The workspace caps at 1200px with 24px gutters, reducing to 14px below 768px.

The balance card sits under the assistant on wide screens, gives up its place while the assistant is open, and moves above the tools below 1024px once a wallet is connected. The page uses a two-column grid of `minmax(0, 1.55fr)` and `minmax(0, 1fr)` with a 24px gap. The left area contains a clickable 144px action sidebar, a 16px gap, and the selected form; one assistant occupies the right. Swap opens by default. The outer layout stacks below 1024px with actions first, then assistant; below 768px the action sidebar becomes a grid of four tools per row. Vertical tabs use Up/Down keys; compact tabs use Left/Right. Activity spans the full width below both. Hiding the assistant preserves its draft and gives focus to the restore button. Panels retain `min-width: 0`.

The named spacing rhythm is 4, 8, 16, 24, and 32px. Shared card sections use 20px padding; trade sections use 24px desktop padding and 16–20px at narrower widths. The desktop assistant is sticky at 104px, between 520px and 680px tall according to viewport space; it becomes a static 560px surface below 1024px.

Desktop navigation yields to a fixed bottom navigation below 1024px. On phones and tablets this bar floats above the page edge. Its footer clearance includes 100px plus the safe-area inset. The floating bar takes 84px, becoming 76px below 768px. Mobile form controls retain a minimum 16px text size and 44px height; mobile bottom links have a 60px minimum height below 768px.

## Elevation & Depth

One canvas, `src/components/theme/silk.tsx`, draws the moving cloth behind every page. It is a small WebGL picture stretched to the window. It is dimmed on app pages, stops while the page is hidden, and keeps its last frame on a device that cannot keep up. The drawing runs in a worker (`silk-worker.ts`), so it never holds up a tap; browsers without that support draw it on the page.

A device seen to be slow gets light drawing through `<html data-light>` (`src/components/theme/light.ts`): the cloth becomes a plain picture, glass bars become solid, headings skip their shine, and looping scenes rest while the page scrolls. Give any new blur or looping effect a `data-light` or `data-scrolling` rule too.

Keep pages light: load wallet kits, charts and Kona's chat only when they are needed or when the page is idle (`src/lib/idle.ts`), and use `AppLink` for links to heavy pages. Do not add a `loading.tsx` at the app root: it hides the text of every page until scripts run.

Tiles are translucent, with a light upper edge, a thin inner outline and a faint dot grid. The shared tile style is in `src/app/ordenfi-web3-premium.css`; the home page has its own in its CSS module. The open Kona panel is opaque because it covers other content.

Kona is the only 3D figure. `src/components/theme/kona-3d.tsx` turns Kona towards the pointer, sways when idle, and is a still picture with motion off. Each place has its own act, timed in `kona-acts.ts`: waving on the home page board, winking in the portrait card, hopping with joy above the closing call, and hiding behind the footer band on other pages. An act plays when Kona comes into view, on hover or tap, and again after nine quiet seconds. Keep one act per place. Screens that need 260 pixels or less get the `-small` sheets, and touch screens skip the turn sheet. The large lime band and cropped wordmark close every page through `CinematicFooter`.

## Motion

`<html data-motion>` is `on` or `off`. It follows the device setting until the visitor uses the Motion switch in the footer. New animation goes under `[data-motion="on"]`, and scripts ask `motionIsOn()`. With motion off, everything is visible and still.

On the home page, tiles rise in as they enter the window, the product board stands up as the page scrolls, and each feature tile has one small looping scene, which rests while it is out of the window. In the app only the heading, the selected tool and the background move. Rows that loop pause on hover and focus.

## Shapes

Tiles, panels and the balance card use 14px corners; wells inside them use 12px and fields 8 to 10px. Buttons and switches are fully rounded. The floating bar uses 20px corners. Tool icons sit in rounded squares; the selected one is filled with lime.

## Components

### Buttons

Shared buttons are compact and assured: 14px medium text, an 8px gap, and a 44px minimum height. Default padding is 8px vertically and 16px horizontally. Small buttons keep a 44px target and use 12px text; large buttons use a 48px minimum height and 24px horizontal padding. Icon buttons are 44px square.

Primary buttons use lime green with dark ink, a lighter upper edge, and a soft lime shadow. Secondary buttons use neutral secondary fill and border. Ghost controls use muted ink, while outline controls retain a transparent fill and structural border. Danger controls use rose text, 15% rose fill, and a 30% rose border. Hover changes fill and/or ink; the shared primary hover uses 90% accent opacity. Disabled buttons block pointer events and use 45% opacity.

Shared buttons expose a 2px lime green focus outline offset by 4px, a 150ms color transition, and a one-pixel active translation. Reduced-motion preferences disable transitions and the active translation.

### Cards / Containers

Cards use the shared surface material described under Elevation, with 14px corners. Shared card headers and content use 20px padding; content omits top padding and headers reduce bottom padding to 12px. Trade cards have their own toolbar and assurance divider. Keep those transaction-specific structures attached to their workflow.

### Inputs / Fields

Shared inputs use inset fill, a field-rule border, 8px corners, 16px text, 16px horizontal padding, and a 44px height. Placeholder text uses muted ink; disabled inputs use 50% opacity and a not-allowed cursor. The focus outline is 2px lime green with a 2px offset. Mobile controls enforce 44px minimum height and at least 16px text.

Swap amount modules use inset fill, 12px corners, 20px inset padding on larger screens and 16px below 768px, and an accent border on focus within. Amount inputs retain a visible field-rule bottom border. Assistant textareas use card fill, field-rule borders, 8px corners, and an 80px minimum height.

### Navigation

Desktop links pair small line icons with medium labels, muted ink at rest, muted fill on hover, and raised fill plus foreground ink for the current page. Current pages are indicated with `aria-current="page"`. The mobile navigation uses stacked icons and labels; the current route has a restrained lime green tint, lime green text, and a fine lime green ring.

The wallet disclosure uses an opaque bordered panel, exposes expanded state, closes on Escape or outside interaction, and restores focus to the trigger. Wallet identity uses a monospace address. Desktop and mobile app navigation link to Workspace and Analytics.

### Network Label

A quiet, noninteractive status label uses secondary ink, a structural border, 4px corners, 12px text, and 4px by 8px padding. Keep the network name visible rather than communicating network state through a dot alone.

### Assistant Disclosure

The assistant is an opaque bordered companion to the operation. Hide and restore controls retain explicit accessible names and expanded state; focus moves to the corresponding control after toggling. Preserve the operation’s visual priority when the assistant is open.

## Do's and Don'ts

### Do:

- **Do** use the semantic theme tokens and existing shared controls.
- **Do** preserve visible lime green focus, accessible names, and readable amount hierarchy.
- **Do** keep review and wallet confirmation legible in transaction flows.
- **Do** keep every page complete and readable with motion off.
- **Do** respect reduced motion and safe-area space around fixed mobile navigation.

### Don't:

- **Don’t** add another moving background or put long text on the brightest folds.
- **Don’t** use color alone to communicate network or transaction state.
- **Don’t** replace measured-data typography with a decorative display face.
- **Don’t** invent financial metrics, testimonials, or commercial claims.

Source record: extracted from the current theme, root font configuration, shared controls, navigation, and trading workspace. This document records source behavior; it does not certify rendered accessibility, wallet-connected states, or production screenshot validation.

The supplied logo is retained intact at `public/brand/ordenfi-logo-original.jpg`. Header and app-icon PNGs are resized from that source; the SVG compatibility assets embed the same source pixels. Run `node scripts/sync-ordenfi-brand.cjs` to regenerate them.

## Facts on the home page

- Prices, fees, volume and the block number come from `src/components/landing/live.tsx`. Do not type a price or a total into the page. When a source does not answer, show "Not available".
- Swap prices are shared for 15 minutes (`src/lib/live-rates.ts`) because LI.FI allows few quotes and real swaps need them.
- No sample people, customers, reviews or payments. Networks follow `content/docs/bridge.md`, and gas comes only from receipts of real transactions (`src/lib/live-gas.ts`). Do not show simulated or estimated figures.
