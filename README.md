# SafeSettle

**See which of your Solana tokens you can really spend, and get paid in exact USDC by clients who hold any token.**

SafeSettle does two things:

1. **Wallet audit ("Explain my loss").** Paste any Solana wallet address, or connect your wallet. You get one plain-language report: what the wallet is worth, its realised and unrealised PnL, and which tokens are *Safe*, *High slippage* or *Risky / illiquid*, with the reason for each. A short diagnosis explains where the losses came from.
2. **USDC invoices.** A freelancer or merchant creates a payment link for an exact USDC amount, or prices it in USD, EUR, GBP, NGN, KES, ZAR or GHS and lets CoinGecko's live rate fix the USDC. Their client opens it, connects a Solana wallet and pays with SOL, USDC or any liquid token they hold. The token is swapped so that the merchant receives **exactly** the invoiced USDC. The payment is then checked on-chain.

**Live app:** https://safesettle-chi.vercel.app (Solana mainnet)

Built for **Long Tail: a Coingecko API Hackathon on Solana**, Consumer Apps track.

| Wallet audit | Create an invoice | Pay an invoice |
| --- | --- | --- |
| ![Wallet audit with diagnosis and spendability of each holding](docs/screenshots/audit-report.png) | ![Invoice form priced at ₦150,000, converted at CoinGecko's rate to 108.98 USDC](docs/screenshots/create-invoice.png) | ![Payment page for a ₦150,000 invoice settled as 108.98 USDC, with the Solana Pay QR code](docs/screenshots/checkout.png) |

---

## Try it (do this, see that)

On the live app, or locally after the setup below:

1. **Connect and audit your wallet.** On `/`, connect a wallet (Phantom, Solflare or any Wallet Standard wallet) and approve the free sign-in message it shows. Your balances appear as soon as you approve it (not before): total value and each token, priced by CoinGecko. Press **Audit my wallet** for the full audit. Without a wallet, paste any Solana address, or press **Try a sample wallet** (`5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9`, which holds tokenized stocks such as TSLAx and CRCLx). After about 3 to 20 seconds you see the total value, the PnL, a diagnosis labelled *Written by Gemini* or *Rule-based*, and a holdings table in which each token is marked *Safe*, *High slippage* or *Risky / illiquid*, with its reason.
   Tokenized stocks (xStocks such as TSLAx, Ondo tokens such as CRCLon) carry a **Tokenized stock** badge and a note on their thinner liquidity outside US trading hours.
   Every *High slippage* or *Risky / illiquid* holding, and any holding at an unrealised loss, has a **Convert to Safe USDC** action (step 6).
   You also get a **safety grade** (A to F): the share of the wallet's value in risky tokens, counted in full, and high-slippage tokens, counted at half. **Share on X** or **Copy link** gives a `/report/<id>` page whose link unfurls into a report-card image.
2. **Create an invoice.** On `/invoice/new`, enter a name, an amount and a receiving Solana wallet, then press **Create payment link**. The amount can be in USDC, or in USD, EUR, GBP, NGN, KES, ZAR or GHS: pick the currency beside the amount and you see the exact USDC it converts to at CoinGecko's live rate. That rate is locked when the link is created, and the client pays the USDC amount. You get a `/pay/<invoiceId>` link and a QR code of it for in-person payments. The page then watches for the payment and turns **Paid**, with a receipt link, as soon as the client pays from any device.
3. **Pay it.** Open the link and connect a mainnet wallet (Phantom, Solflare or any Wallet Standard wallet). **Smart Pay** preselects the best token to pay with and shows why, with a badge such as *No swap · Safe* or *Lowest slippage · Safe*. It ranks the *Safe* tokens that cover the invoice: USDC first, then the lowest price impact estimated from CoinGecko pool depth. It avoids selling a token that is up 15% or more in 24 hours, and a tokenized stock while US markets are closed, when a cleaner option exists. If only *High slippage* tokens qualify, it suggests one but never preselects it. You can pick another token, and **Use best token** switches back. You see a live quote, refreshed every 30 seconds, showing how much of that token pays the invoice, along with its safety rating. The payment transaction is prepared in the background with each quote, so **Pay** opens the wallet straight away. *Risky* tokens are blocked. *High slippage* tokens need an explicit confirmation. Then sign. The invoice turns **Paid** once the transaction is verified on-chain. *Already paid?* lets anyone verify a payment by its transaction signature.
4. **Or pay from a phone.** Without a wallet connected, the payment page shows a **Solana Pay QR code** for the exact USDC amount. Scan it with Phantom or Solflare and the page turns Paid on its own once the payment is verified. The same happens when the client opens the payment link on a phone and pays there: every open payment page checks Solana every few seconds for a transaction carrying the invoice memo. Some wallet scanners (Phantom's, on mainnet) send the QR payment as a plain USDC transfer without the memo; SafeSettle still matches it by its exact amount arriving in the merchant's USDC account after the invoice was created.
5. **Keep the receipt.** A paid invoice shows a **Verified Safe Receipt**, also at `/receipt/<invoiceId>`. It lists the USDC the merchant received, the recipient, the token and amount the payer spent and its USD value (from CoinGecko), and that token's safety tier, quoted price impact, pool liquidity and top-10 holder share. The safety figures are recorded by the server from the live quote it built the payment on; if the payment was made elsewhere, they are read from CoinGecko when it is verified and labelled so. It also shows the network fee and a Solscan link. **Copy receipt summary** copies a plain-text proof; **Copy receipt link** shares the page. It can be printed or saved as a PDF.
6. **Convert a risky token to USDC.** From an audit, press **Convert to Safe USDC** on a holding, or open `/convert`. Connect the wallet that holds the token, choose 25%, 50% or all of it and a slippage limit. A live Jupiter *exact-in* quote shows the USDC you receive, the minimum after slippage, the price impact, how far that is from the CoinGecko value, and the token's safety rating. Anything short of *Safe* needs an explicit confirmation, and quotes that move the price more than 15% are refused. The USDC lands in your own wallet.

7. **See your history.** **History** (`/activity`) lists, for your signed-in wallet, the invoices you created (paid or waiting, with their links and receipts; an unpaid one can be **deleted**, after SafeSettle checks Solana for a payment that has just arrived, while a paid one always stays), the invoices you paid, and your recent Solana transactions described by what they did, such as *Swapped 0.0175 SOL for 1 USDC*, each with a Solscan link. Below it, **Agent activity** lists every call AI agents made to SafeSettle's MCP server (step 9): whether a guardrail allowed or blocked it, and why.
8. **Sell in a shop (`/pos`).** Open **POS** on a phone or a Solana Seeker. The first time, enter the business name and the receiving wallet (or tap *Use my connected wallet*); this stays on the device. Key in a price on the keypad, in USDC or in USD, EUR, GBP, NGN, KES, ZAR or GHS. For other currencies the screen shows the USDC it converts to, at CoinGecko's live rate refreshed every 30 seconds. Tap **Charge**: the customer scans a **Solana Pay QR code** for the exact USDC, or switches to **Pay with any token** to scan the checkout link and pay with SOL, a memecoin or a tokenized stock. The terminal watches Solana and, once the payment is verified, chimes, vibrates and shows a large **Paid** screen with the token the customer spent and a Solscan link.
9. **Let an AI agent pay or invoice (MCP).** Add `https://safesettle-chi.vercel.app/api/mcp` to any MCP client as a remote (Streamable HTTP) server. The agent can audit a token, create a guarded invoice, and build an exact-out payment that its own wallet signs; SafeSettle never holds a key. Tokens rated *Risky / illiquid*, or whose deepest pool holds under $10,000, are refused before any quote, as is any amount over the agent's stated budget or 1,000 USDC. See [AI agents (MCP)](#ai-agents-mcp).

**On a phone.** In Chrome on Android, including a Solana Seeker, **Select Wallet** lists **Mobile Wallet Adapter** first. It opens the installed wallet app (Phantom, Solflare, or Seed Vault Wallet on a Seeker, whose keys stay in the Seed Vault) to approve the connection under SafeSettle's name and icon.

**Wallet sign-in.** Each new connection asks the wallet to sign a free message (no transaction). Refusing disconnects the wallet. Balances and tokens on the audit, payment and convert pages load only after the wallet has signed in. The connection ends after 30 minutes without activity, and after a disconnect the next connection asks again. The server checks the signature before it lists a wallet's invoices.

> Paying moves real funds on mainnet. Jupiter swaps are mainnet-only.

---

## How Coingecko API is used

Coingecko is the data source for every price, PnL, liquidity and risk figure in the app. All calls go through a typed server-side client ([src/lib/coingecko](src/lib/coingecko)), and every response is checked with a schema.

| Endpoint | Used for |
| --- | --- |
| `GET /onchain/wallets/{wallet}/balances` | The wallet's holdings and their USD value (audit) |
| `GET /onchain/wallets/{wallet}/pnl` | Realised and unrealised PnL, per token and in total, which feeds "Explain my loss" |
| `GET /onchain/networks/solana/tokens/multi/{mints}` | Price, 24h change and the deepest pool's liquidity for each token (audit and checkout) |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Holder concentration (top-10 share), honeypot flag, GeckoTerminal trust score (`gt_score`) and token details for the risk score |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Every GeckoTerminal pool for the token: the deepest pool against the $10,000 floor, and the price spread across pools (checkout, POS and agent payments) |
| `GET /onchain/networks/solana/pools/{address}` | One pool's reserve and prices, for the MCP audit tool's `poolAddress` option |
| `GET /news?coin_id=…` | Recent headlines for the biggest losers, quoted in their loss explanation |
| `GET /simple/price?ids=usd-coin&vs_currencies=…` | The price of 1 USDC in EUR, GBP, NGN, KES, ZAR and GHS, for invoices priced in those currencies |

The risk scorer ([src/lib/risk/scorer.ts](src/lib/risk/scorer.ts)) turns this data into the three spendability states:

- **Risky / illiquid:** the deepest pool holds less than $10k, or the top 10 holders own more than 85% of supply, or the token's price differs by more than 10% between its liquid pools, or the swap's price impact is above 5%.
- **High slippage:** the deepest pool holds less than $100k, or the top 10 holders own more than 50%, or pool prices differ by more than 2%, or the price impact is above 1%.
- **Safe:** none of the above.

**What kind of token it is ([src/lib/risk/token-class.ts](src/lib/risk/token-class.ts)).** The holder and pool-spread rules exist to catch memecoins and rugs, but on real assets they misfire: the top 10 holders of wrapped SOL, Wormhole ETH or USDT are DEX pools, bridges and exchanges. So each token is first classed by its contract:

- **Verified:** an official mint, matched by exact address: SOL, USDC, USDT, PYUSD, Wormhole ETH and BTC, cbBTC, JitoSOL, mSOL, bSOL, JupSOL, JUP, JTO, PYTH and RAY. Holder concentration is skipped and the pool spread only cautions above 10%. The liquidity floor, price and price impact still apply. These tokens carry a **Verified** badge in the audit.
- **Listed:** listed on CoinGecko and verified on GeckoTerminal. A top-10 share of 50–85% is disclosed without lowering the rating, above 85% it cautions instead of blocking, and the pool spread cautions above 5%.
- **Unknown:** every rule applies, plus the contract's authorities: an active freeze authority (the issuer can freeze your tokens) or mint authority (it can print more) is a caution.

A token that uses the ticker of an official one (say "USDC") from a different contract is flagged as not the official token, so a copycat never inherits the trust.

**Pool liquidity check ([src/lib/risk/liquidity.ts](src/lib/risk/liquidity.ts)).** At checkout SafeSettle reads all of the token's GeckoTerminal pools. It uses the deepest *single* pool, not the sum, because many thin pools cannot absorb one payment. It then compares the token's price across the pools above the $10,000 floor: a wide spread means one pool is stale, being drained or manipulated, so a quote routed through it is not the market price. The quote card shows the deepest pool and its DEX, whether it clears the floor, how many pools were checked and the spread. If the CoinGecko API cannot answer (no key, plan limit, rate limit or outage), the same pool data is read from the public GeckoTerminal API and labelled as such.

Missing data is never read as safe: no price or no pool data makes a token *Risky / illiquid*, and when holder data could not be fetched the token is labelled "holder concentration unknown" so its rating visibly rests on liquidity alone.

At checkout the same scorer runs on the token the payer picks, so SafeSettle refuses or warns before a risky swap. **Smart Pay** ranks the payer's tokens on the deepest pool's reserve and 24h price change from the multi-token endpoint. **Convert to Safe USDC** re-scores the token on its live sell quote.

**Invoices in local currencies:** a merchant can price an invoice in USD, EUR, GBP, NGN, KES, ZAR or GHS. The server converts the price to USDC at CoinGecko's rate when the invoice is created, rounds up to the cent, and locks that rate on the invoice. USD is priced 1:1 with USDC. If CoinGecko can't be reached, a fixed approximate rate is used and the invoice says so. Payment is still settled and verified in USDC only.

Tokenized stocks are recognised from CoinGecko categories (stock or equity), from names such as "Tesla xStock" or "(Ondo Tokenized)", and from tickers such as TSLAx or CRCLon on Token-2022 mints.

CoinGecko prices also give each receipt the USD value of what the payer spent, measured when the payment was verified, and its liquidity and holder figures form the receipt's safety snapshot.

Following the [Coingecko attribution guide](https://brand.coingecko.com/resources/attribution-guide), a linked "Powered by Coingecko API" credit appears wherever its data is shown: below the audit report, below the checkout's token list, on the convert page, on the report card page and its image, and on receipts.

## How Solana is used

- **Wallets:** Solana Wallet Adapter supports Phantom, Solflare and any Wallet Standard wallet. The connected wallet can be audited in one click.
- **Solana Mobile (Seeker):** on Android, the [Mobile Wallet Adapter 2.0](https://docs.solanamobile.com) ([src/lib/wallet/mobile.ts](src/lib/wallet/mobile.ts)) connects to the installed wallet app, including Seed Vault Wallet on a Seeker, with SafeSettle's app identity and the mainnet chain. Authorizations are cached, so reconnecting does not ask again.
- **Agent payments (MCP):** `pay_invoice_exact_out` returns the same exact-out versioned transaction the web checkout builds, unsigned, for the agent's own wallet to sign and send; `confirm_invoice_payment` then runs the on-chain verification below.
- **Wallet sign-in:** each connection signs a free message (no transaction). The server checks that signature ([src/lib/wallet/verify-signin.ts](src/lib/wallet/verify-signin.ts)) before it returns a wallet's invoices and history.
- **History:** [src/lib/history/activity.ts](src/lib/history/activity.ts) reads the wallet's recent transactions from the Solana RPC and describes each one (swap, transfer, SafeSettle invoice payment) with a Solscan link.
- **Exact-out payments:** the checkout asks the Jupiter Swap API for an *exact-out* quote and swap instructions (input: the payer's token; output: the exact invoice amount of USDC). It then builds **one versioned transaction** ([src/lib/checkout/transaction.ts](src/lib/checkout/transaction.ts)) that:
  - creates the merchant's USDC associated token account if it is missing,
  - runs the swap straight into that account,
  - adds an SPL Memo naming the invoice ID (the payer's note stays off-chain).

  The payer signs this transaction in their own wallet.
- **On-chain verification:** [src/lib/checkout/verify.ts](src/lib/checkout/verify.ts) fetches the confirmed transaction from a Solana RPC. It accepts the payment only if the transaction succeeded, carries exactly one SafeSettle memo naming this invoice, and the merchant's USDC account (correct mint and owner) received at least the invoice amount. Only then is the invoice marked Paid, with a Solscan link.
- **Convert to Safe USDC:** [src/lib/convert/service.ts](src/lib/convert/service.ts) asks Jupiter for an *exact-in* quote (sell exactly this much) and builds one versioned transaction. If needed, it first opens the owner's own USDC account, then swaps into it. The owner signs; SafeSettle never holds funds.
- **Solana Pay:** each invoice also has a [Solana Pay](https://docs.solanapay.com/spec) transfer request ([src/lib/checkout/solana-pay.ts](src/lib/checkout/solana-pay.ts)). It asks for the exact USDC amount, includes the same invoice memo, and adds a reference key derived from the invoice ID. While the QR code is open, the page polls `/api/invoice/detect`. That endpoint finds transactions carrying the reference key and runs the same verification on them. If a wallet sends the QR payment as a plain transfer without the memo or reference key, it falls back to a memo-less transfer of exactly the invoice amount into the merchant's USDC account, made after the invoice was created. That transfer goes to the newest unpaid invoice of that amount, and a one-time claim on its signature stops one transfer from settling two invoices.

## AI agents (MCP)

`POST /api/mcp` is a [Model Context Protocol](https://modelcontextprotocol.io) server: stateless Streamable HTTP, JSON-RPC 2.0, protocol versions 2025-06-18, 2025-03-26 and 2024-11-05 ([src/lib/mcp](src/lib/mcp)). For a client that only speaks stdio:

```json
{
  "mcpServers": {
    "safesettle": { "command": "npx", "args": ["-y", "mcp-remote", "https://safesettle-chi.vercel.app/api/mcp"] }
  }
}
```

| Tool | What it does |
| --- | --- |
| `audit_solana_token` | Rates a mint *Safe*, *High slippage* or *Risky / illiquid* with reasons: CoinGecko price, GeckoTerminal trust score, top-10 holders, honeypot flag, deepest pool against the $10,000 floor and the price spread across pools. Read-only. |
| `create_guarded_invoice` | Creates an invoice in USDC or a local currency. Refused if the USDC amount is over `budgetUsdc` or 1,000 USDC. Returns the checkout link and Solana Pay URL. |
| `pay_invoice_exact_out` | Audits the token first, then quotes and builds the unsigned exact-out transaction. Refused for *Risky / illiquid* tokens, a deepest pool under $10,000 or one that cannot be verified, an amount over budget, slippage above 2%, or *High slippage* without `acceptHighSlippage`. |
| `confirm_invoice_payment` | Verifies the sent transaction on-chain (memo, mint, owner, amount) and marks the invoice Paid. |
| `get_invoice_status` | Returns an invoice's state, settling a Solana Pay payment if one has landed. |

**Guardrails against prompt injection.** An agent's arguments may carry text planted by whatever it read. The merchant name and memo must be short plain text: links, control or invisible characters (zero-width, bidi overrides) and instruction-like phrases ("ignore previous instructions", "system:") are refused ([src/lib/agent/guards.ts](src/lib/agent/guards.ts)). Limits come only from typed fields and server caps, never from text. Tool results put invoice text under `untrusted`, so the next agent reading it treats it as data. Every call, allowed or blocked, is written to the agent audit log shown on `/activity` (Redis when configured, else `.data/agent-log.json`).

## Built during the hackathon

The whole project was built during the hackathon. The first commit is dated 3 Dec 2026; see the git history. Nothing was carried over from an earlier project. The Seeker point-of-sale screen, Mobile Wallet Adapter, GeckoTerminal pool checks and the MCP server for AI agents were added on 14 Dec 2026.

---

## Run it locally

Requirements: Node.js 20 or newer, and npm.

```bash
git clone https://github.com/Tolex081/safesettle.git
cd safesettle
npm install
cp .env.example .env.local   # then fill in the values below
npm run dev                  # http://localhost:3000
```

### Environment variables

All of them are listed in [.env.example](.env.example). It contains no real keys.

| Variable | Needed? | What it does |
| --- | --- | --- |
| `COINGECKO_API_KEY` | **Required** | Coingecko API key. The on-chain wallet endpoints need an Analyst plan or above. |
| `COINGECKO_API_PLAN` | Required | `pro` (pro-api.coingecko.com) or `demo` |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | Recommended | A dedicated RPC (Helius, Triton, QuickNode). Without it the app falls back to the heavily rate-limited public endpoint. |
| `NEXT_PUBLIC_SOLANA_NETWORK` | Optional | `mainnet-beta` (default) or `devnet`. Payments work on mainnet only. |
| `JUPITER_API_KEY` | Optional | Raises the Jupiter rate limit. The keyless limit is 0.5 requests per second. |
| `GEMINI_API_KEY` | Optional | Google Gemini writes the diagnosis. Without it, the rule-based diagnosis is used. If Gemini is overloaded, the app retries and then tries a lighter model. |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-flash-latest` |
| `REDIS_URL` or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` | Required when hosted | Invoice storage. Locally, without them, invoices are saved as JSON files in `.data/`. On Vercel the invoice routes return a clear "no invoice storage configured" error instead, because its filesystem does not persist (set `ALLOW_EPHEMERAL_INVOICES=1` only for a throwaway preview). |

### Checks

```bash
npm test            # Vitest: risk scorer, pool parser, agent guardrails, MCP server, payment verification
npm run typecheck
npm run lint
npm run build
```

The tests need no keys or network: every CoinGecko, Jupiter, RPC and storage call is mocked or replaced by a fixture.

## Project layout

```
src/app/                    pages (/, /convert, /invoice/new, /pay/[invoiceId], /receipt/[invoiceId], /report/[id], /activity, /pos) and API routes
src/app/api/mcp             POST: the MCP server for AI agents
src/app/api/agent/log       GET: the agent audit log for /activity
src/lib/mcp                 MCP JSON-RPC handling and the five agent tools
src/lib/agent               agent guardrails (text, budget, slippage) and the audit log
src/lib/pos                 point-of-sale payment chime and vibration
src/lib/coingecko/geckoterminal.ts  GeckoTerminal pools, with the public-API fallback
src/app/api/wallet/audit    GET: run a wallet audit
src/app/api/invoice         POST: create an invoice, GET: read one; /confirm: verify a payment by signature; /detect: find a Solana Pay payment; /delete: delete one of your own unpaid invoices
src/app/api/swap            quote and build the exact-out payment transaction
src/app/api/checkout        the payer's spendable holdings
src/app/api/convert         quote and build the exact-in sale of a token into the owner's own USDC
src/app/api/fx/rates        GET: the price of 1 USDC in each invoice currency (form preview only)
src/app/api/wallet/history  POST: the signed-in wallet's invoices and recent transactions
src/lib/coingecko           typed Coingecko client, endpoints and schemas
src/lib/risk                spendability scorer, token class (verified, listed, unknown) and pool liquidity check
src/lib/audit               audit pipeline, loss selection, AI and rule-based diagnosis
src/lib/checkout            quote, safety check, Smart Pay ranking, transaction building, verification, receipts and their safety snapshots, Solana Pay
src/lib/convert             Convert to Safe USDC: eligibility and the exact-in swap
src/lib/tokenized-stock.ts  tokenized stock detection and US market hours
src/lib/report              wallet safety grade and shareable report cards (Redis or local files)
src/lib/jupiter             Jupiter Swap API client
src/lib/invoice             invoice store (Redis or local files)
src/lib/fx                  invoice currencies and CoinGecko USDC rates
src/lib/history             wallet activity for the History page
src/lib/wallet              wallet sign-in message, session and signature check
```

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Zod, Solana web3.js, Wallet Adapter and Mobile Wallet Adapter, Jupiter Swap API, Coingecko API (with GeckoTerminal onchain data), Model Context Protocol, Google Gemini (optional), Redis and Vitest. It is deployed on Vercel.

*Not financial advice.*
