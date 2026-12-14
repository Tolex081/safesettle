import type { DisplayCurrency } from "@/lib/fx/currencies";

/**
 * Where a rate came from. "coingecko": CoinGecko's live price of USDC in that currency.
 * "peg": USD, priced 1:1 with USDC, which is redeemable for dollars one for one.
 * "fallback": CoinGecko was unavailable, so a fixed approximate rate was used.
 */
export const RATE_SOURCES = ["coingecko", "peg", "fallback"] as const;
export type RateSource = (typeof RATE_SOURCES)[number];

export interface UsdcRate {
  /** Units of the currency per 1 USDC. */
  perUsdc: number;
  source: RateSource;
}

/** GET /api/fx/rates → the price of 1 USDC in every display currency. */
export interface UsdcRates {
  rates: Record<DisplayCurrency, UsdcRate>;
  /** When CoinGecko last updated the price; null when no live rate was returned. */
  asOf: string | null;
}
