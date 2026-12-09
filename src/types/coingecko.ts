/**
 * CoinGecko / GeckoTerminal transport-level types.
 * Endpoint-specific response shapes are parsed by Zod schemas in
 * `@/lib/coingecko/schemas` (Phase 2) — derive types from those, don't hand-write them.
 */

export const COINGECKO_PLANS = ["demo", "pro"] as const;
export type CoinGeckoPlan = (typeof COINGECKO_PLANS)[number];

/** GeckoTerminal network id for Solana in /onchain/networks/{network}/... paths. */
export const COINGECKO_SOLANA_NETWORK_ID = "solana";

export interface CoinGeckoPlanConfig {
  baseUrl: string;
  apiKeyHeader: "x-cg-demo-api-key" | "x-cg-pro-api-key";
}

export const COINGECKO_PLAN_CONFIG = {
  demo: { baseUrl: "https://api.coingecko.com/api/v3", apiKeyHeader: "x-cg-demo-api-key" },
  pro: { baseUrl: "https://pro-api.coingecko.com/api/v3", apiKeyHeader: "x-cg-pro-api-key" },
} as const satisfies Record<CoinGeckoPlan, CoinGeckoPlanConfig>;

/** JSON:API resource, the envelope used by all /onchain endpoints. */
export interface JsonApiResource<TType extends string, TAttributes> {
  id: string;
  type: TType;
  attributes: TAttributes;
  relationships?: Record<string, { data: JsonApiRelationshipRef | JsonApiRelationshipRef[] | null }>;
}

export interface JsonApiRelationshipRef {
  id: string;
  type: string;
}

export interface JsonApiDocument<TData, TIncluded = never> {
  data: TData;
  included?: TIncluded[];
}

export type CoinGeckoQueryValue = string | number | boolean | undefined;

export interface CoinGeckoRequestOptions {
  searchParams?: Record<string, CoinGeckoQueryValue>;
  /** Seconds to cache the upstream response via Next's fetch cache. 0 = no-store. */
  revalidateSeconds?: number;
  signal?: AbortSignal;
  /** Per-request timeout in ms (default 10s). */
  timeoutMs?: number;
}
