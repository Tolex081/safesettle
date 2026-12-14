import { z } from "zod";
import { numericStringSchema } from "@/lib/coingecko/schemas";

/**
 * Pool-level liquidity for one token, from GeckoTerminal pool resources (served by the
 * CoinGecko onchain API, or the public GeckoTerminal API as a fallback). Pure: parsing and
 * summarising only, so it can be tested against fixtures and shared by the checkout scorer
 * and the MCP audit tool.
 */

/** Below this USD reserve a pool is too thin to price a payment (the checkout floor). */
export const LIQUIDITY_FLOOR_USD = 10_000;

export const LIQUIDITY_SOURCES = ["coingecko", "geckoterminal"] as const;
export type LiquiditySource = (typeof LIQUIDITY_SOURCES)[number];

/** A GeckoTerminal pool resource (JSON:API), kept loose: only these fields are read. */
export const geckoPoolResourceSchema = z.looseObject({
  id: z.string(),
  type: z.string(),
  attributes: z.looseObject({
    address: z.string().optional(),
    name: z.string().nullish(),
    base_token_price_usd: numericStringSchema.optional(),
    quote_token_price_usd: numericStringSchema.optional(),
    reserve_in_usd: numericStringSchema.optional(),
  }),
  relationships: z
    .looseObject({
      base_token: z.looseObject({ data: z.looseObject({ id: z.string() }).nullish() }).optional(),
      quote_token: z.looseObject({ data: z.looseObject({ id: z.string() }).nullish() }).optional(),
      dex: z.looseObject({ data: z.looseObject({ id: z.string() }).nullish() }).optional(),
    })
    .optional(),
});
export type GeckoPoolResource = z.infer<typeof geckoPoolResourceSchema>;

export interface LiquidityPool {
  address: string;
  name: string;
  /** GeckoTerminal dex id ("raydium", "orca", "meteora", …); null when not given. */
  dex: string | null;
  reserveUsd: number | null;
  /** This token's USD price in this pool; null when the pool does not price it. */
  tokenPriceUsd: number | null;
}

export interface LiquidityProfile {
  source: LiquiditySource;
  poolCount: number;
  /** Pools at or above the floor. */
  liquidPoolCount: number;
  deepest: LiquidityPool | null;
  totalReserveUsd: number;
  /**
   * Spread of this token's price across the liquid pools, in percent of the median:
   * (max − min) / median × 100. Null with fewer than two liquid pools that price it. A wide
   * spread means one pool is stale, being drained or manipulated, and a quote routed
   * through it is not the market price.
   */
  priceSpreadPct: number | null;
  floorUsd: number;
  meetsFloor: boolean;
}

/** "solana_<address>" → "<address>" (GeckoTerminal ids are network-prefixed). */
function idAddress(id: string | undefined | null): string | null {
  if (!id) return null;
  const i = id.indexOf("_");
  return i >= 0 ? id.slice(i + 1) : id;
}

const finitePositive = (n: number | null | undefined): number | null =>
  typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;

/** One pool resource as seen from `mint`; null if it is not a pool or does not contain the mint. */
export function parsePoolForToken(raw: unknown, mint: string): LiquidityPool | null {
  const parsed = geckoPoolResourceSchema.safeParse(raw);
  if (!parsed.success || parsed.data.type !== "pool") return null;
  const { attributes: a, relationships: r } = parsed.data;
  const base = idAddress(r?.base_token?.data?.id);
  const quote = idAddress(r?.quote_token?.data?.id);
  let tokenPriceUsd: number | null;
  if (base === mint) tokenPriceUsd = finitePositive(a.base_token_price_usd);
  else if (quote === mint) tokenPriceUsd = finitePositive(a.quote_token_price_usd);
  else if (base === null && quote === null) tokenPriceUsd = null; // no relationships given
  else return null; // a pool of two other tokens
  return {
    address: a.address ?? idAddress(parsed.data.id) ?? parsed.data.id,
    name: (a.name ?? "").trim() || "Unnamed pool",
    dex: r?.dex?.data?.id ?? null,
    reserveUsd: typeof a.reserve_in_usd === "number" && Number.isFinite(a.reserve_in_usd) ? Math.max(0, a.reserve_in_usd) : null,
    tokenPriceUsd,
  };
}

function median(sorted: readonly number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Summarises a token's pools: the deepest one, how many clear the floor, and the price spread. */
export function summarizeLiquidity(
  pools: readonly LiquidityPool[],
  source: LiquiditySource,
  floorUsd: number = LIQUIDITY_FLOOR_USD,
): LiquidityProfile {
  const unique = [...new Map(pools.map((p) => [p.address, p])).values()];
  const byDepth = unique.toSorted((a, b) => (b.reserveUsd ?? -1) - (a.reserveUsd ?? -1));
  const deepest = byDepth[0] ?? null;
  const liquid = byDepth.filter((p) => (p.reserveUsd ?? 0) >= floorUsd);
  const prices = liquid
    .map((p) => p.tokenPriceUsd)
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b);
  const priceSpreadPct = prices.length >= 2 ? ((prices.at(-1)! - prices[0]!) / median(prices)) * 100 : null;
  return {
    source,
    poolCount: unique.length,
    liquidPoolCount: liquid.length,
    deepest,
    totalReserveUsd: unique.reduce((sum, p) => sum + (p.reserveUsd ?? 0), 0),
    priceSpreadPct,
    floorUsd,
    meetsFloor: (deepest?.reserveUsd ?? 0) >= floorUsd,
  };
}

/** What the payer (and an agent) is shown about the liquidity check. */
export const LiquidityCheckSchema = z.object({
  source: z.enum(LIQUIDITY_SOURCES),
  poolCount: z.number().int().nonnegative(),
  liquidPoolCount: z.number().int().nonnegative(),
  deepestPool: z
    .object({ address: z.string(), name: z.string(), dex: z.string().nullable(), reserveUsd: z.number().nullable() })
    .nullable(),
  totalReserveUsd: z.number().nonnegative(),
  priceSpreadPct: z.number().nonnegative().nullable(),
  floorUsd: z.number().nonnegative(),
  meetsFloor: z.boolean(),
});
export type LiquidityCheck = z.infer<typeof LiquidityCheckSchema>;

export function toLiquidityCheck(profile: LiquidityProfile): LiquidityCheck {
  const d = profile.deepest;
  return {
    source: profile.source,
    poolCount: profile.poolCount,
    liquidPoolCount: profile.liquidPoolCount,
    deepestPool: d ? { address: d.address, name: d.name, dex: d.dex, reserveUsd: d.reserveUsd } : null,
    totalReserveUsd: profile.totalReserveUsd,
    priceSpreadPct: profile.priceSpreadPct,
    floorUsd: profile.floorUsd,
    meetsFloor: profile.meetsFloor,
  };
}

/** Parses a list of pool resources for `mint` and summarises them. */
export function liquidityFromPoolResources(
  resources: readonly unknown[],
  mint: string,
  source: LiquiditySource,
  floorUsd: number = LIQUIDITY_FLOOR_USD,
): LiquidityProfile {
  const pools = resources.map((r) => parsePoolForToken(r, mint)).filter((p): p is LiquidityPool => p !== null);
  return summarizeLiquidity(pools, source, floorUsd);
}
