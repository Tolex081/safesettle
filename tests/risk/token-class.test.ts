import { describe, expect, it } from "vitest";
import { assessTokenSafety, type RiskInputs } from "@/lib/risk/scorer";
import { classifyToken, profileRiskInputs } from "@/lib/risk/token-class";

const WSOL = "So11111111111111111111111111111111111111112";
const WETH_WORMHOLE = "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const BSOL = "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1";
const RANDOM_MINT = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

/** Deep liquidity; only the class-dependent rules vary between cases. */
const deep: RiskInputs = { priceUsd: 1, poolReserveUsd: 5_000_000, top10HolderPct: 20, isTokenizedStock: false };

function score(mint: string, symbol: string, info: Parameters<typeof classifyToken>[2], extra: Partial<RiskInputs> = {}) {
  return assessTokenSafety({ ...deep, ...extra, ...profileRiskInputs(classifyToken(mint, symbol, info)) });
}

describe("official tokens are rated by liquidity, not by who holds them", () => {
  // Figures from CoinGecko onchain token info, December 2026.
  it("wrapped SOL with 59.9% in the top 10 and a 2.9% pool spread is SAFE", () => {
    const r = score(WSOL, "SOL", { mint_authority: "no", freeze_authority: "no" }, { top10HolderPct: 59.9, poolPriceSpreadPct: 2.92 });
    expect(r).toEqual({ status: "SAFE", reasons: [] });
  });

  it("Wormhole ETH with 78.6% in the top 10 and an active mint authority is SAFE", () => {
    const r = score(WETH_WORMHOLE, "WETH", { mint_authority: "yes", freeze_authority: "no" }, { top10HolderPct: 78.6 });
    expect(r.status).toBe("SAFE");
  });

  it("USDT with freeze and mint authorities is SAFE", () => {
    const r = score(USDT, "USDT", { mint_authority: "yes", freeze_authority: "yes" }, { top10HolderPct: 61.3 });
    expect(r.status).toBe("SAFE");
  });

  it("staked SOL with 93.5% in the top 10 is no longer blocked", () => {
    expect(score(BSOL, "bSOL", null, { top10HolderPct: 93.5 }).status).toBe("SAFE");
  });

  it("still applies the liquidity floor and price impact", () => {
    expect(score(WSOL, "SOL", null, { poolReserveUsd: 5_000 }).status).toBe("RISKY_ILLIQUID");
    expect(score(WSOL, "SOL", null, { priceImpactPct: 7 }).status).toBe("RISKY_ILLIQUID");
  });

  it("only cautions on a pool spread above 10%", () => {
    expect(score(WSOL, "SOL", null, { poolPriceSpreadPct: 9 }).status).toBe("SAFE");
    expect(score(WSOL, "SOL", null, { poolPriceSpreadPct: 12 }).status).toBe("HIGH_SLIPPAGE");
  });
});

describe("copycat tokens", () => {
  it("a token calling itself USDC from another contract is not trusted and is flagged", () => {
    const profile = classifyToken(RANDOM_MINT, "usdc", null);
    expect(profile.trust).toBe("unknown");
    expect(profile.impersonates?.symbol).toBe("USDC");
    const r = score(RANDOM_MINT, "USDC", null);
    expect(r.status).toBe("HIGH_SLIPPAGE");
    expect(r.reasons[0]).toMatch(/not the official USDC contract/);
  });

  it("an unrelated ticker is not flagged as a copy", () => {
    expect(classifyToken(RANDOM_MINT, "BONK", null).impersonates).toBeNull();
  });
});

describe("listed tokens (CoinGecko listing + GeckoTerminal verification)", () => {
  const listed = { coingecko_coin_id: "some-coin", gt_verified: true, mint_authority: "no", freeze_authority: "no" };

  it("discloses 50-85% top-10 concentration without changing the rating", () => {
    const r = score(RANDOM_MINT, "ABC", listed, { top10HolderPct: 64.7 });
    expect(r.status).toBe("SAFE");
    expect(r.reasons[0]).toMatch(/64\.7%/);
  });

  it("cautions instead of blocking above 85%", () => {
    expect(score(RANDOM_MINT, "ABC", listed, { top10HolderPct: 90 }).status).toBe("HIGH_SLIPPAGE");
  });

  it("tolerates a pool spread up to 5%", () => {
    expect(score(RANDOM_MINT, "ABC", listed, { poolPriceSpreadPct: 3.8 }).status).toBe("SAFE");
    expect(score(RANDOM_MINT, "ABC", listed, { poolPriceSpreadPct: 6 }).status).toBe("HIGH_SLIPPAGE");
  });

  it("a honeypot is never treated as listed", () => {
    const profile = classifyToken(RANDOM_MINT, "ABC", { ...listed, is_honeypot: "yes" });
    expect(profile.trust).toBe("unknown");
    expect(score(RANDOM_MINT, "ABC", { ...listed, is_honeypot: "yes" }).status).toBe("RISKY_ILLIQUID");
  });
});

describe("unknown tokens keep every rule, plus contract checks", () => {
  it("blocks 91% top-10 concentration", () => {
    expect(score(RANDOM_MINT, "ABC", null, { top10HolderPct: 91 }).status).toBe("RISKY_ILLIQUID");
  });

  it("cautions when the issuer can still mint or freeze", () => {
    const r = score(RANDOM_MINT, "ABC", { mint_authority: "yes", freeze_authority: "yes" });
    expect(r.status).toBe("HIGH_SLIPPAGE");
    expect(r.reasons.join(" ")).toMatch(/freeze authority/);
    expect(r.reasons.join(" ")).toMatch(/mint authority/);
  });

  it("does not flag revoked authorities", () => {
    expect(score(RANDOM_MINT, "ABC", { mint_authority: "no", freeze_authority: "no" }).status).toBe("SAFE");
  });
});
