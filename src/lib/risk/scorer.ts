import type { SafetyStatus } from "@/types/wallet";
import type { TokenTrust } from "./token-class";

/**
 * Spendability & Safety scoring.
 *
 * SAFE            deep liquidity, distributed holders — fine to spend at checkout.
 * HIGH_SLIPPAGE   spendable, but the payer should confirm a worse effective price.
 * RISKY_ILLIQUID  blocked at checkout: thin/unknown liquidity or extreme concentration.
 */

export const RISK_THRESHOLDS = {
  /** Deepest-pool USD reserve at/above which liquidity is considered healthy. */
  minPoolReserveUsdSafe: 100_000,
  /** Below this, a swap is likely to fail or be badly priced. */
  minPoolReserveUsdSpendable: 10_000,
  /** Top-10 holder share (percent) above which the token is a caution. */
  maxTop10HolderPctSafe: 50,
  /** Top-10 holder share (percent) above which the token is treated as unsafe. */
  maxTop10HolderPctSpendable: 85,
  /** Quote price impact (percent) at/below which the swap is clean. */
  maxPriceImpactPctSafe: 1,
  /** Quote price impact (percent) above which we refuse the route. */
  maxPriceImpactPctSpendable: 5,
  /** Price spread across liquid pools (percent of the median) at/below which pools agree. */
  maxPoolPriceSpreadPctSafe: 2,
  /** Above this spread a pool is stale, drained or manipulated: refuse the token. */
  maxPoolPriceSpreadPctSpendable: 10,
  /**
   * Pool spread at/below which a CoinGecko-listed, GeckoTerminal-verified token is not
   * cautioned. Actively traded tokens have many pools, and a few lag the market by a few
   * percent between trades.
   */
  maxPoolPriceSpreadPctSafeListed: 5,
} as const;

export type RiskThresholds = { readonly [K in keyof typeof RISK_THRESHOLDS]: number };

/** Statuses a payer may use at checkout. HIGH_SLIPPAGE requires explicit confirmation. */
export const CHECKOUT_ELIGIBLE_STATUSES: readonly SafetyStatus[] = ["SAFE", "HIGH_SLIPPAGE"];

export const SAFETY_STATUS_RANK: Readonly<Record<SafetyStatus, number>> = {
  SAFE: 0,
  HIGH_SLIPPAGE: 1,
  RISKY_ILLIQUID: 2,
};

export interface RiskInputs {
  priceUsd: number | null;
  poolReserveUsd: number | null;
  top10HolderPct: number | null;
  isTokenizedStock: boolean;
  /** From a live Jupiter quote, in percent. Omit when scoring a wallet without a quote. */
  priceImpactPct?: number | null;
  /**
   * Price spread across the token's liquid GeckoTerminal pools, in percent of the median
   * price (lib/risk/liquidity). Omit when pools were not checked; null when fewer than two
   * liquid pools price the token, which is common and not a fault.
   */
  poolPriceSpreadPct?: number | null;
  /** GeckoTerminal honeypot flag: true means sells are likely blocked. */
  isHoneypot?: boolean;
  /** Still trading on a launchpad bonding curve (not yet graduated to a DEX pool). */
  onBondingCurve?: boolean;
  /**
   * Set false where holder data is deliberately not fetched (the checkout picker, which
   * re-scores on the live quote). Otherwise an unknown top-10 share adds a caveat.
   */
  expectHolderData?: boolean;
  /**
   * How established the token is (lib/risk/token-class). Omitted means "unknown": every rule
   * applies.
   *  - verified: an official mint (SOL, USDC, USDT, wrapped BTC/ETH, staked SOL, major
   *    project tokens). Holder concentration is skipped, because its top holders are pools,
   *    bridges and exchanges; pool spread only cautions above the blocking threshold.
   *    Liquidity, price and price impact still apply.
   *  - listed: CoinGecko-listed and GeckoTerminal-verified. Holder concentration above 85%
   *    cautions instead of blocking, 50-85% is disclosed without changing the rating, and
   *    pool spread cautions above 5%.
   */
  trust?: TokenTrust;
  /** The official token whose ticker this one copies (never set for a verified mint). */
  impersonates?: { symbol: string; mint: string } | null;
  /** Issuer can still mint new supply. Checked for unknown tokens only. */
  mintAuthorityActive?: boolean | null;
  /** Issuer can freeze holders' token accounts. Checked for unknown tokens only. */
  freezeAuthorityActive?: boolean | null;
}

export interface RiskAssessment {
  status: SafetyStatus;
  /**
   * Human-readable reasons, most severe first, then caveats about data that could not be
   * checked. Empty only when every check ran and passed.
   */
  reasons: string[];
}

/** Caveat shown when holder concentration could not be checked. */
export const HOLDER_DATA_UNKNOWN_REASON = "Holder concentration unknown; not part of this rating.";

/** NaN, ±Infinity and undefined all mean "unknown"; never let them pass a comparison as safe. */
const known = (n: number | null | undefined): number | null =>
  typeof n === "number" && Number.isFinite(n) ? n : null;

export interface SafetyScorer {
  assess(inputs: RiskInputs): RiskAssessment;
}

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const shortMint = (mint: string) => `${mint.slice(0, 4)}…${mint.slice(-4)}`;

