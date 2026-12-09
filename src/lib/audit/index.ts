import "server-only";
import type { WalletPnlTokenStat } from "@/lib/coingecko/schemas";
import { WSOL_MINT } from "@/lib/solana/constants";
import { WalletAuditReportSchema, type TokenLossExplanation, type WalletAuditReport } from "@/types/wallet";
import { collectAuditInputs, collectNews } from "./collect";
import { aiDiagnosis, ruleBasedSummary, type DiagnosisContext } from "./diagnosis";
import { buildHoldings } from "./holdings";
import { ruleBasedExplanation, selectLossCandidates } from "./losses";

/** News lookups are one request per coin; only fetch for the worst losers. */
const NEWS_LOOKUPS = 4;

export class AuditInvariantError extends Error {
  override readonly name = "AuditInvariantError";
}

/**
 * Full "Explain My Loss" audit for one Solana wallet:
 * balances → market/holder/program data → per-token safety score → PnL → loss
 * explanations (Gemini when configured, rules otherwise).
 */
export async function runWalletAudit(walletAddress: string): Promise<WalletAuditReport> {
  const inputs = await collectAuditInputs(walletAddress);
  const warnings = [...inputs.warnings];

  const pnlStats: WalletPnlTokenStat[] = (inputs.pnl?.data.attributes.token_stats ?? []).filter(
    (s) => s.network === "solana",
  );
  const pnlByMint = new Map(pnlStats.map((s) => [s.address, s]));

  const holdings = buildHoldings(inputs, pnlByMint);

  const coinIdByMint = new Map<string, string>();
  for (const b of inputs.balances.data.attributes.balances) {
    const mint = b.token_type === "native" ? WSOL_MINT.toBase58() : b.address;
    if (b.coingecko_coin_id) coinIdByMint.set(mint, b.coingecko_coin_id);
  }
  for (const [mint, market] of inputs.marketData) {
    const id = market.token.attributes.coingecko_coin_id;
    if (id && !coinIdByMint.has(mint)) coinIdByMint.set(mint, id);
  }

  const candidates = selectLossCandidates(holdings, pnlStats, coinIdByMint);

  const newsIds = candidates
    .map((c) => c.coingeckoCoinId)
    .filter((id): id is string => id !== null)
    .slice(0, NEWS_LOOKUPS);
  if (newsIds.length > 0) {
    const news = await collectNews(newsIds);
    for (const c of candidates) {
      if (c.coingeckoCoinId) c.news = (news.results.get(c.coingeckoCoinId) ?? []).slice(0, 3);
    }
    if (news.failures > 0 && news.results.size === 0) {
      warnings.push("News headlines unavailable for this API plan.");
    }
  }

  const attrs = inputs.balances.data.attributes;
  const totalValueUsd =
    attrs.total_value_usd ?? holdings.reduce((sum, h) => sum + (h.valueUsd ?? 0), 0);
  const pnlAttrs = inputs.pnl?.data.attributes;

  const ctx: DiagnosisContext = {
    totalValueUsd,
    realizedPnlUsd: pnlAttrs?.total_realized_pnl_usd ?? null,
    unrealizedPnlUsd: pnlAttrs?.total_unrealized_pnl_usd ?? null,
    holdings,
    candidates,
  };

  const ai = await aiDiagnosis(ctx);

  const tokenLossExplanations: Record<string, TokenLossExplanation> = {};
  for (const c of candidates) {
    const rules = ruleBasedExplanation(c);
    const fromAi = ai?.explanations.get(c.mint);
    tokenLossExplanations[c.mint] = fromAi ? { ...rules, ...fromAi } : rules;
  }

  if (attrs.total_holdings !== null && attrs.total_holdings > attrs.balances.length) {
    warnings.push(`Showing the top ${attrs.balances.length} of ${attrs.total_holdings} holdings by value.`);
  }

  const report: WalletAuditReport = {
    walletAddress,
    totalValueUsd,
    realizedPnlUsd: ctx.realizedPnlUsd,
    unrealizedPnlUsd: ctx.unrealizedPnlUsd,
    holdings,
    aiDiagnosisSummary: ai?.summary ?? ruleBasedSummary(ctx),
    diagnosisSource: ai ? "ai" : "rules",
    tokenLossExplanations,
    warnings,
    timestamp: new Date().toISOString(),
  };

  // Last line of defence: never ship a report that violates our own contract.
  const checked = WalletAuditReportSchema.safeParse(report);
  if (!checked.success) {
    console.error("[audit] report failed validation", checked.error.issues);
    throw new AuditInvariantError("Audit produced an invalid report");
  }
  return checked.data;
}
