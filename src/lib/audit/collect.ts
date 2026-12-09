import "server-only";
import { PublicKey } from "@solana/web3.js";
import { CoinGeckoApiError, COINGECKO_TIMEOUT_STATUS } from "@/lib/coingecko/client";
import {
  getCoinNews,
  getTokenInfo,
  getTokensMarketData,
  getWalletBalances,
  getWalletPnl,
  type TokenMarketData,
} from "@/lib/coingecko/endpoints";
import type {
  NewsArticle,
  TokenInfoAttributes,
  WalletBalancesResponse,
  WalletPnlResponse,
} from "@/lib/coingecko/schemas";
import { isValidSolanaAddress } from "@/lib/solana/address";
import { getConnection } from "@/lib/solana/connection";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@/lib/solana/constants";
import type { TokenProgram } from "@/types/wallet";

/** Per-token metadata lookups are one request each; cap them per audit. */
export const MAX_TOKEN_INFO_LOOKUPS = 25;
const TOKEN_INFO_CONCURRENCY = 8;
/** Positions worth less than this skip the holder lookup (they get a caveat instead). */
const MIN_VALUE_FOR_INFO_USD = 1;

/** Everything fetched for one audit. Only `balances` is mandatory. */
export interface AuditInputs {
  balances: WalletBalancesResponse;
  pnl: WalletPnlResponse | null;
  marketData: Map<string, TokenMarketData>;
  tokenInfo: Map<string, TokenInfoAttributes>;
  tokenPrograms: Map<string, TokenProgram>;
  warnings: string[];
}

function describeFailure(what: string, error: unknown): string {
  if (error instanceof CoinGeckoApiError) {
    if (error.status === 401 || error.status === 403) {
      return `${what} unavailable: the CoinGecko API key's plan does not include this endpoint.`;
    }
    if (error.status === 429) return `${what} unavailable: CoinGecko rate limit reached.`;
    if (error.status === COINGECKO_TIMEOUT_STATUS) return `${what} unavailable: CoinGecko timed out.`;
    return `${what} unavailable (CoinGecko ${error.status}).`;
  }
  return `${what} unavailable.`;
}

/** Runs `fn` over `items` with at most `limit` in flight; failures are skipped. */
async function mapSettled<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>) {
  const out = new Map<T, R>();
  let failures = 0;
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const item = items[next++] as T;
      try {
        out.set(item, await fn(item));
      } catch {
        failures++;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return { results: out, failures };
}

/** Solana RPC calls have no built-in timeout; token programs are optional enrichment. */
const RPC_TIMEOUT_MS = 8_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Reads each mint's owning program in one RPC round-trip (owner only, no data). */
async function resolveTokenPrograms(mints: readonly string[]): Promise<Map<string, TokenProgram>> {
  const programs = new Map<string, TokenProgram>();
  const connection = getConnection();
  for (let i = 0; i < mints.length; i += 100) {
    const chunk = mints.slice(i, i + 100);
    const infos = await connection.getMultipleAccountsInfo(
      chunk.map((m) => new PublicKey(m)),
      { dataSlice: { offset: 0, length: 0 } },
    );
    infos.forEach((info, idx) => {
      const mint = chunk[idx];
      if (!info || !mint) return;
      if (info.owner.equals(TOKEN_PROGRAM_ID)) programs.set(mint, "spl-token");
      else if (info.owner.equals(TOKEN_2022_PROGRAM_ID)) programs.set(mint, "token-2022");
    });
  }
  return programs;
}

/**
 * Fetches all upstream data for a wallet audit. Balances are required and
 * throw on failure; every other source degrades to a warning.
 */
export async function collectAuditInputs(wallet: string): Promise<AuditInputs> {
  const warnings: string[] = [];

  const [balancesResult, pnlResult] = await Promise.allSettled([getWalletBalances(wallet), getWalletPnl(wallet)]);
  if (balancesResult.status === "rejected") throw balancesResult.reason;
  const balances = balancesResult.value;

  let pnl: WalletPnlResponse | null = null;
  if (pnlResult.status === "fulfilled") pnl = pnlResult.value;
  else warnings.push(describeFailure("PnL history", pnlResult.reason));

  const nonNative = balances.data.attributes.balances.filter(
    (b) => b.token_type !== "native" && isValidSolanaAddress(b.address),
  );
  const nonNativeMints = nonNative.map((b) => b.address);

  // Balances arrive sorted by USD value, so this keeps the largest positions. Dust (and
  // positions CoinGecko cannot value) is skipped: its holder data would not change what
  // the payer can spend, and each lookup is a separate request.
  const infoCandidates = nonNative
    .filter((b) => b.value_usd === null || b.value_usd >= MIN_VALUE_FOR_INFO_USD)
    .map((b) => b.address);
  const infoMints = infoCandidates.slice(0, MAX_TOKEN_INFO_LOOKUPS);

  const [marketResult, infoResult, programResult] = await Promise.allSettled([
    nonNativeMints.length > 0 ? getTokensMarketData(nonNativeMints) : Promise.resolve(new Map()),
    mapSettled(infoMints, TOKEN_INFO_CONCURRENCY, getTokenInfo),
    nonNativeMints.length > 0
      ? withTimeout(resolveTokenPrograms(nonNativeMints), RPC_TIMEOUT_MS)
      : Promise.resolve(new Map<string, TokenProgram>()),
  ]);

  let marketData = new Map<string, TokenMarketData>();
  if (marketResult.status === "fulfilled") marketData = marketResult.value;
  else warnings.push(describeFailure("Pool liquidity data", marketResult.reason));

  let tokenInfo = new Map<string, TokenInfoAttributes>();
  if (infoResult.status === "fulfilled") {
    tokenInfo = infoResult.value.results;
    if (infoResult.value.failures > 0) {
      warnings.push(`Holder data missing for ${infoResult.value.failures} token(s).`);
    }
  }
  if (nonNativeMints.length > infoMints.length) {
    warnings.push(
      `Holder concentration checked for the ${infoMints.length} largest positions only; other tokens are marked "holder concentration unknown".`,
    );
  }

  let tokenPrograms = new Map<string, TokenProgram>();
  if (programResult.status === "fulfilled") tokenPrograms = programResult.value;
  else warnings.push("Could not read token programs from Solana RPC.");

  return { balances, pnl, marketData, tokenInfo, tokenPrograms, warnings };
}

/** Recent headlines for the given CoinGecko coin ids (failures are counted, not thrown). */
export function collectNews(
  coinIds: readonly string[],
): Promise<{ results: Map<string, NewsArticle[]>; failures: number }> {
  return mapSettled([...new Set(coinIds)], 3, (id) => getCoinNews(id, 3));
}
