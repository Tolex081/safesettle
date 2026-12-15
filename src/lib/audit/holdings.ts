import "server-only";
import type { TokenMarketData } from "@/lib/coingecko/endpoints";
import type { TokenInfoAttributes, WalletBalanceItem, WalletPnlTokenStat } from "@/lib/coingecko/schemas";
import { assessTokenSafety } from "@/lib/risk/scorer";
import { classifyToken, profileRiskInputs } from "@/lib/risk/token-class";
import { baseUnitsToUiNumber } from "@/lib/solana/amounts";
import { isValidSolanaAddress } from "@/lib/solana/address";
import { WSOL_MINT } from "@/lib/solana/constants";
import { isTokenizedStock } from "@/lib/tokenized-stock";
import type { TokenHolding, TokenPnl, TokenProgram } from "@/types/wallet";
import type { AuditInputs } from "./collect";

const WSOL_ADDRESS = WSOL_MINT.toBase58();

/**
 * Top-10 holder share in percent. GeckoTerminal returns string buckets; if they sum to ~1
 * they are fractions, otherwise percentages.
 */
export function top10HolderPctOf(info: TokenInfoAttributes | undefined): number | null {
  const dist = info?.holders?.distribution_percentage;
  if (!dist) return null;
  const top10 = dist["top_10"];
  if (top10 === null || top10 === undefined) return null;
  const sum = Object.values(dist).reduce<number>((acc, v) => acc + (v ?? 0), 0);
  const pct = sum > 0 && sum <= 1.5 ? top10 * 100 : top10;
  return Math.min(100, Math.max(0, pct));
}

/** Tokenized equities (xStocks, Ondo Global Markets, …) by category, name or ticker. */
export function isTokenizedStockToken(
  name: string,
  info: TokenInfoAttributes | undefined,
  symbol?: string | null,
  tokenProgram?: TokenProgram | null,
): boolean {
  return isTokenizedStock({
    name,
    symbol: symbol || info?.symbol || null,
    tokenProgram,
    categories: [...(info?.categories ?? []), ...(info?.gt_category_ids ?? [])],
  });
}

/** Null when there is no stat, or CoinGecko could not compute its realized PnL. */
export function toTokenPnl(stat: WalletPnlTokenStat | undefined): TokenPnl | null {
  if (!stat || stat.realized_pnl_usd === null) return null;
  return {
    realizedUsd: stat.realized_pnl_usd,
    unrealizedUsd: stat.unrealized_pnl_usd,
    avgBuyPriceUsd: stat.average_buy_price_usd !== null && stat.average_buy_price_usd > 0 ? stat.average_buy_price_usd : null,
    totalBuyUsd: Math.max(0, stat.total_buy_usd ?? 0),
    totalSellUsd: Math.max(0, stat.total_sell_usd ?? 0),
  };
}

function httpsOrNull(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

const nonNegative = (n: number | null | undefined): number | null =>
  n === null || n === undefined || n < 0 ? null : n;

function buildHolding(
  item: WalletBalanceItem & { decimals: number },
  mint: string,
  market: TokenMarketData | undefined,
  info: TokenInfoAttributes | undefined,
  tokenProgram: TokenProgram | null,
  pnlStat: WalletPnlTokenStat | undefined,
): TokenHolding {
  const attrs = market?.token.attributes;
  const pool = market?.topPool?.attributes;

  const balanceUi = item.balance ?? baseUnitsToUiNumber(item.balance_raw, item.decimals);
  const priceUsd = nonNegative(item.price_usd ?? attrs?.price_usd);
  const valueUsd = nonNegative(item.value_usd ?? (priceUsd !== null ? balanceUi * priceUsd : null));
  const priceChange24h = item.h24_price_change_percentage ?? pool?.price_change_percentage?.h24 ?? null;
  const poolReserveUsd = nonNegative(pool?.reserve_in_usd ?? item.total_reserve_in_usd ?? attrs?.total_reserve_in_usd);
  const top10HolderPct = top10HolderPctOf(info);
  const tokenizedStock = isTokenizedStockToken(item.name, info, item.symbol, tokenProgram);

  const onBondingCurve =
    (attrs?.launchpad_details?.completed ?? info?.launchpad_details?.completed) === false;

  // The contract decides the token's class: official mints by address, then listings.
  const profile = classifyToken(mint, item.symbol, info);
  const { status, reasons } = assessTokenSafety({
    priceUsd,
    poolReserveUsd,
    top10HolderPct,
    isTokenizedStock: tokenizedStock,
    onBondingCurve,
    ...profileRiskInputs(profile),
  });

  return {
    mint,
    symbol: item.symbol.trim().slice(0, 64) || "UNKNOWN",
    name: item.name.trim().slice(0, 128),
    logoUrl: httpsOrNull(attrs?.image_url ?? info?.image_url),
    decimals: Math.min(255, item.decimals),
    tokenProgram,
    balanceRaw: item.balance_raw,
    balanceUi,
    priceUsd,
    valueUsd,
    priceChange24h,
    poolReserveUsd,
    top10HolderPct,
    isTokenizedStock: tokenizedStock,
    verifiedKind: profile.verified?.kind ?? null,
    safetyStatus: status,
    safetyReasons: reasons,
    pnl: toTokenPnl(pnlStat),
  };
}

/** Joins balances with market, holder, program and PnL data, then scores each token. */
export function buildHoldings(inputs: AuditInputs, pnlByMint: Map<string, WalletPnlTokenStat>): TokenHolding[] {
  const holdings: TokenHolding[] = [];

  for (const item of inputs.balances.data.attributes.balances) {
    if (!/^\d+$/.test(item.balance_raw) || item.balance_raw === "0") continue;
    // Without decimals the balance cannot be read; skip rather than guess.
    const { decimals } = item;
    if (decimals === null) continue;

    const isNative = item.token_type === "native";
    const mint = isNative ? WSOL_ADDRESS : item.address;
    if (!isValidSolanaAddress(mint)) continue;

    const holding = buildHolding(
      { ...item, decimals },
      mint,
      isNative ? undefined : inputs.marketData.get(mint),
      isNative ? undefined : inputs.tokenInfo.get(mint),
      isNative ? "spl-token" : (inputs.tokenPrograms.get(mint) ?? null),
      pnlByMint.get(item.address) ?? pnlByMint.get(mint),
    );
    // Native SOL is the chain's base asset: the deepest market on Solana by definition.
    holdings.push(
      isNative ? { ...holding, symbol: "SOL", verifiedKind: "native", safetyStatus: "SAFE", safetyReasons: [] } : holding,
    );
  }

  return holdings.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
}
