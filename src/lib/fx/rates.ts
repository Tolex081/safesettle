import "server-only";
import { z } from "zod";
import { coingeckoGet } from "@/lib/coingecko/client";
import type { UsdcRate, UsdcRates } from "@/types/fx";
import { CURRENCY_INFO, DISPLAY_CURRENCIES, type DisplayCurrency } from "./currencies";

/** Rates move slowly next to a payment: five minutes of caching keeps calls rare. */
const RATES_TTL_SECONDS = 300;

const simplePriceSchema = z.object({
  "usd-coin": z.record(z.string(), z.number()).optional(),
});

/**
 * The price of 1 USDC in every display currency, from CoinGecko's /simple/price. Never
 * throws: a currency CoinGecko does not return, or a failed call, gets its fallback rate.
 */
export async function getUsdcRates(): Promise<UsdcRates> {
  const live = await coingeckoGet("/simple/price", simplePriceSchema, {
    searchParams: {
      ids: "usd-coin",
      vs_currencies: DISPLAY_CURRENCIES.map((c) => c.toLowerCase()).join(","),
      include_last_updated_at: "true",
    },
    revalidateSeconds: RATES_TTL_SECONDS,
    timeoutMs: 5_000,
  })
    .then((body) => body["usd-coin"] ?? null)
    .catch((error: unknown) => {
      console.warn("[fx] CoinGecko rates unavailable, using fallback rates", error instanceof Error ? error.message : error);
      return null;
    });

  const rates = Object.fromEntries(
    DISPLAY_CURRENCIES.map((currency): [DisplayCurrency, UsdcRate] => {
      if (currency === "USD") return [currency, { perUsdc: 1, source: "peg" }];
      const value = live?.[currency.toLowerCase()];
      return typeof value === "number" && Number.isFinite(value) && value > 0
        ? [currency, { perUsdc: value, source: "coingecko" }]
        : [currency, { perUsdc: CURRENCY_INFO[currency].fallbackPerUsdc, source: "fallback" }];
    }),
  ) as Record<DisplayCurrency, UsdcRate>;

  const updated = live?.last_updated_at;
  return { rates, asOf: typeof updated === "number" ? new Date(updated * 1000).toISOString() : null };
}
