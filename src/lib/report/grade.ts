import type { ChannelSplit, ReportSnapshot, WalletGrade } from "@/types/report";
import type { TokenHolding, WalletAuditReport } from "@/types/wallet";

/** Upper bounds (exclusive) of the weighted risk share for each grade; anything above is F. */
const GRADE_BOUNDS: readonly [WalletGrade, number][] = [
  ["A", 5],
  ["B", 15],
  ["C", 30],
  ["D", 50],
];

const DIAGNOSIS_MAX = 600;

export const GRADE_MEANING: Record<WalletGrade, string> = {
  A: "Almost all of this wallet's value can be spent or sold cleanly.",
  B: "Mostly spendable, with a little value in tokens that are hard to sell.",
  C: "A real share of the value sits in tokens with slippage or liquidity risk.",
  D: "Much of the value is in tokens that would be costly or hard to sell.",
  F: "Most of the value is in tokens that may not be sellable at their quoted price.",
};

/** How the grade is worked out, in one sentence for the page and the card. */
export const GRADE_METHOD =
  "Graded on the share of the wallet's value held in risky tokens (counted in full) and high-slippage tokens (counted at half), using CoinGecko liquidity and price data.";

export function channelSplit(holdings: readonly TokenHolding[]): { counts: ChannelSplit; valueUsd: ChannelSplit } {
  const counts: ChannelSplit = { safe: 0, highSlippage: 0, risky: 0 };
  const valueUsd: ChannelSplit = { safe: 0, highSlippage: 0, risky: 0 };
  for (const h of holdings) {
    const key = h.safetyStatus === "SAFE" ? "safe" : h.safetyStatus === "HIGH_SLIPPAGE" ? "highSlippage" : "risky";
    counts[key] += 1;
    valueUsd[key] += h.valueUsd ?? 0;
  }
  return { counts, valueUsd };
}

/**
 * A letter grade for how much of a wallet's priced value is safely spendable.
 * Unpriced tokens add no value, so dust and spam do not drag the grade down.
 */
export function gradeWallet(holdings: readonly TokenHolding[]): { grade: WalletGrade | null; riskSharePct: number | null } {
  const { valueUsd } = channelSplit(holdings);
  const total = valueUsd.safe + valueUsd.highSlippage + valueUsd.risky;
  if (!(total > 0)) return { grade: null, riskSharePct: null };
  const share = Math.min(100, ((valueUsd.risky + valueUsd.highSlippage * 0.5) / total) * 100);
  const grade = GRADE_BOUNDS.find(([, bound]) => share < bound)?.[0] ?? "F";
  return { grade, riskSharePct: Math.round(share * 10) / 10 };
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/** The public card for one audit. Pure, so the server and tests build it the same way. */
export function buildReportSnapshot(report: WalletAuditReport, id: string): ReportSnapshot {
  const { counts, valueUsd } = channelSplit(report.holdings);
  const { grade, riskSharePct } = gradeWallet(report.holdings);

  const worst = Object.values(report.tokenLossExplanations)
    .filter((e) => e.lossUsd !== null && e.lossUsd < 0)
    .sort((a, b) => (a.lossUsd ?? 0) - (b.lossUsd ?? 0))[0];

  const byValue = (a: TokenHolding, b: TokenHolding) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0);
  const riskiest =
    [...report.holdings].filter((h) => h.safetyStatus === "RISKY_ILLIQUID" && (h.valueUsd ?? 0) > 0).sort(byValue)[0] ??
    [...report.holdings].filter((h) => h.safetyStatus === "HIGH_SLIPPAGE").sort(byValue)[0];

  return {
    id,
    walletAddress: report.walletAddress,
    auditedAt: report.timestamp,
    grade,
    riskSharePct,
    totalValueUsd: report.totalValueUsd,
    realizedPnlUsd: report.realizedPnlUsd,
    unrealizedPnlUsd: report.unrealizedPnlUsd,
    tokenCount: report.holdings.length,
    counts,
    valueUsd,
    biggestLoss:
      worst && worst.lossUsd !== null
        ? { symbol: clip(worst.symbol, 64), lossUsd: worst.lossUsd, headline: clip(worst.headline, 160) }
        : null,
    riskiest: riskiest
      ? {
          symbol: clip(riskiest.symbol, 64),
          valueUsd: riskiest.valueUsd,
          reason: clip(riskiest.safetyReasons[0] ?? "Flagged by the safety checks.", 300),
        }
      : null,
    diagnosis: clip(report.aiDiagnosisSummary, DIAGNOSIS_MAX),
    diagnosisSource: report.diagnosisSource,
  };
}
