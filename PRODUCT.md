# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two audiences, weighted equally:

- **Solana wallet holders** who want to know what a wallet is really worth, why its tokens lost value, and which tokens can actually be sold or spent without heavy slippage. They paste any address (or use their connected wallet) and read a report.
- **Freelancers and small merchants** who want to be paid in USDC. They create a payment link; their client opens it, connects a wallet and pays with any liquid token they hold.

## Product Purpose

SafeSettle audits Solana wallet risk, explains losses in plain language, and lets anyone pay a USDC invoice with the tokens they already hold. Success: a holder understands their wallet in one read, and a merchant receives the exact USDC amount without the payer needing USDC.

## Positioning

Honest risk plus exact settlement. SafeSettle tells people plainly which tokens cannot really be spent (illiquid, high slippage, concentrated holders) and refuses or warns before a risky swap, while the merchant always receives exactly the invoiced USDC amount (Jupiter exact-out swap, verified on-chain).

## Operating Context

- Routes: `/` wallet audit ("Explain my loss"), `/invoice/new` create invoice, `/pay/[invoiceId]` checkout.
- Wallets: Wallet Standard wallets, plus Phantom and Solflare adapters; network is mainnet-beta or devnet (shown in the nav).
- Data: CoinGecko and GeckoTerminal for prices, liquidity and holder concentration; Jupiter Swap API for quotes and transactions; Solscan for explorer links.
- The diagnosis is written by Google Gemini when a Gemini key is set, otherwise rule-based; the UI labels which.

## Capabilities and Constraints

- Spendability states: Safe, High slippage (payer must accept before paying), Risky / illiquid (blocked as a payment token).
- Loss explanations carry a severity: low, medium, high.
- Checkout quotes refresh every 30 seconds; max slippage options 0.5%, 1%, 2%; a payer can verify an existing transaction by signature.
- Invoice memo is shown on the payment page only, never written on-chain.
- Audits can take up to a minute.
- Report footer: "Not financial advice."

## Brand Commitments

- Name: SafeSettle. No logo, colours or fonts are fixed.
- All existing copy and links stay.

## Evidence on Hand

No testimonials, customer names, volumes or benchmarks exist. Do not invent any.

## Product Principles

1. Say the uncomfortable thing plainly: a token that cannot be spent is named as such.
2. The number the merchant asked for is the number they get.
3. Show where every figure came from (data source, on-chain link, who wrote the diagnosis).
4. Never move funds without an explicit, informed confirmation from the payer.
