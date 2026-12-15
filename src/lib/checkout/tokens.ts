import { verifiedToken } from "@/lib/risk/token-class";
import { getUsdcMint } from "@/lib/solana/connection";
import { WSOL_MINT } from "@/lib/solana/constants";

export const WSOL_ADDRESS = WSOL_MINT.toBase58();
export const USDT_MAINNET_ADDRESS = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";

/**
 * SOL kept back from the spendable balance for network fees, priority fees and the
 * rent of any temporary wSOL / merchant token account the transaction opens.
 */
export const SOL_FEE_RESERVE_LAMPORTS = 10_000_000n; // 0.01 SOL

/**
 * Deepest markets on Solana. Scored on price impact alone, so checkout works even
 * when CoinGecko market data is unavailable.
 */
export const BASE_ASSET_MINTS: ReadonlySet<string> = new Set([WSOL_ADDRESS, USDT_MAINNET_ADDRESS]);

export function isUsdcMint(mint: string): boolean {
  return mint === getUsdcMint().toBase58();
}

/** Labels for when no market data is available: SOL, USDC and the other official mints. */
export function knownTokenLabel(mint: string): { symbol: string; name: string } | null {
  if (mint === WSOL_ADDRESS) return { symbol: "SOL", name: "Solana" };
  if (isUsdcMint(mint)) return { symbol: "USDC", name: "USD Coin" };
  const verified = verifiedToken(mint);
  return verified ? { symbol: verified.symbol, name: verified.name } : null;
}
