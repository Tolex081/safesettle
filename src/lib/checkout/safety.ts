import "server-only";
import { isTokenizedStockToken, top10HolderPctOf } from "@/lib/audit/holdings";
import { getTokenInfo, getTokensMarketData } from "@/lib/coingecko/endpoints";
import { getTokenLiquidity } from "@/lib/coingecko/geckoterminal";
import { MissingEnvError } from "@/lib/env/server";
import { toLiquidityCheck, type LiquidityCheck } from "@/lib/risk/liquidity";
import { assessTokenSafety, RISK_THRESHOLDS, type RiskAssessment } from "@/lib/risk/scorer";
import { classifyToken, profileRiskInputs } from "@/lib/risk/token-class";
import { BASE_ASSET_MINTS } from "./tokens";

export type CheckoutSafetySource = "market-data" | "base-asset" | "quote-only";

/** The CoinGecko figures a score rested on, kept for the payment receipt. Null when unknown. */
export interface MarketFacts {
  priceUsd: number | null;
  poolReserveUsd: number | null;
  top10HolderPct: number | null;
  isTokenizedStock: boolean;
}

export const NO_MARKET_FACTS: MarketFacts = {
  priceUsd: null,
  poolReserveUsd: null,
  top10HolderPct: null,
  isTokenizedStock: false,
};

export interface CheckoutSafety extends RiskAssessment {
  /** What the score is based on — shown to the payer so "SAFE" is never overstated. */
  source: CheckoutSafetySource;
  facts: MarketFacts;
  /** The GeckoTerminal pool check behind the reserve and spread rules; null when not run or empty. */
  liquidity: LiquidityCheck | null;
}

/** Applies only the price-impact rules of the scorer. */
function impactAssessment(priceImpactPct: number): RiskAssessment {
  if (priceImpactPct > RISK_THRESHOLDS.maxPriceImpactPctSpendable) {
    return { status: "RISKY_ILLIQUID", reasons: [`Swap price impact of ${priceImpactPct.toFixed(2)}% is too high.`] };
  }
  if (priceImpactPct > RISK_THRESHOLDS.maxPriceImpactPctSafe) {
    return { status: "HIGH_SLIPPAGE", reasons: [`Swap price impact is ${priceImpactPct.toFixed(2)}%.`] };
  }
  return { status: "SAFE", reasons: [] };
}

/**
 * Scores the token a payer wants to spend, using the live quote's price impact.
 *
 *  - SOL / USDT: price impact only (deepest markets on Solana).
 *  - Others with CoinGecko data: the full scorer (price, deepest pool reserve against the
 *    $10,000 floor, price spread across pools, top-10 holders, honeypot, bonding curve)
 *    plus price impact. Pool depth and spread come from the token's GeckoTerminal pools,
 *    which also stand in for price and reserve when the token endpoint has no data.
 *  - Others without market or pool data (no key, plan limits, unknown token): price
 *    impact, floored at HIGH_SLIPPAGE so the payer must explicitly accept the unknowns.
 */
export async function assessCheckoutToken(mint: string, priceImpactPct: number | undefined): Promise<CheckoutSafety> {
  if (BASE_ASSET_MINTS.has(mint)) {
    return { ...impactAssessment(priceImpactPct ?? 0), source: "base-asset", facts: NO_MARKET_FACTS, liquidity: null };
  }

  const [marketResult, infoResult, poolsResult] = await Promise.allSettled([
    getTokensMarketData([mint]),
    getTokenInfo(mint),
    getTokenLiquidity(mint),
  ]);
  const market = marketResult.status === "fulfilled" ? marketResult.value.get(mint) : undefined;
  const pools = poolsResult.status === "fulfilled" && poolsResult.value.poolCount > 0 ? poolsResult.value : null;
  if (poolsResult.status === "rejected" && !(poolsResult.reason instanceof MissingEnvError)) {
    console.warn("[checkout] pool lookup failed", poolsResult.reason);
  }

  if (market || pools) {
    const attrs = market?.token.attributes;
    const info = infoResult.status === "fulfilled" ? infoResult.value : undefined;
    const facts: MarketFacts = {
      priceUsd: attrs?.price_usd ?? pools?.deepest?.tokenPriceUsd ?? null,
      // The deepest single pool, not the sum: a swap routes through pools, and many thin
      // pools do not add up to one that can absorb a payment.
      poolReserveUsd:
        pools?.deepest?.reserveUsd ?? market?.topPool?.attributes.reserve_in_usd ?? attrs?.total_reserve_in_usd ?? null,
      top10HolderPct: top10HolderPctOf(info),
      isTokenizedStock: isTokenizedStockToken(attrs?.name ?? info?.name ?? "", info, attrs?.symbol ?? info?.symbol),
    };
    const profile = classifyToken(mint, attrs?.symbol ?? info?.symbol, info);
    const assessment = assessTokenSafety({
      ...facts,
      ...profileRiskInputs(profile),
      onBondingCurve: (attrs?.launchpad_details?.completed ?? info?.launchpad_details?.completed) === false,
      poolPriceSpreadPct: pools ? pools.priceSpreadPct : undefined,
      ...(priceImpactPct !== undefined ? { priceImpactPct } : {}),
    });
    // Missing holder data (lookup failed or no distribution) is disclosed by the scorer.
    return { ...assessment, source: "market-data", facts, liquidity: pools ? toLiquidityCheck(pools) : null };
  }

  if (marketResult.status === "rejected" && !(marketResult.reason instanceof MissingEnvError)) {
    console.warn("[checkout] market data lookup failed", marketResult.reason);
  }
  if (priceImpactPct === undefined) {
    return {
      status: "RISKY_ILLIQUID",
      reasons: ["No liquidity pool data — cannot confirm the token is sellable."],
      source: "quote-only",
      facts: NO_MARKET_FACTS,
      liquidity: null,
    };
  }

  const impact = impactAssessment(priceImpactPct);
  const unknown =
    marketResult.status === "rejected" && marketResult.reason instanceof MissingEnvError
      ? "Liquidity and holder data are unavailable (no CoinGecko key configured); this score uses the live swap quote only."
      : "CoinGecko has no liquidity or holder data for this token; this score uses the live swap quote only.";
  return {
    status: impact.status === "SAFE" ? "HIGH_SLIPPAGE" : impact.status,
    reasons: [...impact.reasons, unknown],
    source: "quote-only",
    facts: NO_MARKET_FACTS,
    liquidity: null,
  };
}
