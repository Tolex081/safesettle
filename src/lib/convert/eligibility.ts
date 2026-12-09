import { isUsdcMint } from "@/lib/checkout/tokens";
import type { TokenHolding } from "@/types/wallet";

export type ConvertReason = "risky" | "slippage" | "loss";

/**
 * Why a holding is offered the "Convert to Safe USDC" exit, or null when it is not: tokens
 * rated risky or high slippage, and tokens the wallet holds at an unrealized loss. Whether a
 * swap route exists is only known from a live quote, on the convert page.
 */
export function convertReason(h: TokenHolding): ConvertReason | null {
  if (h.balanceRaw === "0" || isUsdcMint(h.mint)) return null;
  if (h.safetyStatus === "RISKY_ILLIQUID") return "risky";
  if (h.safetyStatus === "HIGH_SLIPPAGE") return "slippage";
  if (h.pnl?.unrealizedUsd !== null && h.pnl?.unrealizedUsd !== undefined && h.pnl.unrealizedUsd < 0) return "loss";
  return null;
}

/** The convert page, prefilled with the token and the wallet that was audited. */
export function convertHref(mint: string, auditedWallet?: string | null): string {
  const params = new URLSearchParams({ mint });
  if (auditedWallet) params.set("wallet", auditedWallet);
  return `/convert?${params.toString()}`;
}
