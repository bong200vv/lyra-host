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

<!-- impeccable:design-map -->
Name: Lyra (lyra.host)
Colors: paper-ground oklch(0.985 0.004 250), paper-elevated oklch(0.998 0.002 250), paper-subtle oklch(0.955 0.006 252), border-hairline oklch(0.89 0.008 255), border-strong oklch(0.74 0.012 255), ink-primary oklch(0.18 0.015 260) (+19 more in the frontmatter)
Fonts: Bricolage Grotesque (display, headline, title); Manrope (body, label); JetBrains Mono (mono)
Type sizes: display 3.75rem, headline 2.25rem, title 1.25rem, body 1rem, label 0.875rem, mono 0.875rem
Spacing: xs 4px, sm 8px, md 16px, lg 24px, xl 32px, 2xl 48px, 3xl 64px
Radius: none 0px, sm 4px, md 8px, lg 12px, xl 16px, full 9999px
North Star: "Shōnen-Genga Editorial Press × Tokyo Animation Cel Studio"
Rules:
- The Cool Paper Rule. Light surfaces stay cool-tinted (hue 250) so cel artwork pops without triggering warm-cream muddiness.
- The Tinted Ink Rule. On colored soft surfaces (`torii-vermilion-soft`, `aizome-soft`, `status-*-soft`), always pair text in that hue's dark ink rather than neutral gray.
Elevation:
- Shadow Sheet: 0 1px 2px oklch(0.18 0.015 260 / 0.06)
- Shadow Lifted: 0 10px 28px -8px oklch(0.18 0.015 260 / 0.14), 0 2px 6px oklch(0.18 0.015 260 / 0.06)
- Shadow Stage: 0 18px 42px -12px oklch(0.08 0.01 260 / 0.48)
Don't:
- Don't place kickers, eyebrows, or category chips above headings.
- Don't nest cards inside cards, use icon-tile-above-heading feature grids, or add `01 / 02 / 03` decorative section numbers.
- Don't use purple/violet/cyan neon gradients, warm cream grounds, gradient text, radial halos, decorative background grids, pulsing dots, marquees, or one-sided accent borders on rounded boxes.
- Don't hide content at rest (`opacity: 0` waiting for scroll reveal) or shift clickable hit-target geometry on hover.
Do:
- Do self-host `Bricolage Grotesque`, `Manrope`, and `JetBrains Mono` from `/fonts/*.woff2` declared in `src/app/globals.css`.
- Do preserve `>= 4.5:1` contrast for all body/UI text and `>= 12px` (`0.75rem`) minimum functional text size.
- Do use `cubic-bezier(0.16, 1, 0.3, 1)` transitions and honor `prefers-reduced-motion` across all overlays and stage animations.
- Do apply tabular numerals (`tabular-nums`) to visit counts, quotas, pricing, and timestamps.
Components (6): Primary Button (`button-primary`), Secondary Button (`button-secondary`), Input Field (`input-field`), Sheet Card (`sheet-card`), Stage Frame (`stage-frame`), Navigation Bar
Map: src/app/globals.css
Map: tailwind.config.ts
Map: src/app/layout.tsx
Full: .impeccable/design-full.md (read a section when you need its detail)
