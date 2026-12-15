import { describe, expect, it } from "vitest";
import {
  LIQUIDITY_FLOOR_USD,
  liquidityFromPoolResources,
  parsePoolForToken,
  summarizeLiquidity,
  toLiquidityCheck,
  type LiquidityPool,
} from "@/lib/risk/liquidity";

const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"; // BONK
const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** A GeckoTerminal pool resource, shaped as /networks/solana/tokens/{mint}/pools returns it. */
function pool(opts: {
  address: string;
  base: string;
  quote: string;
  basePrice?: string | null;
  quotePrice?: string | null;
  reserve?: string | null;
  dex?: string;
  name?: string;
}) {
  return {
    id: `solana_${opts.address}`,
    type: "pool",
    attributes: {
      address: opts.address,
      name: opts.name ?? "BONK / SOL",
      base_token_price_usd: opts.basePrice ?? null,
      quote_token_price_usd: opts.quotePrice ?? null,
      reserve_in_usd: opts.reserve ?? null,
    },
    relationships: {
      base_token: { data: { id: `solana_${opts.base}`, type: "token" } },
      quote_token: { data: { id: `solana_${opts.quote}`, type: "token" } },
      dex: { data: { id: opts.dex ?? "raydium", type: "dex" } },
    },
  };
}

describe("parsePoolForToken", () => {
  it("reads the token's price from the base side", () => {
    const parsed = parsePoolForToken(pool({ address: "P1", base: MINT, quote: SOL, basePrice: "0.0000201", reserve: "2500000.5" }), MINT);
    expect(parsed).toEqual({ address: "P1", name: "BONK / SOL", dex: "raydium", reserveUsd: 2500000.5, tokenPriceUsd: 0.0000201 });
  });

  it("reads the token's price from the quote side", () => {
    const parsed = parsePoolForToken(pool({ address: "P2", base: SOL, quote: MINT, basePrice: "140", quotePrice: "0.00002", reserve: "50000" }), MINT);
    expect(parsed?.tokenPriceUsd).toBe(0.00002);
  });

  it("drops a pool between two other tokens", () => {
    expect(parsePoolForToken(pool({ address: "P3", base: SOL, quote: USDC, basePrice: "140", reserve: "9e7" }), MINT)).toBeNull();
  });

  it("drops resources that are not pools or are malformed", () => {
    expect(parsePoolForToken({ id: "x", type: "token", attributes: {} }, MINT)).toBeNull();
    expect(parsePoolForToken(null, MINT)).toBeNull();
    expect(parsePoolForToken({ type: "pool" }, MINT)).toBeNull();
  });

  it("treats unparseable or zero prices and reserves as unknown, never as a number", () => {
    const parsed = parsePoolForToken(pool({ address: "P4", base: MINT, quote: SOL, basePrice: "abc", reserve: "NaN" }), MINT);
    expect(parsed?.tokenPriceUsd).toBeNull();
    expect(parsed?.reserveUsd).toBeNull();
    const zero = parsePoolForToken(pool({ address: "P5", base: MINT, quote: SOL, basePrice: "0", reserve: "0" }), MINT);
    expect(zero?.tokenPriceUsd).toBeNull();
    expect(zero?.reserveUsd).toBe(0);
  });
});

describe("summarizeLiquidity", () => {
  const p = (address: string, reserveUsd: number | null, tokenPriceUsd: number | null): LiquidityPool => ({
    address,
    name: address,
    dex: "orca",
    reserveUsd,
    tokenPriceUsd,
  });

  it("picks the deepest pool and checks it against the $10,000 floor", () => {
    const profile = summarizeLiquidity([p("a", 4_000, 1), p("b", 25_000, 1), p("c", null, 1)], "coingecko");
    expect(profile.deepest?.address).toBe("b");
    expect(profile.meetsFloor).toBe(true);
    expect(profile.liquidPoolCount).toBe(1);
    expect(profile.totalReserveUsd).toBe(29_000);
    expect(profile.floorUsd).toBe(LIQUIDITY_FLOOR_USD);
  });

  it("fails the floor when only thin pools exist, however many there are", () => {
    const thin = Array.from({ length: 12 }, (_, i) => p(`t${i}`, 9_000, 1));
    const profile = summarizeLiquidity(thin, "geckoterminal");
    expect(profile.meetsFloor).toBe(false);
    expect(profile.totalReserveUsd).toBe(108_000); // the sum is not what a swap can use
    expect(profile.liquidPoolCount).toBe(0);
  });

  it("measures price spread across liquid pools only, as a share of the median", () => {
    const profile = summarizeLiquidity(
      [p("a", 500_000, 1.0), p("b", 200_000, 1.02), p("c", 80_000, 0.99), p("thin", 500, 3.0)],
      "coingecko",
    );
    // liquid prices: 0.99, 1.00, 1.02 → (1.02 − 0.99) / 1.00 = 3%
    expect(profile.priceSpreadPct).toBeCloseTo(3, 6);
  });

  it("has no spread with fewer than two liquid pools", () => {
    expect(summarizeLiquidity([p("a", 500_000, 1)], "coingecko").priceSpreadPct).toBeNull();
    expect(summarizeLiquidity([], "coingecko")).toMatchObject({ poolCount: 0, deepest: null, meetsFloor: false, priceSpreadPct: null });
  });

  it("counts a pool listed twice once", () => {
    expect(summarizeLiquidity([p("a", 50_000, 1), p("a", 50_000, 1)], "coingecko").poolCount).toBe(1);
  });
});

describe("liquidityFromPoolResources → toLiquidityCheck", () => {
  it("parses a pool list end to end into what the payer sees", () => {
    const check = toLiquidityCheck(
      liquidityFromPoolResources(
        [
          pool({ address: "deep", base: MINT, quote: SOL, basePrice: "0.0000200", reserve: "3000000", name: "BONK / SOL" }),
          pool({ address: "mid", base: MINT, quote: USDC, basePrice: "0.0000202", reserve: "120000", dex: "orca", name: "BONK / USDC" }),
          pool({ address: "other", base: SOL, quote: USDC, basePrice: "140", reserve: "9e7" }),
        ],
        MINT,
        "coingecko",
      ),
    );
    expect(check).toMatchObject({
      source: "coingecko",
      poolCount: 2,
      liquidPoolCount: 2,
      deepestPool: { address: "deep", name: "BONK / SOL", dex: "raydium", reserveUsd: 3_000_000 },
      meetsFloor: true,
    });
    expect(check.priceSpreadPct).toBeCloseTo(0.995, 2);
  });
});
