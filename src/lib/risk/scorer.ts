import type { SafetyStatus } from "@/types/wallet";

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
  /** GeckoTerminal honeypot flag: true means sells are likely blocked. */
  isHoneypot?: boolean;
  /** Still trading on a launchpad bonding curve (not yet graduated to a DEX pool). */
  onBondingCurve?: boolean;
}

export interface RiskAssessment {
  status: SafetyStatus;
  /** Human-readable reasons, most severe first. Empty for clean SAFE tokens. */
  reasons: string[];
}

export interface SafetyScorer {
  assess(inputs: RiskInputs): RiskAssessment;
}

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** Deterministic, side-effect-free scorer. The worst triggered rule wins. */
export function assessTokenSafety(
  inputs: RiskInputs,
  thresholds: RiskThresholds = RISK_THRESHOLDS,
): RiskAssessment {
  const risky: string[] = [];
  const caution: string[] = [];

  if (inputs.isHoneypot) {
    risky.push("Flagged as a possible honeypot — selling may be blocked.");
  }

  if (inputs.priceUsd === null) {
    risky.push("No reliable USD price found for this token.");
  }

  if (inputs.onBondingCurve) {
    caution.push("Still on a launchpad bonding curve; liquidity is set by the curve, not a DEX pool.");
  }

  const reserve = inputs.poolReserveUsd;
  if (reserve === null) {
    risky.push("No liquidity pool data — cannot confirm the token is sellable.");
  } else if (reserve < thresholds.minPoolReserveUsdSpendable) {
    risky.push(`Deepest pool holds only ${usd(reserve)} of liquidity.`);
  } else if (reserve < thresholds.minPoolReserveUsdSafe) {
    caution.push(`Pool liquidity of ${usd(reserve)} may cause noticeable slippage.`);
  }

  // Tokenized stocks are minted to custodians and pools, so raw top-10 concentration
  // reflects issuance mechanics rather than rug risk; skip that rule for them.
  const top10 = inputs.top10HolderPct;
  if (!inputs.isTokenizedStock && top10 !== null) {
    if (top10 > thresholds.maxTop10HolderPctSpendable) {
      risky.push(`Top 10 holders control ${top10.toFixed(1)}% of supply.`);
    } else if (top10 > thresholds.maxTop10HolderPctSafe) {
      caution.push(`Top 10 holders control ${top10.toFixed(1)}% of supply.`);
    }
  }

  const impact = inputs.priceImpactPct;
  if (impact !== undefined && impact !== null) {
    if (impact > thresholds.maxPriceImpactPctSpendable) {
      risky.push(`Swap price impact of ${impact.toFixed(2)}% is too high.`);
    } else if (impact > thresholds.maxPriceImpactPctSafe) {
      caution.push(`Swap price impact is ${impact.toFixed(2)}%.`);
    }
  }

  if (risky.length > 0) return { status: "RISKY_ILLIQUID", reasons: [...risky, ...caution] };
  if (caution.length > 0) return { status: "HIGH_SLIPPAGE", reasons: caution };
  return { status: "SAFE", reasons: [] };
}

export const defaultSafetyScorer: SafetyScorer = { assess: (inputs) => assessTokenSafety(inputs) };

export function isCheckoutEligible(status: SafetyStatus): boolean {
  return CHECKOUT_ELIGIBLE_STATUSES.includes(status);
}
