import { formatPct, formatUsdShort } from "@/lib/format";
import { RISK_THRESHOLDS } from "@/lib/risk/scorer";
import { usMarketSession, type UsMarketSession } from "@/lib/tokenized-stock";
import type { CheckoutToken } from "@/types/checkout";

/**
 * Headroom a swap needs over the invoice amount: slippage up to 2%, price impact and
 * fees. A token worth less than this is unlikely to cover the invoice.
 */
const SWAP_HEADROOM = 1.05;

/** A 24h rise at or above this marks a "steep winner" the payer may prefer to keep. */
export const STEEP_WINNER_PCT = 15;

export interface PayTokenRecommendation {
  mint: string;
  symbol: string;
  /** Short badge: why this token, then its safety tier, e.g. "Lowest slippage · Safe". */
  badge: string;
  /** One or two sentences the payer reads. */
  reason: string;
  /** SAFE picks are preselected; a HIGH_SLIPPAGE fallback only ever is by the payer's click. */
  status: "SAFE" | "HIGH_SLIPPAGE";
  autoSelect: boolean;
  /** Rough price impact from pool depth, in percent; 0 for USDC, null without pool data. */
  estImpactPct: number | null;
}

interface Candidate {
  token: CheckoutToken;
  estImpactPct: number | null;
  clean: boolean;
  steepWinner: boolean;
  offHoursStock: boolean;
}

function covers(t: CheckoutToken, amountUsdc: number): boolean {
  if (t.isUsdc) return t.balanceUi >= amountUsdc;
  return t.valueUsd !== null && t.valueUsd >= amountUsdc * SWAP_HEADROOM;
}

/**
 * Price impact estimated from the deepest pool alone: selling X dollars into a pool of R
 * (both sides) moves its price by about 2X / R. Jupiter usually splits across pools and
 * does better, so this over-estimates; the live quote shows the real figure.
 */
function estimateImpactPct(t: CheckoutToken, amountUsdc: number): number | null {
  if (t.isUsdc) return 0;
  if (t.poolReserveUsd === null || t.poolReserveUsd <= 0) return null;
  return Math.min(100, ((2 * amountUsdc) / t.poolReserveUsd) * 100);
}

function candidate(t: CheckoutToken, amountUsdc: number, session: UsMarketSession): Candidate {
  const estImpactPct = estimateImpactPct(t, amountUsdc);
  return {
    token: t,
    estImpactPct,
    clean: estImpactPct !== null && estImpactPct <= RISK_THRESHOLDS.maxPriceImpactPctSafe,
    steepWinner: t.priceChange24h !== null && t.priceChange24h >= STEEP_WINNER_PCT,
    offHoursStock: t.isTokenizedStock && session === "closed",
  };
}

/**
 * Lower sorts first: USDC (no swap), then a clean swap (estimated impact within the Safe
 * limit), then fewer reasons to hold back (a steep 24h winner; a tokenized stock while US
 * markets are closed and its pools are thinner), then the lowest estimated impact, then the
 * largest position.
 */
function compare(a: Candidate, b: Candidate): number {
  const usdc = Number(b.token.isUsdc) - Number(a.token.isUsdc);
  if (usdc) return usdc;
  const clean = Number(b.clean) - Number(a.clean);
  if (clean) return clean;
  const penalties = (c: Candidate) => Number(c.steepWinner) + Number(c.offHoursStock);
  const held = penalties(a) - penalties(b);
  if (held) return held;
  const impact = (a.estImpactPct ?? Infinity) - (b.estImpactPct ?? Infinity);
  if (impact) return impact;
  return (b.token.valueUsd ?? 0) - (a.token.valueUsd ?? 0);
}

const TIER = { SAFE: "Safe", HIGH_SLIPPAGE: "High slippage" } as const;

function describe(best: Candidate, pool: readonly Candidate[], status: "SAFE" | "HIGH_SLIPPAGE"): Pick<PayTokenRecommendation, "badge" | "reason"> {
  const t = best.token;
  if (t.isUsdc) {
    return {
      badge: `No swap · ${TIER[status]}`,
      reason: "You hold enough USDC, so it is sent as is: no slippage, no price impact and the lowest fee.",
    };
  }

  const lowest = pool.every((c) => c === best || (c.estImpactPct ?? Infinity) >= (best.estImpactPct ?? Infinity));
  const deepest = pool.every((c) => c === best || (c.token.poolReserveUsd ?? 0) <= (t.poolReserveUsd ?? 0));
  const why =
    status === "HIGH_SLIPPAGE" || best.steepWinner
      ? "Best available"
      : lowest
        ? "Lowest slippage"
        : deepest
          ? "Deepest liquidity"
          : "Steady price";

  const depth =
    t.poolReserveUsd !== null
      ? `Its deepest pool holds ${formatUsdShort(t.poolReserveUsd)}, so this payment should move the price by ${
          (best.estImpactPct ?? 0) < 0.01 ? "less than 0.01%" : `about ${formatPct(best.estImpactPct ?? 0, 2).replace("+", "")} or less`
        }.`
      : "";
  const kept = pool
    .filter((c) => c !== best && c.steepWinner && compare(best, c) < 0)
    .map((c) => `${c.token.symbol} (${formatPct(c.token.priceChange24h, 0)} today)`);
  const keptNote = kept.length > 0 ? ` It leaves ${kept.join(" and ")} unsold.` : "";
  const lead =
    status === "SAFE"
      ? `${t.symbol} passes every CoinGecko safety check and covers this invoice.`
      : `Nothing you hold is rated Safe and covers this invoice. ${t.symbol} is the cleanest option left; you confirm its slippage before paying.`;

  return { badge: `${why} · ${TIER[status]}`, reason: `${lead} ${depth}${keptNote}`.trim() };
}

/**
 * Smart Pay: the token a careful payer would spend. Only tokens whose balance covers the
 * invoice count. Safe tokens (and USDC) are ranked and the best is preselected; when none
 * qualifies, the best High-slippage token is suggested but never preselected. Risky,
 * illiquid and unscored tokens are never recommended. Returns null when nothing qualifies.
 */
export function recommendPayToken(
  tokens: readonly CheckoutToken[],
  amountUsdc: string,
  now: Date = new Date(),
): PayTokenRecommendation | null {
  const amount = Number(amountUsdc);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const session = usMarketSession(now);

  for (const status of ["SAFE", "HIGH_SLIPPAGE"] as const) {
    const pool = tokens
      .filter((t) => (t.isUsdc || t.safetyStatus === status) && covers(t, amount))
      .map((t) => candidate(t, amount, session))
      .sort(compare);
    const best = pool[0];
    if (!best) continue;
    return {
      mint: best.token.mint,
      symbol: best.token.symbol,
      status,
      autoSelect: status === "SAFE",
      estImpactPct: best.estImpactPct,
      ...describe(best, pool, status),
    };
  }
  return null;
}
