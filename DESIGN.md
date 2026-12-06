---
name: Ledgerwell
description: Small-business accounting, from the first quote to the year-end report.
colors:
  brand: "#0e7c6b"
  brand-600: "#0b6658"
  brand-50: "#e7f5f2"
  ink: "#17212b"
  ink-2: "#4a5866"
  ink-3: "#7b8794"
  line: "#e3e8ee"
  line-2: "#eef2f6"
  bg: "#f6f8fa"
  card: "#ffffff"
  danger: "#c92a2a"
  danger-50: "#fdecec"
  warn: "#b7791f"
  warn-50: "#fdf5e6"
  ok: "#2b8a3e"
  ok-50: "#e9f7ec"
  info: "#1c64c4"
  info-50: "#e8f0fc"
  site-bg: "#1c1c1c"
  site-surface: "#262626"
  site-ink: "#f1f1ef"
  site-ink-2: "#bdbeb8"
  site-ink-3: "#93948e"
  site-accent: "#8fa68e"
  site-accent-hi: "#a3b9a2"
  site-on-accent: "#141a13"
typography:
  app-body:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  site-display:
    fontFamily: "Instrument Sans Variable, system-ui, sans-serif"
    fontSize: "clamp(2.6rem, 5.6vw, 5.1rem)"
    fontWeight: 500
    lineHeight: 1.02
    letterSpacing: "-0.036em"
  site-heading:
    fontFamily: "Instrument Sans Variable, system-ui, sans-serif"
    fontSize: "clamp(2rem, 3.8vw, 3.4rem)"
    fontWeight: 500
    lineHeight: 1.06
    letterSpacing: "-0.03em"
  site-body:
    fontFamily: "Instrument Sans Variable, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.55
  figures:
    fontFamily: "DM Mono, ui-monospace, monospace"
    fontWeight: 400
rounded:
  sm: "6px"
  md: "8px"
  card: "10px"
  site-card: "14px"
  pill: "999px"
spacing:
  card-pad: "20px"
  site-gutter: "clamp(20px, 5vw, 64px)"
components:
  button-primary:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.card}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.brand-600}"
  button-secondary:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
  card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.card}"
    padding: "{spacing.card-pad}"
  site-button-main:
    backgroundColor: "{colors.site-accent}"
    textColor: "{colors.site-on-accent}"
    rounded: "{rounded.pill}"
    height: "52px"
  site-button-main-hover:
    backgroundColor: "{colors.site-accent-hi}"
  site-button-line:
    textColor: "{colors.site-ink}"
    rounded: "{rounded.pill}"
    height: "52px"
---

# Design System: Ledgerwell

## Overview

Ledgerwell has two surfaces with two looks, on purpose.

- **The app** (everything after sign-in, plus the sign-in and sign-up forms) is a calm, light working tool: white cards on a pale grey ground, one teal brand colour, dense 14px text. Scanability and correct numbers outrank expression. Tokens live in `:root` in `src/index.css`.
- **The public site** (the landing page, `src/pages/Landing.tsx` and `src/pages/landing.css`) persuades: a near-black charcoal ground with a muted sage accent, large Instrument Sans headlines, and the real app shown as live HTML in a frame. Its tokens are scoped to `.lp` so they never leak into the app.

The two meet in the product frame on the landing page, which uses the app's own light tokens, so visitors see the real product.

## Colors

### Primary

- **Brand teal** `#0e7c6b` (hover `#0b6658`, tint `#e7f5f2`): primary buttons, the active navigation item, links. In the app only.
- **Sage** `#8fa68e` (hover `#a3b9a2`, text on it `#141a13`): the public site's one accent: main buttons, focus rings, text selection, the highlighted word.

### Neutral

- App: ink `#17212b`, secondary `#4a5866`, tertiary `#7b8794`, lines `#e3e8ee` and `#eef2f6`, ground `#f6f8fa`, cards `#ffffff`.
- Site: ground `#1c1c1c`, raised sections `#262626`, ink `#f1f1ef`, secondary `#bdbeb8`, tertiary `#93948e`, hairlines at 12% ink.

### Named Rules

- **Status colours are reserved.** ok, warn, danger and info (each with a 50 tint) mean state only, always with a word, never decoration.
- **No violet or lavender** anywhere.

## Typography

- App: the system UI stack (Inter where installed) at 14px / 1.45. Inputs are 16px on touch devices so iOS does not zoom.
- Site: Instrument Sans (variable, self-hosted through `@fontsource-variable/instrument-sans`). Headlines weight 500 with tight tracking; body 17px / 1.55; measure capped around 34 to 52ch.
- Figures on the site's product frame and flow cards use DM Mono with tabular numerals. Mono is for numbers only, never for labels or headings.
- Sentence case everywhere. No eyebrow labels above headings.

### Named Rules

- **Fonts are self-hosted.** The Content Security Policy blocks font CDNs; add fonts through npm packages so Vite bundles them.

## Layout

- App: a 248px sidebar that becomes an off-canvas menu on phones; content in cards; safe-area insets respected for installed apps.
- Site: a 1240px wrap with a fluid gutter; each section holds one idea and fills about one screen on desktop; one column under 640px with full-width buttons; breakpoints at 980px and 640px; no sideways scrolling at 320px.

## Elevation & Depth

- App cards: a hairline border plus a faint two-layer shadow (`--shadow`).
- Site: flat grounds; depth only on the product frame (soft, offset shadow). No glows, no hard offset shadows, no decorative glass (the sticky nav's blur is functional).

## Shapes

Pill buttons everywhere (999px). Cards 10px in the app, 14px on the site. Inputs and small controls 6 to 8px.

## Components

### Buttons

One pill family per surface. App: `.btn` (white, line border), `.btn.primary` (teal), `.btn.danger`, `.btn.ghost`, sizes `sm` and `lg`. Site: `.lp-btn-main` (sage), `.lp-btn-line` (outline), `.lp-btn-quiet` (nav). Buttons press to `scale(0.97)` on click with a 160ms ease-out; hover styles apply only on devices with a fine pointer.

### Cards / Containers

`.card` with `.card-pad` in the app. Never nest cards. The site avoids card grids for features and uses hairline-divided rows with an icon.

### Inputs / Fields

`.field` labels wrap their input with a visible label above it. Password inputs pair with a Show button via a separate label (`htmlFor`).

### Navigation

App: sidebar with a sync status pill and sign-out. Site: sticky top bar with the wordmark, section links and the two account actions.

### Product frame (signature)

The landing hero shows a live invoice that turns from Sent to Paid and posts a balanced journal entry. It is built from real HTML using the app's tokens, never a screenshot, and states only things the app really does.

## Do's and Don'ts

### Do:

- Use custom easing: `cubic-bezier(0.23, 1, 0.32, 1)` for ease-out, `cubic-bezier(0.77, 0, 0.175, 1)` for ease-in-out. Animate transform, opacity, clip-path and filter only.
- Keep UI motion under 300ms; let only the landing hero entrance run longer, once.
- Turn all motion off under `prefers-reduced-motion`.
- Draw icons as inline SVG with a 1.5px stroke.
- Theme browser surfaces: focus rings, selection, caret, scrollbar.

### Don't:

- Don't use emoji or Unicode glyphs as icons.
- Don't use gradient text, eyebrow labels, section numbers or rows of identical icon cards.
- Don't fade sections in on scroll or use parallax on text.
- Don't invent customers, testimonials, figures or reviews.
- Don't copy any other accounting product's look, colours or wording.
- Don't load anything from a third-party domain; the CSP will block it.