/** Deterministic, side-effect-free scorer. The worst triggered rule wins. */
export function assessTokenSafety(
  inputs: RiskInputs,
  thresholds: RiskThresholds = RISK_THRESHOLDS,
): RiskAssessment {
  const risky: string[] = [];
  const caution: string[] = [];
  const caveats: string[] = [];

  if (inputs.isHoneypot) {
    risky.push("Flagged as a possible honeypot — selling may be blocked.");
  }

  const price = known(inputs.priceUsd);
  if (price === null || price <= 0) {
    risky.push("No reliable USD price found for this token.");
  }

  if (inputs.onBondingCurve) {
    caution.push("Still on a launchpad bonding curve; liquidity is set by the curve, not a DEX pool.");
  }

  const reserve = known(inputs.poolReserveUsd);
  if (reserve === null) {
    risky.push("No liquidity pool data — cannot confirm the token is sellable.");
  } else if (reserve < thresholds.minPoolReserveUsdSpendable) {
    risky.push(`Deepest pool holds only ${usd(reserve)} of liquidity.`);
  } else if (reserve < thresholds.minPoolReserveUsdSafe) {
    caution.push(`Pool liquidity of ${usd(reserve)} may cause noticeable slippage.`);
  }

  const trust: TokenTrust = inputs.trust ?? "unknown";

  if (inputs.impersonates && trust !== "verified") {
    caution.push(
      `Uses the ticker ${inputs.impersonates.symbol} but is not the official ${inputs.impersonates.symbol} contract (${shortMint(inputs.impersonates.mint)}). Check you hold the real token.`,
    );
  }

  if (trust === "unknown") {
    if (inputs.freezeAuthorityActive === true) {
      caution.push("Its issuer can freeze holders' tokens (freeze authority is active).");
    }
    if (inputs.mintAuthorityActive === true) {
      caution.push("Its issuer can still mint new supply (mint authority is active).");
    }
  }

  // Tokenized stocks are minted to custodians and pools, and an official mint's top holders
  // are pools, bridges and exchanges: raw top-10 concentration reflects how the token is
  // issued and traded rather than rug risk, so the rule is skipped for both.
  const top10 = known(inputs.top10HolderPct);
  if (!inputs.isTokenizedStock && trust !== "verified") {
    if (top10 === null) {
      // Unknown is disclosed, not silently passed: the rating rests on liquidity alone.
      if (inputs.expectHolderData !== false) caveats.push(HOLDER_DATA_UNKNOWN_REASON);
    } else if (trust === "listed") {
      if (top10 > thresholds.maxTop10HolderPctSpendable) {
        caution.push(`Top 10 holders control ${top10.toFixed(1)}% of supply.`);
      } else if (top10 > thresholds.maxTop10HolderPctSafe) {
        caveats.push(
          `Top 10 holders control ${top10.toFixed(1)}% of supply; for a listed token these are often exchanges, pools and treasuries.`,
        );
      }
    } else if (top10 > thresholds.maxTop10HolderPctSpendable) {
      risky.push(`Top 10 holders control ${top10.toFixed(1)}% of supply.`);
    } else if (top10 > thresholds.maxTop10HolderPctSafe) {
      caution.push(`Top 10 holders control ${top10.toFixed(1)}% of supply.`);
    }
  }

  const spread = known(inputs.poolPriceSpreadPct);
  if (spread !== null) {
    if (trust === "verified") {
      // An official asset trades in hundreds of pools and some always lag; only a wide gap
      // is worth a caution, and the live quote's price impact still guards the swap.
      if (spread > thresholds.maxPoolPriceSpreadPctSpendable) {
        caution.push(`Its price differs by ${spread.toFixed(1)}% between liquidity pools.`);
      }
    } else if (spread > thresholds.maxPoolPriceSpreadPctSpendable) {
      risky.push(`Its price differs by ${spread.toFixed(1)}% between liquidity pools; one may be drained or manipulated.`);
    } else if (
      spread > (trust === "listed" ? thresholds.maxPoolPriceSpreadPctSafeListed : thresholds.maxPoolPriceSpreadPctSafe)
    ) {
      caution.push(`Its price differs by ${spread.toFixed(1)}% between liquidity pools.`);
    }
  }

  if (inputs.priceImpactPct !== undefined) {
    const impact = known(inputs.priceImpactPct);
    if (impact === null) {
      // A quote was supplied but its impact is unreadable: never treat that as clean.
      caution.push("Swap price impact could not be read from the quote.");
    } else if (impact > thresholds.maxPriceImpactPctSpendable) {
      risky.push(`Swap price impact of ${impact.toFixed(2)}% is too high.`);
    } else if (impact > thresholds.maxPriceImpactPctSafe) {
      caution.push(`Swap price impact is ${impact.toFixed(2)}%.`);
    }
  }

  if (risky.length > 0) return { status: "RISKY_ILLIQUID", reasons: [...risky, ...caution, ...caveats] };
  if (caution.length > 0) return { status: "HIGH_SLIPPAGE", reasons: [...caution, ...caveats] };
  return { status: "SAFE", reasons: caveats };
}

export const defaultSafetyScorer: SafetyScorer = { assess: (inputs) => assessTokenSafety(inputs) };

export function isCheckoutEligible(status: SafetyStatus): boolean {
  return CHECKOUT_ELIGIBLE_STATUSES.includes(status);
}
