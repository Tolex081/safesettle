import "server-only";
import type { NewsArticle, WalletPnlTokenStat } from "@/lib/coingecko/schemas";
import { formatPct, formatUsd, formatUsdPrice } from "@/lib/format";
import { HOLDER_DATA_UNKNOWN_REASON } from "@/lib/risk/scorer";
import type { LossSeverity, TokenHolding, TokenLossExplanation, TokenPnl } from "@/types/wallet";
import { toTokenPnl } from "./holdings";

/** Ignore losses smaller than this (dust, rounding). */
const MIN_LOSS_USD = 1;
/** Without PnL history, a 24h drop this steep still warrants an explanation. */
const SHARP_DROP_PCT = -15;
export const MAX_LOSS_EXPLANATIONS = 8;

export interface LossCandidate {
  mint: string;
  symbol: string;
  name: string;
  /** Present when the token is still held. */
  holding: TokenHolding | null;
  pnl: TokenPnl | null;
  /** realized + unrealized, negative for a loss. Null when PnL is unknown. */
  lossUsd: number | null;
  /** lossUsd as a percent of total USD bought. */
  lossPctOfCost: number | null;
  coingeckoCoinId: string | null;
  news: Pick<NewsArticle, "title" | "source_name" | "posted_at" | "url">[];
}

function totalPnl(pnl: TokenPnl | null): number | null {
  return pnl ? pnl.realizedUsd + (pnl.unrealizedUsd ?? 0) : null;
}

/** Picks the tokens worth explaining: biggest USD losers first, then sharp unexplained drops. */
export function selectLossCandidates(
  holdings: readonly TokenHolding[],
  pnlStats: readonly WalletPnlTokenStat[],
  coinIdByMint: ReadonlyMap<string, string>,
): LossCandidate[] {
  const candidates: LossCandidate[] = [];
  const held = new Set(holdings.map((h) => h.mint));

  for (const h of holdings) {
    const loss = totalPnl(h.pnl);
    const sharpDrop = (h.priceChange24h ?? 0) <= SHARP_DROP_PCT && (h.valueUsd ?? 0) >= MIN_LOSS_USD;
    if ((loss !== null && loss <= -MIN_LOSS_USD) || (loss === null && sharpDrop)) {
      candidates.push({
        mint: h.mint,
        symbol: h.symbol,
        name: h.name,
        holding: h,
        pnl: h.pnl,
        lossUsd: loss,
        lossPctOfCost: loss !== null && h.pnl && h.pnl.totalBuyUsd > 0 ? (loss / h.pnl.totalBuyUsd) * 100 : null,
        coingeckoCoinId: coinIdByMint.get(h.mint) ?? null,
        news: [],
      });
    }
  }

  // Positions already sold at a loss.
  for (const stat of pnlStats) {
    if (held.has(stat.address) || stat.realized_pnl_usd === null || stat.realized_pnl_usd > -MIN_LOSS_USD) continue;
    const pnl = toTokenPnl(stat);
    const loss = totalPnl(pnl);
    candidates.push({
      mint: stat.address,
      symbol: stat.symbol.trim().slice(0, 64) || "UNKNOWN",
      name: stat.name,
      holding: null,
      pnl,
      lossUsd: loss,
      lossPctOfCost: loss !== null && pnl && pnl.totalBuyUsd > 0 ? (loss / pnl.totalBuyUsd) * 100 : null,
      coingeckoCoinId: coinIdByMint.get(stat.address) ?? null,
      news: [],
    });
  }

  return candidates
    .sort((a, b) => {
      if (a.lossUsd !== null && b.lossUsd !== null) return a.lossUsd - b.lossUsd;
      if (a.lossUsd !== null) return -1;
      if (b.lossUsd !== null) return 1;
      return (a.holding?.priceChange24h ?? 0) - (b.holding?.priceChange24h ?? 0);
    })
    .slice(0, MAX_LOSS_EXPLANATIONS);
}

export function lossSeverity(c: LossCandidate): LossSeverity {
  const abs = Math.abs(c.lossUsd ?? 0);
  const pct = c.lossPctOfCost ?? 0;
  const status = c.holding?.safetyStatus;
  const drop24h = c.holding?.priceChange24h ?? 0;
  if (pct <= -50 || abs >= 1_000 || status === "RISKY_ILLIQUID") return "high";
  if (pct <= -20 || abs >= 100 || status === "HIGH_SLIPPAGE" || drop24h <= -20) return "medium";
  return "low";
}

/** Plain-English facts about a loss, used both as the rule-based reason and as LLM input. */
export function lossFactors(c: LossCandidate): string[] {
  const facts: string[] = [];
  const h = c.holding;
  const pnl = c.pnl;

  if (h && pnl?.avgBuyPriceUsd && h.priceUsd !== null && h.priceUsd < pnl.avgBuyPriceUsd) {
    const below = ((h.priceUsd - pnl.avgBuyPriceUsd) / pnl.avgBuyPriceUsd) * 100;
    facts.push(
      `It trades at ${formatUsdPrice(h.priceUsd)}, ${formatPct(below)} versus your average entry of ${formatUsdPrice(pnl.avgBuyPriceUsd)}.`,
    );
  }
  if (pnl && pnl.realizedUsd <= -MIN_LOSS_USD) {
    facts.push(`Selling below your entry locked in ${formatUsd(Math.abs(pnl.realizedUsd))} of realized losses.`);
  }
  if (!h) facts.push("You no longer hold this token.");
  if (h?.priceChange24h !== null && h?.priceChange24h !== undefined && h.priceChange24h <= -10) {
    facts.push(`The price moved ${formatPct(h.priceChange24h)} in the last 24 hours.`);
  }
  // Data caveats explain the rating, not the loss.
  if (h) facts.push(...h.safetyReasons.filter((r) => r !== HOLDER_DATA_UNKNOWN_REASON));
  if (h?.isTokenizedStock) {
    facts.push(
      "As a tokenized stock it tracks the underlying share price, and onchain it can trade at a discount when pool liquidity is thin or the stock market is closed.",
    );
  }
  const headline = c.news[0];
  if (headline) facts.push(`Recent headline: "${headline.title}" (${headline.source_name}).`);
  return facts;
}

/** Deterministic explanation, used when no LLM is configured or it fails. */
export function ruleBasedExplanation(c: LossCandidate): TokenLossExplanation {
  const facts = lossFactors(c);
  const headline =
    c.lossUsd !== null
      ? `${c.symbol} is down ${formatUsd(Math.abs(c.lossUsd))}${c.lossPctOfCost !== null ? ` (${formatPct(c.lossPctOfCost)})` : ""}`
      : `${c.symbol} dropped ${formatPct(c.holding?.priceChange24h ?? 0)} in 24h`;

  const holdersUnknown = c.holding?.safetyReasons.includes(HOLDER_DATA_UNKNOWN_REASON) ?? false;
  const reason =
    facts.length > 0
      ? facts.join(" ")
      : holdersUnknown
        ? "The price is below your average entry and no liquidity or honeypot red flag was found (holder data was unavailable), which points to broad market selling rather than a token-specific problem."
        : "The price is below your average entry, but no liquidity, holder or honeypot red flag was found, which points to broad market selling rather than a token-specific problem.";

  return {
    symbol: c.symbol,
    lossUsd: c.lossUsd,
    headline: headline.slice(0, 160),
    reason: reason.slice(0, 2000),
    severity: lossSeverity(c),
  };
}
