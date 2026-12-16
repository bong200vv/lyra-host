---
name: "Lyra (lyra.host)"
description: "Shōnen-Genga Editorial Press × Tokyo Animation Cel Studio design system for interactive anime and visual creative hosting."
colors:
  paper-ground: "oklch(0.985 0.004 250)"
  paper-elevated: "oklch(0.998 0.002 250)"
  paper-subtle: "oklch(0.955 0.006 252)"
  border-hairline: "oklch(0.89 0.008 255)"
  border-strong: "oklch(0.74 0.012 255)"
  ink-primary: "oklch(0.18 0.015 260)"
  ink-secondary: "oklch(0.42 0.018 258)"
  ink-muted: "oklch(0.50 0.016 258)"
  torii-vermilion: "oklch(0.52 0.21 27)"
  torii-vermilion-hover: "oklch(0.46 0.20 27)"
  torii-vermilion-soft: "oklch(0.95 0.03 27)"
  aizome: "oklch(0.42 0.12 255)"
  aizome-hover: "oklch(0.36 0.12 255)"
  aizome-soft: "oklch(0.94 0.025 255)"
  stage-ground: "oklch(0.15 0.014 260)"
  stage-surface: "oklch(0.21 0.016 260)"
  stage-border: "oklch(0.30 0.018 260)"
  snow-ink: "oklch(0.96 0.005 250)"
  snow-muted: "oklch(0.76 0.010 252)"
  status-success: "oklch(0.46 0.12 155)"
  status-success-soft: "oklch(0.95 0.025 155)"
  status-warning: "oklch(0.48 0.13 68)"
  status-warning-soft: "oklch(0.95 0.035 72)"
  status-danger: "oklch(0.50 0.20 25)"
  status-danger-soft: "oklch(0.95 0.03 25)"
typography:
  scale:
    xs: "0.75rem"
    sm: "0.875rem"
    base: "1rem"
    lg: "1.125rem"
    xl: "1.25rem"
    2xl: "1.5rem"
    3xl: "1.875rem"
    4xl: "2.25rem"
    5xl: "3rem"
    6xl: "3.75rem"
  display:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.75rem"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  label:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0em"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
rounded:
  none: "0px"
  sm: "4px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "48px"
  3xl: "64px"
components:
  button-primary:
    backgroundColor: "{colors.torii-vermilion}"
    textColor: "{colors.paper-elevated}"
    rounded: "{rounded.md}"
    padding: "10px 18px"
  button-primary-hover:
    backgroundColor: "{colors.torii-vermilion-hover}"
    textColor: "{colors.paper-elevated}"
  button-secondary:
    backgroundColor: "{colors.paper-elevated}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "10px 18px"
  button-aizome:
    backgroundColor: "{colors.aizome}"
    textColor: "{colors.paper-elevated}"
    rounded: "{rounded.md}"
    padding: "10px 18px"
  input-field:
    backgroundColor: "{colors.paper-elevated}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
  sheet-card:
    backgroundColor: "{colors.paper-elevated}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.lg}"
    padding: "20px"
  stage-frame:
    backgroundColor: "{colors.stage-ground}"
    textColor: "{colors.snow-ink}"
    rounded: "{rounded.lg}"
    padding: "16px"
---

# Design System: Lyra (lyra.host)

## Overview
**Creative North Star: "Shōnen-Genga Editorial Press × Tokyo Animation Cel Studio"**

Lyra pairs the tactile precision of Japanese animation production sheets (genga layouts, hairline rules, crisp drafting paper, sumi ink) with a darkroom lightbox stage where cel-shaded anime scenes command the viewport. Token definitions live in `src/app/globals.css`, Tailwind semantic aliases in `tailwind.config.ts`, and font preloads in `src/app/layout.tsx`.

Surface ambition scales cleanly by visitor mode: Persuade routes lead with bold editorial framing and a live playable anime stage; Experience routes recess platform chrome into sumi darkroom charcoal; Operate routes prioritize scannable drafting-paper clarity and standard accessible controls; Read routes establish a calm 65–72ch reading column.

