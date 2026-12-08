---
name: SafeSettle
description: Wallet audits and USDC invoices printed like currency, each page in its own denomination colour.
colors:
  paper: "#f7f1e3"
  paper-deep: "#eee5d0"
  navy-ink: "#171a2e"
  ink-secondary: "#3e4058"
  ink-tertiary: "#5b5d72"
  rule: "#d9cfb9"
  action-blue: "#2539b5"
  action-blue-pressed: "#1a2a8c"
  on-accent: "#f7f1e3"
  stamp-vermilion: "#c93a20"
  state-safe: "#2a6544"
  state-caution: "#845510"
  state-risk: "#a12a1c"
  band-saffron: "#f3c332"
  band-saffron-deep: "#e8b622"
  band-ultramarine: "#2a3ac2"
  band-ultramarine-deep: "#2333ac"
  band-jade: "#b9e4c9"
  band-jade-deep: "#a8dabb"
  saffron-action-pressed: "#ffd96a"
typography:
  display: { fontFamily: "Besley, ui-serif, Georgia, serif", fontSize: "clamp(3.25rem, 8vw, 6rem)", fontWeight: 500, lineHeight: 0.92, letterSpacing: "-0.03em" }
  numeral: { fontFamily: "Besley, ui-serif, Georgia, serif", fontSize: "56px", fontWeight: 500, lineHeight: 1, letterSpacing: "-0.025em", fontFeature: "\"tnum\", \"lnum\"" }
  heading-lg: { fontFamily: "Besley, ui-serif, Georgia, serif", fontSize: "40px", fontWeight: 500, lineHeight: 1.25, letterSpacing: "-0.015em" }
  heading: { fontFamily: "Besley, ui-serif, Georgia, serif", fontSize: "32px", fontWeight: 500, letterSpacing: "-0.015em" }
  heading-sm: { fontFamily: "Besley, ui-serif, Georgia, serif", fontSize: "28px", fontWeight: 500, letterSpacing: "-0.01em" }
  figure: { fontFamily: "Besley, ui-serif, Georgia, serif", fontSize: "24px", fontWeight: 500, fontFeature: "\"tnum\", \"lnum\"" }
  title: { fontFamily: "Besley, ui-serif, Georgia, serif", fontSize: "22px", fontWeight: 500, letterSpacing: "-0.01em" }
  lede: { fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif", fontSize: "18px", fontWeight: 400, lineHeight: 1.6 }
  body: { fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif", fontSize: "17px", fontWeight: 400, lineHeight: 1.7 }
  input: { fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif", fontSize: "16px", fontWeight: 400 }
  ui: { fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif", fontSize: "15px", fontWeight: 500 }
  small: { fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif", fontSize: "14px", fontWeight: 400, lineHeight: 1.625 }
  label: { fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif", fontSize: "13px", fontWeight: 500 }
  caption: { fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif", fontSize: "12px", fontWeight: 400 }
  tag: { fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif", fontSize: "11px", fontWeight: 600, letterSpacing: "0.04em" }
  mono: { fontFamily: "ui-monospace, SF Mono, Cascadia Mono, Menlo, Consolas, monospace", fontSize: "13px", fontWeight: 400 }
rounded:
  control: "2px"
  dot: "9999px"
spacing:
  gutter-mobile: "20px"
  gutter: "40px"
  column-gap: "40px"
  row: "20px"
  section-top: "32px"
  container: "1312px"
components:
  button-primary: { backgroundColor: "{colors.action-blue}", textColor: "{colors.on-accent}", typography: "{typography.ui}", rounded: "{rounded.control}", padding: "0 24px", height: "48px" }
  button-primary-hover: { backgroundColor: "{colors.action-blue-pressed}", textColor: "{colors.on-accent}" }
  button-quiet: { backgroundColor: "{colors.paper}", textColor: "{colors.navy-ink}", typography: "{typography.ui}", rounded: "{rounded.control}", padding: "0 24px", height: "48px" }
  button-quiet-hover: { backgroundColor: "{colors.paper-deep}", textColor: "{colors.action-blue}" }
  button-off: { backgroundColor: "{colors.paper-deep}", textColor: "{colors.ink-tertiary}" }
  payee-line: { backgroundColor: "transparent", textColor: "{colors.navy-ink}", typography: "{typography.input}", rounded: "0px", padding: "0 2px", height: "48px" }
  ink-link: { textColor: "{colors.ink-secondary}" }
  ink-link-hover: { textColor: "{colors.navy-ink}" }
  ink-link-accent: { textColor: "{colors.action-blue}" }
  ink-link-accent-hover: { textColor: "{colors.action-blue-pressed}" }
---

# Design System: SafeSettle

## Overview

**Creative North Star: "Printed Like Currency"**

Banknote stationery: warm note-paper, navy ink, hairline rules doing all the organising, and each page printed in its own denomination colour, chosen far apart on the wheel so no two pages read alike. Saffron for the audit, ultramarine for invoicing, jade for paying. An audit reads like a statement, an invoice like a cheque, so the largest thing on a surface is an amount in a Clarendon serif, repeated beneath itself in words. No tiles, no cards, no glow. Motion is quiet and pen-like.

**Key Characteristics:**
- Ruled, not boxed; flat colour, no gradients.
- Three denomination bands that re-ink everything inside them; one action colour per band.
- Every headline amount in figures and in words; a dashed perforation between invoice and payer; Paid is a vermilion stamp.
- Besley for display and figures, Schibsted Grotesk for UI, mono for machine strings only.
- Motion hover on every link and button, coloured from CSS variables; one GSAP scroll animation.

## Colors

All values live in `src/app/globals.css`; `src/lib/theme.ts` holds only `var()` references for Motion, so there is one source of truth.

### Primary
- **Action Blue**: primary buttons, accent links, chosen radio, focus outline (2px, 3px offset), selection, caret, progress run, "Payment received". **Pressed** is its hover/press state only. **On-accent** is the text on it.

### Neutral
- **Paper** (cream): default ground; **Paper Deep**: hover and selected wash, placeholders, disabled buttons; never a container at rest.
- **Navy Ink**: text, figures, strong section rules, the payee line. **Secondary Ink**: ledes, row labels, amount in words. **Tertiary Ink**: captions, step numerals, placeholders, dashed lines. **Rule**: every row and section divider.

### Denomination bands
- `.band-saffron` (home hero), `.band-ultramarine` (home "Get paid" band and all of /invoice/new), `.band-jade` (/pay) set their ground and re-declare `--paper`, `--paper-deep`, the inks, `--rule` (navy or cream at 20 to 30% alpha), states and, on ultramarine, the action colours: cream ink, saffron action with navy on-accent, pale states. Components inside re-ink themselves; nothing is recoloured per component. Full per-band values are in the sidecar.
- The header takes the colour of the band touching it (`body:has([data-top=…]) .site-header`) and is opaque.

### State
- **Safe / Caution / Risk**: spendability marks, PnL sign, severity, warnings and errors (bounded by state rules at 35 to 40% opacity, never filled). Each band carries its own darker or paler set.
- **Stamp Vermilion**: the Paid stamp only (`--stamp`, re-declared per band).

**The One Action Colour Rule.** Each band has exactly one action colour (blue on cream, saffron and jade; saffron on ultramarine), used only for what you can press or what just settled.

**The Denomination Rule.** A page or major section is printed in one band colour from the class set; a new ground is a new band class with its full ink set, never a one-off fill.

**The Contrast Floor Rule.** Every text ink is at least 4.9:1 on its band and on its band's deep paper.

**The State Ink Rule.** State colours never decorate or fill, and always travel with a word.

**The No Gradient Rule.** Every colour is flat.

## Typography

Every size is a named `--text-*` token in `globals.css`; only display headlines and headline amounts use clamp() in place (3–6rem, 0.9 to 0.95 line-height, about -0.03em). The roles: numeral for the create-form preview amount; heading-lg/heading/heading-sm for section heads; figure for summary figures; title for sub-heads and numbered steps; lede and body for prose (max 56ch); ui for buttons, nav and links; input for fields; small for descriptions; label for row labels and metadata; caption for secondary figures; tag for the uppercase inline tags and the 2-letter token-logo fallback.

**The Figures-and-Words Rule.** Every headline amount appears twice: in Besley figures, then in words (`src/lib/words.ts`) on a dashed Tertiary Ink rule, in ui or small, Secondary Ink.

**The Tabular Figures Rule.** Numbers in columns and ruled rows use tabular lining numerals. Negatives use U+2212; invoice amounts in cheque form ("1,250.50"); pool sizes compact.

**The Mono-for-Machines Rule.** Mono is only for addresses, mints, signatures, IDs and links.

## Layout

12-column grid in a 1312px container; gutters 20px, 40px from 640px; column gap 40px. Bands run full-bleed with the container inside. Splits are 7/5 and 4/8; the pay page puts the invoice in 5 columns and the payer in 7 to 12. Below 768px everything stacks, tables become stacked ruled lists, and payee-line inputs in flex rows keep a min-height. Each section starts on a rule with 32px above content; rows carry 14 to 20px vertical padding, label left, value right.

**The Ruled-Not-Boxed Rule.** Space, type and 1px lines organise everything; no boxes, panels or card grids.

**The Fixed Columns Rule.** Loading, empty, filled and paid states occupy the same grid cells.

## Elevation & Depth

Flat; depth comes from rule weight, band changes and the Paper Deep wash. Only the wallet menu and the adapter's wallet-list modal cast shadows, in navy at low alpha (values in the sidecar).

**The Paper-Is-Flat Rule.** Nothing on the page casts a shadow; only layers that float over it take one soft drop.

## Shapes

Square-shouldered: 2px corners on controls, none on rows, fields, tables or rules. Round only for 6 to 7px state dots, the radio ring and token logos. Lines are 1px; the stamp uses 2px. Dashed lines are only the perforation and the words rule.

## Components

- **Button**: primary action-colour fill or quiet 1px ink outline on paper; sizes 40/48/52px. Motion deepens the fill (quiet: Paper Deep wash, action-colour text and border), nudges the arrow 3px, presses to 0.98; focus plays hover. Disabled is the `off` variant (Paper Deep ground, Tertiary Ink text), never opacity. `menu` adds aria-haspopup/expanded/controls.
- **InkLink**: every text link. Colour shifts one step and a current-colour rule draws from the left on hover and focus; inline links keep a rule underline at rest; the active nav item holds hover.
- **Payee Line**: the field is the rule it is written on (48px, 1px ink bottom line); action colour on hover, action colour and 2px on focus.
- **Ruled Rows / Holdings**: label/value rows on rules; the holdings table shows from 768px, a stacked ruled list below.
- **Spendability Mark**: a 7px state dot plus the state word, never a pill.
- **Token Choice**: radio rows with a ring that fills with the action colour; chosen row on Paper Deep; risky tokens blocked.
- **Numbered Steps**: one checkout decision at a time, the numeral in Tertiary Ink before a title.
- **Perforation**: dashed line between invoice and payer and before the shareable link; the remittance preview opens on a solid rule instead.
- **Paid Stamp**: Besley 600 caps in Stamp Vermilion, 2px border plus offset outline, rotated -4deg, multiplied; nothing else disappears.
- **Navigation**: sticky opaque header in the colour of the band below it, Besley wordmark, nav links, network dot (Tertiary Ink on mainnet, Caution on devnet), wallet control; on mobile, links and network move to a second ruled row.
- **Wallet Control**: primary "Select Wallet"/"Connect" until connected, then a quiet mono address button opening a Motion menu (ink rules top and bottom, 44px items washing to Paper Deep and the action colour).
- **Draw Rules**: the one scroll animation. `data-draw` rules and holding-weight lines scale in from the left once on enter; fully drawn without JS or under reduced motion.

## Do's and Don'ts

### Do:
- **Do** state every headline amount in figures and in words on a dashed rule.
- **Do** colour through the ink tokens so a band can re-ink the component.
- **Do** use the `--text-*` tokens; add a token rather than an arbitrary size.
- **Do** route every link and button hover through Button, InkLink or Motion variants.
- **Do** mark new rules with `data-draw` inside DrawRules.

### Don't:
- **Don't** use gradients.
- **Don't** use boxes, panels, tiles or card grids.
- **Don't** add a second action colour within a band or use it for decoration.
- **Don't** hard-code a hex in a component or in theme.ts; add or re-declare a token in globals.css.
- **Don't** fade a disabled button with opacity; use the off variant.
- **Don't** use Inter, Arial or a system face for display.
- **Don't** add a second scroll-driven animation.
- **Don't** use dashed lines beyond the perforation and the words rule.
- **Don't** add shadows to anything that sits on the page.
