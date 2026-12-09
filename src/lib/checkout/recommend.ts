import type { CheckoutToken } from "@/types/checkout";
import { BASE_ASSET_MINTS } from "./tokens";

/**
 * Headroom a swap needs over the invoice amount: slippage up to 2%, price impact and
 * fees. A token worth less than this is unlikely to cover the invoice.
 */
const SWAP_HEADROOM = 1.05;

export interface PayTokenRecommendation {
  mint: string;
  symbol: string;
  /** One sentence the payer reads: why this token was picked. */
  reason: string;
}

type Tier = 0 | 1 | 2;

/** 0: USDC (no swap), 1: base asset with the deepest markets, 2: other token that passed the checks. */
function tierOf(t: CheckoutToken): Tier | null {
  if (t.isUsdc) return 0;
  if (t.safetyStatus !== "SAFE") return null;
  return BASE_ASSET_MINTS.has(t.mint) ? 1 : 2;
}

function covers(t: CheckoutToken, amountUsdc: number): boolean {
  if (t.isUsdc) return t.balanceUi >= amountUsdc;
  return t.valueUsd !== null && t.valueUsd >= amountUsdc * SWAP_HEADROOM;
}

function reasonFor(t: CheckoutToken, tier: Tier): string {
  if (tier === 0) return "You hold enough USDC, so no swap is needed: no slippage and the lowest fee.";
  if (tier === 1) {
    return `${t.symbol} has the deepest markets on Solana, passes every safety check and covers this invoice with room to spare.`;
  }
  return `${t.symbol} passes every safety check on CoinGecko data and covers this invoice with room to spare.`;
}

/**
 * The token a careful payer would spend: USDC first, then a deep-market base asset, then
 * any other token that passed the safety checks, as long as its balance covers the
 * invoice. Within a tier the largest position wins, since a smaller share of it is
 * sold. Tokens with slippage or liquidity warnings, or no market data, are never
 * recommended: the payer can still pick them by hand. Returns null when nothing qualifies.
 */
export function recommendPayToken(
  tokens: readonly CheckoutToken[],
  amountUsdc: string,
): PayTokenRecommendation | null {
  const amount = Number(amountUsdc);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  let best: { token: CheckoutToken; tier: Tier } | null = null;
  for (const token of tokens) {
    const tier = tierOf(token);
    if (tier === null || !covers(token, amount)) continue;
    if (
      !best ||
      tier < best.tier ||
      (tier === best.tier && (token.valueUsd ?? token.balanceUi) > (best.token.valueUsd ?? best.token.balanceUi))
    ) {
      best = { token, tier };
    }
  }
  return best ? { mint: best.token.mint, symbol: best.token.symbol, reason: reasonFor(best.token, best.tier) } : null;
}
