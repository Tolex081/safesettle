import "server-only";
import { z } from "zod";
import { MissingEnvError } from "@/lib/env/server";
import { liquidityFromPoolResources, type LiquidityProfile, type LiquiditySource } from "@/lib/risk/liquidity";
import { COINGECKO_SOLANA_NETWORK_ID } from "@/types/coingecko";
import { CoinGeckoApiError, coingeckoGet } from "./client";

/**
 * GeckoTerminal pool data for Solana tokens.
 *
 * Primary: the CoinGecko API's onchain endpoints (GeckoTerminal data, served with the
 * SafeSettle key). Fallback: the public GeckoTerminal API, used only when CoinGecko cannot
 * answer (no key configured, plan limits, rate limit or an outage), so a long-tail token's
 * liquidity can still be checked instead of being scored blind. A 404 (unknown pool or
 * token) is an answer, not an outage, and is never retried elsewhere.
 */

const NETWORK = COINGECKO_SOLANA_NETWORK_ID;
const PUBLIC_BASE_URL = "https://api.geckoterminal.com/api/v2";
const PUBLIC_TIMEOUT_MS = 6_000;
const POOLS_TTL_SECONDS = 60;

const poolResponseSchema = z.object({ data: z.unknown() });
const poolListResponseSchema = z.object({ data: z.array(z.unknown()) });

export class GeckoTerminalError extends Error {
  override readonly name = "GeckoTerminalError";
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** CoinGecko failures worth retrying on the public API. */
function shouldFallBack(error: unknown): boolean {
  if (error instanceof MissingEnvError) return true;
  if (error instanceof CoinGeckoApiError) return error.status === 401 || error.status === 403 || error.status === 429 || error.status >= 500;
  return false;
}

async function publicGet<S extends z.ZodType>(path: string, schema: S): Promise<z.output<S>> {
  let res: Response;
  try {
    res = await fetch(`${PUBLIC_BASE_URL}${path}`, {
      headers: { accept: "application/json;version=20230203" },
      signal: AbortSignal.timeout(PUBLIC_TIMEOUT_MS),
      next: { revalidate: POOLS_TTL_SECONDS },
    });
  } catch {
    throw new GeckoTerminalError("Could not reach GeckoTerminal", 502);
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    throw new GeckoTerminalError(`GeckoTerminal request failed (${res.status})`, res.status);
  }
  const parsed = schema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new GeckoTerminalError("Unexpected GeckoTerminal response shape", 502);
  return parsed.data;
}

/** GET an onchain path ("/networks/solana/…") from CoinGecko, falling back to GeckoTerminal. */
async function onchainGet<S extends z.ZodType>(
  path: string,
  schema: S,
): Promise<{ data: z.output<S>; source: LiquiditySource }> {
  try {
    const data = await coingeckoGet(`/onchain${path}`, schema, { revalidateSeconds: POOLS_TTL_SECONDS, timeoutMs: 6_000 });
    return { data, source: "coingecko" };
  } catch (error) {
    if (!shouldFallBack(error)) throw error;
    if (!(error instanceof MissingEnvError)) console.warn("[geckoterminal] CoinGecko onchain failed; using public API", error);
    return { data: await publicGet(path, schema), source: "geckoterminal" };
  }
}

/** One pool by address: GET /networks/solana/pools/{address}. Returns the raw pool resource. */
export async function getPool(poolAddress: string): Promise<{ pool: unknown; source: LiquiditySource }> {
  const { data, source } = await onchainGet(`/networks/${NETWORK}/pools/${encodeURIComponent(poolAddress)}`, poolResponseSchema);
  return { pool: data.data, source };
}

/** A token's top pools (GET /networks/solana/tokens/{mint}/pools), summarised for that token. */
export async function getTokenLiquidity(mint: string): Promise<LiquidityProfile> {
  const { data, source } = await onchainGet(
    `/networks/${NETWORK}/tokens/${encodeURIComponent(mint)}/pools?page=1`,
    poolListResponseSchema,
  );
  return liquidityFromPoolResources(data.data, mint, source);
}
