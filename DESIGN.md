---
name: Abu’z 14
description: Refined flower gifting, grounded in real arrangements.
colors:
  primary: "#651b40"
  rose: "#b44d72"
  ink: "#261d27"
  cream: "#fffaf5"
  sand: "#f4ece5"
  gold: "#c39b5d"
  white: "#ffffff"
  muted: "#6c5965"
  line: "#dfd2d9"
  controlLine: "#9c8490"
  focus: "#933659"
typography:
  display:
    fontFamily: "Georgia, serif"
    fontSize: "clamp(42px, 6vw, 70px)"
    fontWeight: 400
    lineHeight: 1.04
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Georgia, serif"
    fontSize: "clamp(30px, 3.5vw, 40px)"
    fontWeight: 400
    lineHeight: 1.2
  body:
    fontFamily: "Avenir Next, Avenir, Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
rounded:
  control: "8px"
  panel: "14px"
  pill: "30px"
spacing:
  tight: "8px"
  related: "16px"
  group: "24px"
  section: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.white}"
    padding: "12px 22px"
    height: "46px"
  search:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "11px 18px"
    height: "46px"
---

# Design System: Abu’z 14

## Overview

**Creative North Star: "The Thoughtful Flower Boutique"**

Capture of the existing implemented identity and the developer's approved premium, elegant, modern direction. Warm cream and burgundy frame the supplied bouquets. The generated rose hero is the quiet editorial introduction; the catalog carries the actual products and taka prices. This documentation records the incumbent world rather than selecting a replacement.

**Key Characteristics:**
- Genuine arrangement photography with room to breathe.
- Refined serif display paired with a familiar, readable sans body.
- Restrained wine accents and warm neutral surfaces.
- Calm controls and a single small flower transition for navigation.

## Colors

### Primary

**Burgundy wine** is the existing action, price, display and selection color. **The Action Rule.** Wine identifies actions and important information; it is not scattered as decoration.

### Secondary

**Dusty rose** supports botanical brand details. **Warm gold** is an existing occasional detail, especially the flower transition center. Neither replaces the primary action color.

### Neutral

**Warm cream** is the canvas, **soft sand** separates supporting areas, **white** holds inputs and products, and **plum ink** carries readable text. The footer uses plum ink as its dark ground.

## Typography

Georgia is the incumbent serif family for the hero, page headings and product names. Avenir Next, Avenir and Arial form the incumbent body stack. Preserve these families in this refinement. System fallbacks keep text immediately visible; no remote font dependency exists.

**The Reading Rule.** Heading contrast comes from serif scale and space; form labels and supporting copy remain legible. Policy prose should stay within a comfortable reading measure. All text must wrap with long product names, zoom and fallback fonts. Prices and statistics benefit from tabular numerals.

## Layout

The hero uses a centered 1360px maximum; catalog and owner content use approximately 1200px. Desktop catalog cards repeat in four columns, with two on narrow screens. Product details place photography beside purchase information and stack on mobile. Preserve the reading path from photograph and title to price and gift action.

The catalog uses three columns up to 1024px and two up to 760px. Search remains visible at every size. Owner metrics use three columns on desktop and a single column on mobile; tables scroll inside their panel. Product photographs reserve a 4:5 frame in the catalog. The hero uses a compressed JPEG derivative; supplied product photography keeps responsive WebP variants.

**The Grouping Rule.** Keep related labels and controls close; separate catalog, occasions, support and policies with deliberate space. Header navigation and footer navigation require separate styling. Mobile should retain search and usable controls rather than hiding the task.

## Elevation & Depth

The storefront is flat at rest, using real photography and warm surfaces for depth. The shopping bag, confirmation and owner overlays need controlled elevation and protected focus. Keep the existing soft overlay shadow only for a surface that is actually elevated.

The user-requested flower navigation moment is the focal motion. Keep fades and the brief page arrival; form edits, quantity changes and payment state must not wait through decorative transitions. Reduced-motion users get immediate navigation and visible state feedback.

## Shapes

Small controls use gently rounded corners; the hero CTA and category chips are established pills. Images remain photographs with clean rectangular framing. Panels use the existing modest rounded treatment. The logo is an identity asset, not an icon to redraw.

## Components

- Primary action: wine-filled button with white text, hover feedback and visible focus.
- Secondary action: quiet outlined button with the same focus language.
- Search: persistent accessible name, white input, rounded boundary; available on phone and desktop.
- Category chip: selected wine state, clear category label, usable hit area.
- Product card: image, linked product name, taka price, saved-gift control and add action.
- Navigation: concise labels and distinct current state; policy navigation belongs to the footer's own palette.
- Checkout: one honest order/payment notice, persistent policy links, a server-calculated summary, and optional recipient/message details revealed on request. An empty bag hides checkout fields.
- Overlays: the bag, owner area and confirmation share background isolation, scroll locking, Tab containment, Escape dismissal and focus return.

## Do's and Don'ts

- Do preserve the logo, actual product images, supplied prices and light boutique identity.
- Do use the existing wine, cream and serif/sans pairing consistently.
- Do make focus, errors, loading, empty and unavailable states useful and readable.
- Do keep the flower transition brief, interruptible and reduced-motion aware.
- Don't create reviews, ratings, delivery guarantees or business facts.
- Don't use tiny Unicode symbols in place of a consistent icon system.
- Don't let promotional decoration obstruct checkout or the owner dashboard.


## Storefront motion and footer refinement — 6 November 2026

The storefront now pairs the original right-positioned rose photography with a generated left-positioned lily-and-peach-rose editorial image. Live copy alternates left/right on desktop and sits below the image area on phones. Slides crossfade with gentle image settling every 6.5 seconds; manual slide and pause controls remain available. Rotation pauses on hover, keyboard focus, hidden tabs and offscreen placement. Reduced motion starts with rotation stopped.

Product cards and section headings reveal once on entry; a short stagger groups product rows. Content is visible by default and motion uses the browser animation API without additional libraries. Fine-pointer hover lifts cards slightly and zooms photos within a clipped frame. The native sort remains the functional fallback behind a keyboard-accessible boutique popup.

The promotional occasion card was removed. Decorative icons in the occasion and benefits rows were removed. A shared plum footer groups collection links, business/help links, support and the existing Facebook page; owner access and order receipts stay in the footer utility row. No Instagram or unsupported payment badges are displayed.

Verified at 320, 375, 390, 768 and 1440 pixels: no horizontal document overflow, 16 catalogue products and no broken loaded images. Browser checks cover slideshow rotation, reduced-motion startup, mouse and keyboard sorting, cart opening, product detail navigation and the Contact form's presence. No production records were used for these interactions.
