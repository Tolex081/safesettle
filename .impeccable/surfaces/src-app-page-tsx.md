---
version: 1
slug: "src-app-page-tsx"
primary_target: "src/app/page.tsx"
related_targets: ["src/app/invoice/new/page.tsx","src/app/pay/[invoiceId]/page.tsx"]
---

# SafeSettle app surfaces

Scope: `/` wallet audit, `/invoice/new` create invoice, `/pay/[invoiceId]` checkout, shared nav. Visitor mode: Operate.

Audience and job: wallet holders reading what a wallet is worth and what can be spent; merchants creating a USDC payment link; payers settling it with any liquid token. Redesign 2026-12-03: the user found the previous "printed like currency" world too sparse (no hierarchy, main action lost in empty space) and too loud (full-page saffron, ultramarine and jade bands). Kept constraints: all content and links stay; Motion hover states on links and buttons; exactly one GSAP scroll animation; no gradients.

## Direction contract

THESIS: Every token walks through customs. The audit sorts holdings into three channels (green clears checkout, amber must be declared, red is held) so the answer to "what can I actually spend" is where a token stands, not a badge to decode. Refuses the dark Solana stat-tile dashboard and the empty editorial hero.

OWN-WORLD: White arrivals-hall ground (#FFFFFF) with a pale hall-floor grey (#F4F5F4) for work areas, signage black (#111111) ink and the only action colour (solid black buttons), hairline rules (#E3E6E3). Channel enamel signs: green #00704A, amber #E8A317 (black text), red #D52B1E, used only as solid sign plates on channel headers and state chips, always with their word and shape (circle, triangle, square). Archivo for everything; signs in tracked caps. Radii 6px on controls and panels; panels allowed, no nested cards.

STORY: Paste an address, see the wallet value and what is spendable, read each token in its channel with why it sits there; or create an invoice and share the link; the payer sees the amount, picks a green or amber token, reads the exact quote, pays, and sees the invoice marked Paid.

FIRST VIEWPORT: White top bar (wordmark, Audit, Create invoice, network dot, black wallet button). A compact header row: "Explain my loss" at 48px with lede on the left 6/12; address field plus black Audit wallet button on the right 6/12. Directly below, three channel lanes side by side, each topped by its enamel sign plate and description; empty state explains, filled state lists tokens. A slim hall-floor strip below: Get paid in USDC with Create invoice. Primary action: Audit wallet.

FORM: Customs Channels, position 1 of 7 on the grounded list (chosen as Impeccable's pick over the assigned Exchange Counter); seed:ec1a2a74dfa62756. Signature interaction: when an audit lands, token rows slide into their channel lane; the one GSAP scroll animation lets lane rows rise into place as the report scrolls into view.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