**Key Characteristics:**
- Cool crisp drafting-paper surfaces paired with deep sumi ink and single-hue Torii Vermilion calls to action.
- Darkroom charcoal stage frames exclusively for interactive anime scenes, galleries, and embeds.
- Self-hosted expressive grotesque display typography paired with neutral geometric UI sans and monospace strictly for code, slugs, DNS records, and API keys.
- Flat structural hairlines and soft directional elevation without neon glows, gradient text, or nested cards.

## Colors
Cool drafting-paper neutrals anchor editorial and operational workspaces, punctuated by Torii Vermilion for primary actions, Aizome deep blue for secondary technical affordances, and a darkroom sumi stage for visual showcases.

### Primary
- **Torii Vermilion** (`oklch(0.52 0.21 27)`): Primary publish, create, and CTA buttons, active focus accents, and key editorial rules.
- **Torii Vermilion Hover** (`oklch(0.46 0.20 27)`): Pressed/hover state and ink on `torii-vermilion-soft` surfaces.
- **Torii Vermilion Soft** (`oklch(0.95 0.03 27)`): Subtle highlight fills paired exclusively with `torii-vermilion-hover` ink.

### Secondary
- **Aizome** (`oklch(0.42 0.12 255)`): Secondary actions, technical links, active studio tabs, and DNS/API status cues.
- **Aizome Hover** (`oklch(0.36 0.12 255)`): Hover/active state for secondary links and buttons.
- **Aizome Soft** (`oklch(0.94 0.025 255)`): Soft informational fills paired exclusively with `aizome` ink.

### Neutral
- **Paper Ground** (`oklch(0.985 0.004 250)`): Primary page canvas for Persuade, Operate, and Read routes.
- **Paper Elevated** (`oklch(0.998 0.002 250)`): Cards, forms, modals, and elevated sheet panels.
- **Paper Subtle** (`oklch(0.955 0.006 252)`): Table headers, inset metadata wells, and muted hover rows.
- **Border Hairline / Strong** (`oklch(0.89 0.008 255)` / `oklch(0.74 0.012 255)`): Structural 1px grid rules and form inputs.
- **Ink Primary / Secondary / Muted** (`oklch(0.18 0.015 260)` / `oklch(0.42 0.018 258)` / `oklch(0.50 0.016 258)`): WCAG AA/AAA text hierarchy on light paper.
- **Stage Ground / Surface / Border** (`oklch(0.15 0.014 260)` / `oklch(0.21 0.016 260)` / `oklch(0.30 0.018 260)`): Darkroom lightbox stage surfaces for Experience routes paired with **Snow Ink** (`oklch(0.96 0.005 250)`) and **Snow Muted** (`oklch(0.76 0.010 252)`).

### Semantic Status
- **Status Success / Soft** (`oklch(0.46 0.12 155)` / `oklch(0.95 0.025 155)`): Live deployments and verified DNS/SSL records.
- **Status Warning / Soft** (`oklch(0.48 0.13 68)` / `oklch(0.95 0.035 72)`): Pending verification, draft state, or quota warnings.
- **Status Danger / Soft** (`oklch(0.50 0.20 25)` / `oklch(0.95 0.03 25)`): Failed deploys, validation errors, and destructive confirmations.

### Named Rules
**The Cool Paper Rule.** Light surfaces stay cool-tinted (hue 250) so cel artwork pops without triggering warm-cream muddiness.
**The Tinted Ink Rule.** On colored soft surfaces (`torii-vermilion-soft`, `aizome-soft`, `status-*-soft`), always pair text in that hue's dark ink rather than neutral gray.

## Typography
**Display Font:** `Bricolage Grotesque` (600, 700, 800, self-hosted WOFF2) gives headlines ink-brush warmth and architectural proportion.
**Body / UI Font:** `Manrope` (400, 500, 600, 700, self-hosted WOFF2) delivers clean geometric legibility at 14–16px and tabular numerals for usage metrics.
**Mono Font:** `JetBrains Mono` (400, 500, self-hosted WOFF2) is reserved strictly for slugs, URLs, DNS records, API keys, webhooks, and code samples.

### Hierarchy
- **Display** (800, 3rem–3.75rem, line-height 1.05, tracking -0.03em): Hero headlines only; `text-wrap: balance`.
- **Headline** (700, 1.875rem–2.25rem, line-height 1.15, tracking -0.02em): Page and major section titles.
- **Title** (600, 1.125rem–1.5rem, line-height 1.3): Card, modal, and panel headings.
- **Body** (400, 1rem, line-height 1.6, max-width 65–72ch): Long-form docs, descriptions, and visual-novel dialogue.
- **Label** (600, 0.875rem, line-height 1.4): Form labels, table headers, navigation items, and buttons. Functional UI copy never drops below `0.75rem` (12px).

