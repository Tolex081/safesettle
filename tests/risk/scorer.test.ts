import { describe, expect, it } from "vitest";
import { assessTokenSafety, HOLDER_DATA_UNKNOWN_REASON, type RiskInputs } from "@/lib/risk/scorer";

/** A deep, well-distributed token: every rule passes. */
const healthy: RiskInputs = {
  priceUsd: 0.00002,
  poolReserveUsd: 2_500_000,
  top10HolderPct: 22,
  isTokenizedStock: false,
};

describe("assessTokenSafety: low liquidity", () => {
  it("blocks a token whose deepest pool is under the $10,000 floor", () => {
    const r = assessTokenSafety({ ...healthy, poolReserveUsd: 9_999 });
    expect(r.status).toBe("RISKY_ILLIQUID");
    expect(r.reasons[0]).toMatch(/only \$9,999/);
  });

  it("cautions between the floor and $100,000", () => {
    expect(assessTokenSafety({ ...healthy, poolReserveUsd: 10_000 }).status).toBe("HIGH_SLIPPAGE");
    expect(assessTokenSafety({ ...healthy, poolReserveUsd: 99_999 }).status).toBe("HIGH_SLIPPAGE");
    expect(assessTokenSafety({ ...healthy, poolReserveUsd: 100_000 }).status).toBe("SAFE");
  });

  it("blocks unknown liquidity instead of passing it", () => {
    for (const poolReserveUsd of [null, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(assessTokenSafety({ ...healthy, poolReserveUsd }).status).toBe("RISKY_ILLIQUID");
    }
  });

  it("blocks a token with no usable price", () => {
    expect(assessTokenSafety({ ...healthy, priceUsd: 0 }).status).toBe("RISKY_ILLIQUID");
    expect(assessTokenSafety({ ...healthy, priceUsd: null }).status).toBe("RISKY_ILLIQUID");
  });
});

describe("assessTokenSafety: holder concentration", () => {
  it("blocks when the top 10 hold more than 85%", () => {
    const r = assessTokenSafety({ ...healthy, top10HolderPct: 91.4 });
    expect(r.status).toBe("RISKY_ILLIQUID");
    expect(r.reasons).toContain("Top 10 holders control 91.4% of supply.");
  });

  it("cautions between 50% and 85%", () => {
    expect(assessTokenSafety({ ...healthy, top10HolderPct: 50.1 }).status).toBe("HIGH_SLIPPAGE");
    expect(assessTokenSafety({ ...healthy, top10HolderPct: 85 }).status).toBe("HIGH_SLIPPAGE");
  });

  it("skips the concentration rule for tokenized stocks (custodial issuance)", () => {
    expect(assessTokenSafety({ ...healthy, top10HolderPct: 99, isTokenizedStock: true }).status).toBe("SAFE");
  });

  it("discloses unknown holder data as a caveat without downgrading", () => {
    const r = assessTokenSafety({ ...healthy, top10HolderPct: null });
    expect(r.status).toBe("SAFE");
    expect(r.reasons).toEqual([HOLDER_DATA_UNKNOWN_REASON]);
  });

  it("combines thin liquidity and heavy concentration, worst rule first", () => {
    const r = assessTokenSafety({ ...healthy, poolReserveUsd: 3_000, top10HolderPct: 97 });
    expect(r.status).toBe("RISKY_ILLIQUID");
    expect(r.reasons).toHaveLength(2);
  });
});

describe("assessTokenSafety: multi-pool price spread", () => {
  it("passes pools that agree within 2%", () => {
    expect(assessTokenSafety({ ...healthy, poolPriceSpreadPct: 1.9 }).status).toBe("SAFE");
  });

  it("cautions between 2% and 10%", () => {
    const r = assessTokenSafety({ ...healthy, poolPriceSpreadPct: 6 });
    expect(r.status).toBe("HIGH_SLIPPAGE");
    expect(r.reasons[0]).toMatch(/differs by 6\.0%/);
  });

  it("blocks above 10%: a pool is stale, drained or manipulated", () => {
    expect(assessTokenSafety({ ...healthy, poolPriceSpreadPct: 25 }).status).toBe("RISKY_ILLIQUID");
  });

  it("ignores a missing spread (fewer than two liquid pools)", () => {
    expect(assessTokenSafety({ ...healthy, poolPriceSpreadPct: null }).status).toBe("SAFE");
  });
});

describe("assessTokenSafety: quote and token flags", () => {
  it("blocks a honeypot even with deep liquidity", () => {
    expect(assessTokenSafety({ ...healthy, isHoneypot: true }).status).toBe("RISKY_ILLIQUID");
  });

  it("scores price impact from the live quote", () => {
    expect(assessTokenSafety({ ...healthy, priceImpactPct: 0.4 }).status).toBe("SAFE");
    expect(assessTokenSafety({ ...healthy, priceImpactPct: 2 }).status).toBe("HIGH_SLIPPAGE");
    expect(assessTokenSafety({ ...healthy, priceImpactPct: 7 }).status).toBe("RISKY_ILLIQUID");
    expect(assessTokenSafety({ ...healthy, priceImpactPct: Number.NaN }).status).toBe("HIGH_SLIPPAGE");
  });
});
