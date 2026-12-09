import "server-only";
import { COINGECKO_SOLANA_NETWORK_ID } from "@/types/coingecko";
import { coingeckoGet } from "./client";
import {
  includedPoolSchema,
  multiTokenResponseSchema,
  newsResponseSchema,
  tokenInfoResponseSchema,
  walletBalancesResponseSchema,
  walletPnlResponseSchema,
  type IncludedPool,
  type MultiTokenItem,
  type NewsArticle,
  type TokenInfoAttributes,
  type WalletBalancesResponse,
  type WalletPnlResponse,
} from "./schemas";

const NETWORK = COINGECKO_SOLANA_NETWORK_ID;

/** Max addresses per /tokens/multi call (docs: 50 on Analyst+). */
const MULTI_TOKEN_CHUNK = 50;

/** Cache windows (seconds) — balances move fast, token metadata slowly. */
const TTL = {
  wallet: 30,
  marketData: 60,
  tokenInfo: 600,
  news: 900,
} as const;

/** Token balances for one Solana wallet, highest USD value first. */
export function getWalletBalances(wallet: string): Promise<WalletBalancesResponse> {
  return coingeckoGet(`/onchain/wallets/${wallet}/balances`, walletBalancesResponseSchema, {
    searchParams: { networks: NETWORK, sort: "value_usd_desc", per_page: 100, page: 1 },
    revalidateSeconds: TTL.wallet,
  });
}

/** All-time realized + unrealized PnL for one Solana wallet. */
export function getWalletPnl(wallet: string): Promise<WalletPnlResponse> {
  return coingeckoGet(`/onchain/wallets/${wallet}/pnl`, walletPnlResponseSchema, {
    searchParams: { networks: NETWORK, sort: "realized_pnl_usd_desc", per_page: 300, page: 1 },
    revalidateSeconds: TTL.wallet,
  });
}

export interface TokenMarketData {
  token: MultiTokenItem;
  /** Deepest pool by USD reserve, if GeckoTerminal returned one. */
  topPool: IncludedPool | null;
}

/**
 * Price, reserve and top-pool data for many mints, chunked to the API's limit.
 * Chunks are fetched in parallel. If some chunks fail, the others still count;
 * only when every chunk fails does this throw (with the first failure).
 */
export async function getTokensMarketData(mints: readonly string[]): Promise<Map<string, TokenMarketData>> {
  const result = new Map<string, TokenMarketData>();
  const unique = [...new Set(mints)];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += MULTI_TOKEN_CHUNK) chunks.push(unique.slice(i, i + MULTI_TOKEN_CHUNK));

  const settled = await Promise.allSettled(
    chunks.map((chunk) =>
      coingeckoGet(`/onchain/networks/${NETWORK}/tokens/multi/${chunk.join(",")}`, multiTokenResponseSchema, {
        searchParams: { include: "top_pools" },
        revalidateSeconds: TTL.marketData,
      }),
    ),
  );
  const firstFailure = settled.find((s) => s.status === "rejected");
  if (firstFailure && settled.every((s) => s.status === "rejected")) throw firstFailure.reason;

  for (const outcome of settled) {
    if (outcome.status === "rejected") continue;
    const res = outcome.value;
    const pools = new Map<string, IncludedPool>();
    for (const raw of res.included ?? []) {
      const parsed = includedPoolSchema.safeParse(raw);
      if (parsed.success && parsed.data.type === "pool") pools.set(parsed.data.id, parsed.data);
    }

    for (const token of res.data) {
      const candidates = (token.relationships?.top_pools?.data ?? [])
        .map((ref) => pools.get(ref.id))
        .filter((p): p is IncludedPool => p !== undefined);
      const topPool =
        candidates.sort((a, b) => (b.attributes.reserve_in_usd ?? 0) - (a.attributes.reserve_in_usd ?? 0))[0] ?? null;
      result.set(token.attributes.address, { token, topPool });
    }
  }
  return result;
}

/** Holder distribution, honeypot flag, categories and authorities for one mint. */
export async function getTokenInfo(mint: string): Promise<TokenInfoAttributes> {
  const res = await coingeckoGet(`/onchain/networks/${NETWORK}/tokens/${mint}/info`, tokenInfoResponseSchema, {
    revalidateSeconds: TTL.tokenInfo,
    // Enrichment only: a slow lookup is dropped (the token gets a caveat), not waited on.
    timeoutMs: 6_000,
  });
  return res.data.attributes;
}

/** Latest news for a CoinGecko coin id. */
export function getCoinNews(coinId: string, perPage = 3): Promise<NewsArticle[]> {
  return coingeckoGet("/news", newsResponseSchema, {
    searchParams: { coin_id: coinId, type: "news", per_page: perPage, language: "en" },
    revalidateSeconds: TTL.news,
    timeoutMs: 5_000,
  });
}