## Layout
Page containers cap at `1280px` (`max-w-7xl`) with minimum `16px` horizontal viewport gutters (`px-4 sm:px-6 lg:px-8`) and generous section separation (`48px`–`64px`). Reading routes cap prose columns at `68ch`. Studio operates as a split workspace with a fixed-proportion live stage and scrollable side inspector on desktop, collapsing cleanly to stacked panes at mobile `390px`. Always apply greater spacing above headings than below them.

## Elevation & Depth
Primary depth comes from 1px drafting hairlines (`border-hairline`) and tonal shifts between `paper-ground`, `paper-elevated`, and `paper-subtle`. Ambient shadows appear only on lifted sheets, dropdowns, and modals:
- **Shadow Sheet:** `0 1px 2px oklch(0.18 0.015 260 / 0.06)` for subtle card separation.
- **Shadow Lifted:** `0 10px 28px -8px oklch(0.18 0.015 260 / 0.14), 0 2px 6px oklch(0.18 0.015 260 / 0.06)` for popovers, modals, and hover lifts.
- **Shadow Stage:** `0 18px 42px -12px oklch(0.08 0.01 260 / 0.48)` framing darkroom anime lightboxes.

## Shapes
Clean architectural corners: `4px` (`sm`) for inline badges and keyboard hints, `8px` (`md`) for buttons and inputs, `12px` (`lg`) for cards and darkroom stage frames, `16px` (`xl`) for modals and hero frames, and `9999px` (`full`) for avatars and compact pills. All bordered boxes use full 4-sided 1px borders—never a one-sided accent bar on a rounded container.

## Components
- **Primary Button (`button-primary`):** Solid Torii Vermilion (`8px` radius, `10px 18px` padding, 600 weight, min height `40px`). Hover deepens to `torii-vermilion-hover`; focus displays a 2px `aizome` ring with 2px offset; disabled drops to 50% opacity with `not-allowed` cursor.
- **Secondary Button (`button-secondary`):** Elevated paper with `border-strong` 1px frame and `ink-primary` label; hover shifts fill to `paper-subtle`.
- **Input Field (`input-field`):** Elevated paper (`8px` radius, `10px 12px` padding, `border-strong`, `1rem`/`0.875rem` text). Focus shifts border to `aizome` with visible focus ring; error state uses `status-danger` border and explicit inline recovery text.
- **Sheet Card (`sheet-card`):** Single-level elevated paper container (`12px` radius, `20px` padding, 1px `border-hairline`). Never nest cards inside cards.
- **Stage Frame (`stage-frame`):** Darkroom charcoal container (`12px` radius, 1px `stage-border`, `snow-ink` text) framing interactive anime backdrops, characters, and dialogue choices.
- **Navigation Bar:** Sticky top bar (`paper-elevated` with bottom `border-hairline`), single-row desktop links, accessible mobile menu drawer, clear active link underline.

## Do's and Don'ts
### Do:
- **Do** self-host `Bricolage Grotesque`, `Manrope`, and `JetBrains Mono` from `/fonts/*.woff2` declared in `src/app/globals.css`.
- **Do** preserve `>= 4.5:1` contrast for all body/UI text and `>= 12px` (`0.75rem`) minimum functional text size.
- **Do** use `cubic-bezier(0.16, 1, 0.3, 1)` transitions and honor `prefers-reduced-motion` across all overlays and stage animations.
- **Do** apply tabular numerals (`tabular-nums`) to visit counts, quotas, pricing, and timestamps.

### Don't:
- **Don't** place kickers, eyebrows, or category chips above headings.
- **Don't** nest cards inside cards, use icon-tile-above-heading feature grids, or add `01 / 02 / 03` decorative section numbers.
- **Don't** use purple/violet/cyan neon gradients, warm cream grounds, gradient text, radial halos, decorative background grids, pulsing dots, marquees, or one-sided accent borders on rounded boxes.
- **Don't** hide content at rest (`opacity: 0` waiting for scroll reveal) or shift clickable hit-target geometry on hover.
