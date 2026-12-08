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

<!-- impeccable:design-map -->
Name: SafeSettle
Colors: primary: action-blue #2539b5; neutral: paper #f7f1e3; state: state-safe #2a6544; stamp: stamp-vermilion #c93a20; band: band-saffron #f3c332; primary: action-blue-pressed #1a2a8c (+14 more in the sidecar)
Spacing: gutter-mobile 20px, gutter 40px, column-gap 40px, row 20px, section-top 32px, container 1312px
Radius: control 2px, dot 9999px
North Star: "Printed Like Currency"
Rules:
- The One Action Colour Rule. Each band has exactly one action colour (blue on cream, saffron and jade; saffron on ultramarine), used only for what you can press or what just settled.
- The Denomination Rule. A page or major section is printed in one band colour from the class set; a new ground is a new band class with its full ink set, never a one-off fill.
- The Contrast Floor Rule. Every text ink is at least 4.9:1 on its band and on its band's deep paper.
- The State Ink Rule. State colours never decorate or fill, and always travel with a word.
- The No Gradient Rule. Every colour is flat.
- The Figures-and-Words Rule. Every headline amount appears twice: in Besley figures, then in words (`src/lib/words.ts`) on a dashed Tertiary Ink rule, in ui or small, Secondary Ink.
- The Tabular Figures Rule. Numbers in columns and ruled rows use tabular lining numerals.
- The Mono-for-Machines Rule. Mono is only for addresses, mints, signatures, IDs and links.
- The Ruled-Not-Boxed Rule. Space, type and 1px lines organise everything; no boxes, panels or card grids.
- The Fixed Columns Rule. Loading, empty, filled and paid states occupy the same grid cells.
- The Paper-Is-Flat Rule. Nothing on the page casts a shadow; only layers that float over it take one soft drop.
Don't:
- Don't use gradients.
- Don't use boxes, panels, tiles or card grids.
- Don't add a second action colour within a band or use it for decoration.
- Don't hard-code a hex in a component or in theme.ts; add or re-declare a token in globals.css.
- Don't fade a disabled button with opacity; use the off variant.
- Don't use Inter, Arial or a system face for display.
- Don't add a second scroll-driven animation.
- Don't use dashed lines beyond the perforation and the words rule.
- Don't add shadows to anything that sits on the page.
Map: src/app/globals.css
Map: src/lib/theme.ts
Map: src/lib/words.ts
Full: .impeccable/design-full.md (read a section when you need its detail)
